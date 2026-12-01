import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.89.0';
import { handleOptions, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/supabase.ts';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const SOURCES = new Set(['website', 'whatsapp', 'instagram', 'snapchat', 'tiktok', 'direct', 'other']);
const STATUSES = new Set(['pending', 'published', 'rejected', 'hidden']);

function clean(value: unknown, max = 240) {
  return String(value ?? '').trim().slice(0, max);
}

function sanitizeReviewHtml(value: unknown) {
  return String(value ?? '').slice(0, 6000)
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<!--([\s\S]*?)-->/g, '')
    .replace(/<(?!\/?(?:p|br|strong|b|em|i|u|ul|ol|li)\b)[^>]*>/gi, '')
    .replace(/<(p|br|strong|b|em|i|u|ul|ol|li)\b[^>]*>/gi, '<$1>')
    .trim();
}

function hasReadableContent(html: string) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').trim().length >= 3;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function requireAdmin(req: Request) {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const authorization = req.headers.get('Authorization') || '';
  if (!authorization || !url || !anonKey) return false;
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.rpc('is_admin');
  return !error && data === true;
}

async function enforceRateLimit(req: Request) {
  const service = getServiceClient();
  const ip = clean(req.headers.get('x-forwarded-for')?.split(',')[0] || req.headers.get('cf-connecting-ip') || 'unknown', 100);
  const fingerprint = await sha256(`${ip}:${Deno.env.get('REVIEW_RATE_LIMIT_SALT') || 'art-moment-reviews'}`);
  const { data } = await service.from('review_submission_limits').select('*').eq('fingerprint_hash', fingerprint).maybeSingle();
  const now = Date.now();
  const started = data?.window_started_at ? new Date(data.window_started_at).getTime() : 0;
  if (data && now - started < 86400000 && Number(data.submission_count || 0) >= 3) return false;
  const reset = !data || now - started >= 86400000;
  await service.from('review_submission_limits').upsert({
    fingerprint_hash: fingerprint,
    window_started_at: reset ? new Date().toISOString() : data.window_started_at,
    submission_count: reset ? 1 : Number(data.submission_count || 0) + 1,
  });
  return true;
}

async function resolveInvitation(token: string) {
  if (!token) return null;
  const service = getServiceClient();
  const tokenHash = await sha256(token);
  const { data } = await service.from('review_invitations').select('*')
    .eq('token_hash', tokenHash).is('used_at', null).gt('expires_at', new Date().toISOString()).maybeSingle();
  return data || null;
}

async function isCompletedOrder(printOrderId: string, storeOrderId: string) {
  const service = getServiceClient();
  if (printOrderId) {
    const { data } = await service.from('orders').select('id, status').eq('id', printOrderId).maybeSingle();
    return Boolean(data && data.status === 'delivered');
  }
  if (storeOrderId) {
    const { data } = await service.from('store_orders').select('id, status').eq('id', storeOrderId).maybeSingle();
    return Boolean(data && data.status === 'delivered');
  }
  return false;
}

async function createInvitation(body: any) {
  const service = getServiceClient();
  const customerId = clean(body.customerId, 80);
  if (!customerId) throw new Error('invalid_customer');

  const { data: customer, error: customerError } = await service
    .from('customers')
    .select('id')
    .eq('id', customerId)
    .maybeSingle();
  if (customerError) throw customerError;
  if (!customer) throw new Error('invalid_customer');

  const [printResult, storeResult] = await Promise.all([
    service.from('orders').select('id, created_at').eq('customer_id', customerId).eq('status', 'delivered').order('created_at', { ascending: false }).limit(50),
    service.from('store_orders').select('id, created_at').eq('customer_id', customerId).eq('status', 'delivered').order('created_at', { ascending: false }).limit(50),
  ]);
  if (printResult.error) throw printResult.error;
  if (storeResult.error) throw storeResult.error;

  const candidates = [
    ...(printResult.data || []).map((order: any) => ({ ...order, orderType: 'print' })),
    ...(storeResult.data || []).map((order: any) => ({ ...order, orderType: 'store' })),
  ].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  if (!candidates.length) throw new Error('customer_has_no_completed_order');

  const printIds = candidates.filter((order: any) => order.orderType === 'print').map((order: any) => order.id);
  const storeIds = candidates.filter((order: any) => order.orderType === 'store').map((order: any) => order.id);
  const reviewQueries = [];
  if (printIds.length) reviewQueries.push(service.from('reviews').select('print_order_id, store_order_id').eq('is_verified', true).in('print_order_id', printIds));
  if (storeIds.length) reviewQueries.push(service.from('reviews').select('print_order_id, store_order_id').eq('is_verified', true).in('store_order_id', storeIds));
  const reviewResults = await Promise.all(reviewQueries);
  const usedOrders = new Set<string>();
  for (const result of reviewResults) {
    if (result.error) throw result.error;
    for (const review of result.data || []) usedOrders.add(review.print_order_id || review.store_order_id);
  }
  const order = candidates.find((candidate: any) => !usedOrders.has(candidate.id));
  if (!order) throw new Error('verified_review_already_exists');

  const token = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll('-', '')}`;
  const invitation = {
    customer_id: customerId,
    print_order_id: order.orderType === 'print' ? order.id : null,
    store_order_id: order.orderType === 'store' ? order.id : null,
    token_hash: await sha256(token),
    expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
  };
  const { error: insertError } = await service.from('review_invitations').insert(invitation);
  if (insertError) throw insertError;

  const siteUrl = (Deno.env.get('PUBLIC_SITE_URL') || 'https://www.art-moment.com').replace(/\/$/, '');
  return {
    success: true,
    url: `${siteUrl}/reviews?review_token=${encodeURIComponent(token)}`,
    expiresAt: invitation.expires_at,
    orderType: order.orderType,
    orderId: order.id,
  };
}

async function uploadMedia(reviewId: string, files: File[], types: string[]) {
  const service = getServiceClient();
  if (files.filter((file) => IMAGE_TYPES.has(file.type)).length > 5 || files.filter((file) => VIDEO_TYPES.has(file.type)).length > 1) throw new Error('media_count_exceeded');
  const rows = [];
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const isImage = IMAGE_TYPES.has(file.type);
    const isVideo = VIDEO_TYPES.has(file.type);
    if (!isImage && !isVideo) throw new Error('unsupported_media_type');
    if (isImage && file.size > 5 * 1024 * 1024) throw new Error('image_too_large');
    if (isVideo && file.size > 50 * 1024 * 1024) throw new Error('video_too_large');
    const extension = clean(file.name.split('.').pop(), 10).toLowerCase() || (isImage ? 'jpg' : 'mp4');
    const path = `${reviewId}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await service.storage.from('review-media').upload(path, file, { contentType: file.type });
    if (uploadError) throw uploadError;
    rows.push({
      review_id: reviewId,
      media_type: types[index] === 'screenshot' && isImage ? 'screenshot' : (isImage ? 'image' : 'video'),
      storage_path: path,
      original_name: clean(file.name, 240),
      mime_type: file.type,
      size_bytes: file.size,
      sort_order: index,
    });
  }
  if (rows.length) {
    const { error } = await service.from('review_media').insert(rows);
    if (error) throw error;
  }
}

async function appendSignedMedia(rows: any[]) {
  const service = getServiceClient();
  const media = rows.flatMap((row) => row.review_media || []).filter((item: any) => item.is_visible);
  const { data } = media.length
    ? await service.storage.from('review-media').createSignedUrls(media.map((item: any) => item.storage_path), 3600)
    : { data: [] };
  const urlByPath = new Map((data || []).map((item: any) => [item.path, item.signedUrl]));
  return rows.map((row) => {
    const replies = Array.isArray(row.review_replies)
      ? row.review_replies
      : row.review_replies
        ? [row.review_replies]
        : [];
    return {
      ...row,
      review_media: (row.review_media || []).filter((item: any) => item.is_visible).map((item: any) => ({
        id: item.id, media_type: item.media_type, mime_type: item.mime_type, url: urlByPath.get(item.storage_path) || '',
      })),
      review_replies: replies
        .filter((item: any) => item.published)
        .map((item: any) => ({ reply_text: item.reply_text, published: true })),
    };
  });
}

async function listPublished(body: any) {
  const service = getServiceClient();
  const page = Math.max(1, Math.min(1000, Number(body.page || 1)));
  const limit = Math.max(1, Math.min(24, Number(body.limit || 12)));
  const from = (page - 1) * limit;
  const mediaRelation = body.withMedia
    ? 'review_media!inner(id, media_type, mime_type, storage_path, is_visible, sort_order)'
    : 'review_media(id, media_type, mime_type, storage_path, is_visible, sort_order)';
  let query = service.from('reviews').select(`public_id, reviewer_name, city, rating, published_content, source, source_reviewed_at, is_verified, published_at, created_at, ${mediaRelation}, review_replies(reply_text, published)`, { count: 'exact' }).eq('status', 'published');
  if (body.rating) query = query.eq('rating', Number(body.rating));
  if (body.source && SOURCES.has(body.source)) query = query.eq('source', body.source);
  if (body.verifiedOnly) query = query.eq('is_verified', true);
  if (body.withMedia) query = query.eq('review_media.is_visible', true);
  const sort = clean(body.sort, 30);
  if (sort === 'oldest') query = query.order('published_at', { ascending: true });
  else if (sort === 'highest') query = query.order('rating', { ascending: false, nullsFirst: false });
  else if (sort === 'lowest') query = query.order('rating', { ascending: true, nullsFirst: false });
  else query = query.order('published_at', { ascending: false });
  const { data, error, count } = await query.range(from, from + limit - 1);
  if (error) throw error;
  const withMedia = await appendSignedMedia(data || []);
  const { data: ratings, error: ratingsError } = await service.from('reviews').select('rating').eq('status', 'published');
  if (ratingsError) throw ratingsError;
  const rated = (ratings || []).filter((row: any) => Number(row.rating) >= 1);
  const distribution = [1, 2, 3, 4, 5].reduce((acc: any, value) => ({ ...acc, [value]: rated.filter((row: any) => row.rating === value).length }), {});
  const average = rated.length ? rated.reduce((sum: number, row: any) => sum + Number(row.rating), 0) / rated.length : 0;
  return { reviews: withMedia, count: count || 0, page, limit, summary: { average, ratedCount: rated.length, publishedCount: ratings?.length || 0, distribution } };
}

async function submitReview(req: Request, form: FormData, admin: boolean) {
  const service = getServiceClient();
  if (!admin && !(await enforceRateLimit(req))) return jsonResponse({ error: 'rate_limit_exceeded' }, 429);
  const source = admin ? clean(form.get('source'), 30) : 'website';
  const ratingRaw = clean(form.get('rating'), 2);
  const rating = ratingRaw ? Number(ratingRaw) : null;
  const content = sanitizeReviewHtml(form.get('content'));
  const reviewerName = clean(form.get('name'), 120);
  const files = form.getAll('media').filter((item): item is File => item instanceof File && item.size > 0);
  const mediaTypes = form.getAll('mediaType').map((value) => clean(value, 20));
  if (!SOURCES.has(source)) return jsonResponse({ error: 'invalid_source' }, 400);
  if (!reviewerName) return jsonResponse({ error: 'reviewer_name_required' }, 400);
  if (!admin && (!rating || rating < 1 || rating > 5)) return jsonResponse({ error: 'rating_required' }, 400);
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return jsonResponse({ error: 'invalid_rating' }, 400);
  if (!admin && !hasReadableContent(content)) return jsonResponse({ error: 'content_required' }, 400);
  if (admin && !hasReadableContent(content) && files.length === 0) return jsonResponse({ error: 'content_or_screenshot_required' }, 400);
  const consent = form.get('consent') === 'true';
  const externalPermission = form.get('externalPermission') === 'true';
  if ((!admin && !consent) || (admin && source !== 'website' && !externalPermission)) return jsonResponse({ error: 'publication_consent_required' }, 400);
  const invitation = await resolveInvitation(clean(form.get('invitationToken'), 160));
  const printOrderId = invitation?.print_order_id || clean(form.get('printOrderId'), 80) || null;
  const storeOrderId = invitation?.store_order_id || clean(form.get('storeOrderId'), 80) || null;
  const verifiedOrder = await isCompletedOrder(printOrderId || '', storeOrderId || '');
  const requestedStatus = clean(form.get('status'), 20);
  const status = admin && STATUSES.has(requestedStatus) ? requestedStatus : 'pending';
  const { data: review, error } = await service.from('reviews').insert({
    reviewer_name: reviewerName, city: clean(form.get('city'), 100) || null, rating,
    original_content: content, published_content: content, source,
    source_reviewed_at: clean(form.get('reviewedAt'), 40) || null, status,
    customer_id: invitation?.customer_id || null,
    print_order_id: printOrderId,
    store_order_id: storeOrderId,
    invitation_id: invitation?.id || null,
    is_verified: verifiedOrder && (Boolean(invitation) || (admin && form.get('verified') === 'true')),
    publication_consent: consent || externalPermission,
    external_permission_confirmed: externalPermission,
    submitted_contact: clean(form.get('contact'), 180) || null,
    notify_on_publish: form.get('notifyOnPublish') === 'true',
    published_at: status === 'published' ? new Date().toISOString() : null,
  }).select('id, public_id, status').single();
  if (error) throw error;
  try { await uploadMedia(review.id, files, mediaTypes); }
  catch (mediaError) { await service.from('reviews').delete().eq('id', review.id); throw mediaError; }
  if (invitation) await service.from('review_invitations').update({ used_at: new Date().toISOString() }).eq('id', invitation.id);
  return jsonResponse({ success: true, review: { publicId: review.public_id, status: review.status } }, 201);
}

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
  try {
    if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
      const form = await req.formData();
      const action = clean(form.get('action'), 30);
      const admin = action === 'admin_submit' ? await requireAdmin(req) : false;
      if (action === 'admin_submit' && !admin) return jsonResponse({ error: 'not_authorized' }, 403);
      if (!['submit', 'admin_submit'].includes(action)) return jsonResponse({ error: 'invalid_action' }, 400);
      return await submitReview(req, form, admin);
    }
    const body = await req.json();
    if (body.action === 'list') return jsonResponse(await listPublished(body));
    if (body.action === 'create_invitation') {
      if (!(await requireAdmin(req))) return jsonResponse({ error: 'not_authorized' }, 403);
      return jsonResponse(await createInvitation(body), 201);
    }
    if (body.action === 'report') {
      if (!(await enforceRateLimit(req))) return jsonResponse({ error: 'rate_limit_exceeded' }, 429);
      const service = getServiceClient();
      const { data: review } = await service.from('reviews').select('id').eq('public_id', clean(body.publicId, 80)).eq('status', 'published').maybeSingle();
      if (!review) return jsonResponse({ error: 'review_not_found' }, 404);
      const { error } = await service.from('review_reports').insert({ review_id: review.id, reason: clean(body.reason, 100), details: clean(body.details, 1000), reporter_contact: clean(body.contact, 180) || null });
      if (error) throw error;
      return jsonResponse({ success: true }, 201);
    }
    return jsonResponse({ error: 'invalid_action' }, 400);
  } catch (error) {
    console.error('review-api error:', error);
    return jsonResponse({ error: clean(error?.message, 120) || 'review_service_unavailable' }, 500);
  }
});
