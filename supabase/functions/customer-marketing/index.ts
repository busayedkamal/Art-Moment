import { handleOptions, jsonResponse } from '../_shared/cors.ts';
import { sendEmail } from '../_shared/email.ts';
import { getServiceClient } from '../_shared/supabase.ts';

type CustomerRow = {
  id: string;
  name?: string | null;
  email?: string | null;
  marketing_opt_in?: boolean | null;
};

type MessageTemplateRow = {
  id: string;
  template_key: string;
  name: string;
  category?: string | null;
  subject?: string | null;
  body?: string | null;
  is_active?: boolean | null;
};

function getBearerToken(req: Request) {
  const header = req.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1] || '';
}

async function isAdminRequest(req: Request, supabase: ReturnType<typeof getServiceClient>) {
  const token = getBearerToken(req);
  if (!token) return false;

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return false;

  const { data: admins, error: adminError } = await supabase
    .from('admin_users')
    .select('user_id, email');
  if (adminError) throw adminError;

  if (!admins?.length) return false;
  const userEmail = String(user.email || '').toLowerCase();
  return admins.some((admin: Record<string, unknown>) => (
    String(admin.user_id || '') === user.id
    || (!admin.user_id && !!userEmail && String(admin.email || '').toLowerCase() === userEmail)
  ));
}

function cleanText(value: unknown, maxLength = 2000) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isValidEmail(value: unknown) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function getSigningSecret() {
  const secret = Deno.env.get('MARKETING_UNSUBSCRIBE_SECRET')
    || Deno.env.get('CUSTOMER_SESSION_SECRET')
    || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret) throw new Error('marketing_secret_missing');
  return secret;
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function textToBase64Url(value: string) {
  return bytesToBase64Url(new TextEncoder().encode(value));
}

function base64UrlToText(value: string) {
  return new TextDecoder().decode(base64UrlToBytes(value));
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return result === 0;
}

async function signTokenPayload(data: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(getSigningSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return bytesToBase64Url(new Uint8Array(signature));
}

async function createUnsubscribeToken(customerId: string) {
  const payload = textToBase64Url(JSON.stringify({
    aud: 'marketing_unsubscribe',
    iat: Math.floor(Date.now() / 1000),
    sub: customerId,
  }));
  const signature = await signTokenPayload(payload);
  return `${payload}.${signature}`;
}

async function verifyUnsubscribeToken(token: unknown) {
  try {
    const value = String(token || '').trim();
    const [payload, signature] = value.split('.');
    if (!payload || !signature) return null;

    const expectedSignature = await signTokenPayload(payload);
    if (!timingSafeEqual(signature, expectedSignature)) return null;

    const parsed = JSON.parse(base64UrlToText(payload)) as { aud?: string; sub?: string };
    if (parsed.aud !== 'marketing_unsubscribe' || !parsed.sub) return null;
    return parsed.sub;
  } catch {
    return null;
  }
}

function getPublicSiteUrl(req: Request) {
  return (Deno.env.get('PUBLIC_SITE_URL') || Deno.env.get('APP_BASE_URL') || req.headers.get('origin') || 'https://art-moment.com').replace(/\/+$/, '');
}

function campaignEmailHtml(input: {
  title: string;
  body: string;
  customerName: string;
  unsubscribeUrl: string;
}) {
  return `
    <div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.9;color:#4A4A4A;background:#F8F5F2;padding:28px">
      <div style="max-width:580px;margin:auto;background:#fff;border:1px solid #ead8da;border-radius:24px;padding:28px">
        <p style="margin:0 0 8px;color:#C5A059;font-weight:700">لحظة فن Art Moment</p>
        <h2 style="margin:0 0 14px;color:#4A4A4A">${escapeHtml(input.title)}</h2>
        <p style="margin:0 0 18px">مرحباً ${escapeHtml(input.customerName || 'عميل لحظة فن')}،</p>
        <div style="white-space:pre-line;margin:0 0 22px">${escapeHtml(input.body)}</div>
        <a href="${escapeHtml(input.unsubscribeUrl)}" style="font-size:12px;color:#777;text-decoration:underline">إلغاء الاشتراك في الرسائل التسويقية</a>
      </div>
    </div>
  `;
}

function notificationEmailHtml(input: {
  title: string;
  body: string;
  customerName: string;
}) {
  return `
    <div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.9;color:#4A4A4A;background:#F8F5F2;padding:28px">
      <div style="max-width:580px;margin:auto;background:#fff;border:1px solid #ead8da;border-radius:24px;padding:28px">
        <p style="margin:0 0 8px;color:#C5A059;font-weight:700">لحظة فن Art Moment</p>
        <h2 style="margin:0 0 14px;color:#4A4A4A">${escapeHtml(input.title)}</h2>
        <p style="margin:0 0 18px">مرحباً ${escapeHtml(input.customerName || 'عميل لحظة فن')}،</p>
        <div style="white-space:pre-line;margin:0 0 22px">${escapeHtml(input.body)}</div>
      </div>
    </div>
  `;
}

function renderTemplate(value: string, variables: Record<string, string>) {
  return String(value || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => (
    Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : match
  ));
}

async function logMessage(
  supabase: ReturnType<typeof getServiceClient>,
  row: Record<string, unknown>,
) {
  const { data, error } = await supabase
    .from('customer_message_logs')
    .insert(row)
    .select('id')
    .maybeSingle();
  if (error && !/customer_message_logs|schema cache|relation|does not exist/i.test(error.message || '')) {
    throw error;
  }
  return data as Record<string, unknown> | null;
}

async function getNotificationRetryContext(
  supabase: ReturnType<typeof getServiceClient>,
  retryOfLogId: unknown,
) {
  const { data: settings, error: settingsError } = await supabase
    .from('settings')
    .select('notification_retry_limit')
    .eq('id', 1)
    .maybeSingle();

  if (settingsError && !/notification_retry_limit|schema cache|column|does not exist/i.test(settingsError.message || '')) {
    throw settingsError;
  }

  const parsedLimit = Number(settings?.notification_retry_limit ?? 3);
  const retryLimit = Number.isFinite(parsedLimit)
    ? Math.min(10, Math.max(0, Math.round(parsedLimit)))
    : 3;
  const sourceLogId = cleanText(retryOfLogId, 80);

  if (!sourceLogId) {
    return {
      allowed: true,
      retryLimit,
      retryCount: 0,
      retryOfLogId: null,
      originalMetadata: {} as Record<string, unknown>,
    };
  }

  const { data: sourceLog, error: sourceError } = await supabase
    .from('customer_message_logs')
    .select('id, status, metadata')
    .eq('id', sourceLogId)
    .maybeSingle();
  if (sourceError) throw sourceError;
  if (!sourceLog || sourceLog.status !== 'failed') {
    return {
      allowed: false,
      error: 'invalid_notification_retry',
      retryLimit,
      retryCount: 0,
      retryOfLogId: sourceLogId,
      originalMetadata: {} as Record<string, unknown>,
    };
  }

  const originalMetadata = sourceLog.metadata && typeof sourceLog.metadata === 'object'
    ? sourceLog.metadata as Record<string, unknown>
    : {};
  const parsedCount = Number(originalMetadata.retryCount ?? originalMetadata.retry_count ?? 0);
  const currentRetryCount = Number.isFinite(parsedCount) ? Math.max(0, Math.round(parsedCount)) : 0;

  return {
    allowed: currentRetryCount < retryLimit,
    error: currentRetryCount < retryLimit ? null : 'notification_retry_limit_reached',
    retryLimit,
    retryCount: currentRetryCount + 1,
    retryOfLogId: sourceLogId,
    originalMetadata,
  };
}

async function closeRetriedLog(
  supabase: ReturnType<typeof getServiceClient>,
  retryContext: Awaited<ReturnType<typeof getNotificationRetryContext>>,
  outcome: 'sent' | 'failed',
  replacementLogId?: unknown,
) {
  if (!retryContext.retryOfLogId) return;

  const { error } = await supabase
    .from('customer_message_logs')
    .update({
      status: outcome === 'sent' ? 'completed' : 'skipped',
      metadata: {
        ...retryContext.originalMetadata,
        retryOutcome: outcome,
        retryResolvedAt: new Date().toISOString(),
        replacementLogId: replacementLogId || null,
      },
    })
    .eq('id', retryContext.retryOfLogId);

  if (error && !/customer_message_logs|schema cache|relation|does not exist/i.test(error.message || '')) {
    throw error;
  }
}

Deno.serve(async (req) => {
  const optionsResponse = handleOptions(req);
  if (optionsResponse) return optionsResponse;

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }

  try {
    const body = await req.json();
    const action = String(body?.action || '').trim();
    const supabase = getServiceClient();

    if (action === 'unsubscribe') {
      const customerId = await verifyUnsubscribeToken(body?.token);
      if (!customerId) return jsonResponse({ error: 'invalid_unsubscribe_token' }, 400);

      const unsubscribedAt = new Date().toISOString();
      const { data: customer, error: customerError } = await supabase
        .from('customers')
        .update({
          marketing_opt_in: false,
          marketing_unsubscribed_at: unsubscribedAt,
        })
        .eq('id', customerId)
        .select('id, name, email')
        .maybeSingle();
      if (customerError) throw customerError;
      if (!customer) return jsonResponse({ error: 'customer_not_found' }, 404);

      await logMessage(supabase, {
        customer_id: customer.id,
        channel: 'email',
        type: 'marketing_unsubscribe',
        subject: 'إلغاء الاشتراك',
        body: 'ألغى العميل الاشتراك في الرسائل التسويقية.',
        status: 'completed',
        sent_at: unsubscribedAt,
        metadata: { source: 'unsubscribe_link' },
      });

      return jsonResponse({ ok: true, customer: { name: customer.name || '' } });
    }

    if (action === 'send_campaign') {
      if (!await isAdminRequest(req, supabase)) {
        return jsonResponse({ error: 'unauthorized' }, 401);
      }

      const subject = cleanText(body?.subject, 140);
      const title = cleanText(body?.title || subject, 160);
      const message = cleanText(body?.message, 5000);
      if (!subject || !title || !message) {
        return jsonResponse({ error: 'invalid_campaign' }, 400);
      }

      let query = supabase
        .from('customers')
        .select('id, name, email, marketing_opt_in')
        .eq('marketing_opt_in', true)
        .not('email', 'is', null);

      const customerIds = Array.isArray(body?.customerIds)
        ? body.customerIds.map((id: unknown) => String(id)).filter(Boolean).slice(0, 500)
        : [];
      if (customerIds.length > 0) {
        query = query.in('id', customerIds);
      }

      const { data: customers, error: customersError } = await query;
      if (customersError) throw customersError;

      const recipients = (customers || []).filter((customer: CustomerRow) => (
        customer.marketing_opt_in === true && isValidEmail(customer.email)
      ));

      const campaignId = crypto.randomUUID();
      const siteUrl = getPublicSiteUrl(req);
      let sent = 0;
      let failed = 0;

      for (const customer of recipients) {
        const token = await createUnsubscribeToken(String(customer.id));
        const unsubscribeUrl = `${siteUrl}/marketing/unsubscribe?token=${encodeURIComponent(token)}`;
        const customerName = String(customer.name || 'عميل لحظة فن');
        const variables = {
          customer_name: customerName,
        };
        const personalizedTitle = renderTemplate(title, variables);
        const personalizedMessage = renderTemplate(message, variables);

        try {
          await sendEmail({
            to: String(customer.email),
            subject,
            html: campaignEmailHtml({ title: personalizedTitle, body: personalizedMessage, customerName, unsubscribeUrl }),
            text: `${personalizedTitle}\n\n${personalizedMessage}\n\nإلغاء الاشتراك: ${unsubscribeUrl}`,
            tags: [
              { name: 'type', value: 'marketing_campaign' },
              { name: 'campaign', value: campaignId.slice(0, 32) },
            ],
          });
          sent += 1;
          await logMessage(supabase, {
            customer_id: customer.id,
            channel: 'email',
            type: 'marketing_campaign',
            subject,
            body: personalizedMessage,
            status: 'sent',
            sent_at: new Date().toISOString(),
            metadata: { campaignId, title },
          });
        } catch (emailError) {
          failed += 1;
          console.error('marketing email error:', emailError);
          await logMessage(supabase, {
            customer_id: customer.id,
            channel: 'email',
            type: 'marketing_campaign',
            subject,
            body: message,
            status: 'failed',
            error_message: emailError instanceof Error ? emailError.message : 'email_failed',
            metadata: { campaignId, title },
          });
        }
      }

      return jsonResponse({
        campaignId,
        sent,
        failed,
        skipped: Math.max(0, (customers || []).length - recipients.length),
        eligible: recipients.length,
      });
    }

    if (action === 'send_template') {
      if (!await isAdminRequest(req, supabase)) {
        return jsonResponse({ error: 'unauthorized' }, 401);
      }

      const templateKey = cleanText(body?.templateKey, 120);
      const customerId = cleanText(body?.customerId, 80);
      const fallbackEmail = cleanText(body?.email, 240);
      const fallbackName = cleanText(body?.customerName || 'عميل لحظة فن', 160);
      if (!templateKey || (!customerId && !isValidEmail(fallbackEmail))) {
        return jsonResponse({ error: 'invalid_template_request' }, 400);
      }

      const retryContext = await getNotificationRetryContext(supabase, body?.retryOfLogId);
      if (!retryContext.allowed) {
        return jsonResponse({
          error: retryContext.error || 'notification_retry_limit_reached',
          retryCount: Math.max(0, retryContext.retryCount - 1),
          retryLimit: retryContext.retryLimit,
        }, 409);
      }

      const { data: template, error: templateError } = await supabase
        .from('customer_message_templates')
        .select('id, template_key, name, category, subject, body, is_active')
        .eq('template_key', templateKey)
        .eq('is_active', true)
        .maybeSingle();
      if (templateError) throw templateError;
      if (!template) return jsonResponse({ error: 'template_not_found' }, 404);

      let customer: CustomerRow | null = null;
      if (customerId) {
        const { data: customerRow, error: customerError } = await supabase
          .from('customers')
          .select('id, name, email, marketing_opt_in')
          .eq('id', customerId)
          .maybeSingle();
        if (customerError) throw customerError;
        customer = customerRow as CustomerRow | null;
      }

      const targetEmail = String(customer?.email || fallbackEmail || '').trim();
      const customerName = String(customer?.name || fallbackName || 'عميل لحظة فن').trim();
      if (!isValidEmail(targetEmail)) {
        return jsonResponse({ error: 'missing_customer_email' }, 400);
      }

      const activeTemplate = template as MessageTemplateRow;
      if (activeTemplate.category === 'marketing' && customer?.marketing_opt_in !== true) {
        return jsonResponse({ error: 'marketing_opt_in_required' }, 400);
      }

      const variables: Record<string, string> = {};
      if (body?.variables && typeof body.variables === 'object') {
        for (const [key, value] of Object.entries(body.variables as Record<string, unknown>)) {
          variables[key] = cleanText(value, 1000);
        }
      }
      variables.customer_name = variables.customer_name || customerName;

      const subject = renderTemplate(activeTemplate.subject || activeTemplate.name || 'رسالة من لحظة فن', variables);
      const message = renderTemplate(activeTemplate.body || '', variables);
      const siteUrl = getPublicSiteUrl(req);

      let html = notificationEmailHtml({ title: subject, body: message, customerName });
      let text = message;

      if (activeTemplate.category === 'marketing' && customer?.id) {
        const token = await createUnsubscribeToken(String(customer.id));
        const unsubscribeUrl = `${siteUrl}/marketing/unsubscribe?token=${encodeURIComponent(token)}`;
        html = campaignEmailHtml({ title: subject, body: message, customerName, unsubscribeUrl });
        text = `${message}\n\nإلغاء الاشتراك: ${unsubscribeUrl}`;
      }

      try {
        await sendEmail({
          to: targetEmail,
          subject,
          html,
          text,
          tags: [
            { name: 'type', value: 'customer_template' },
            { name: 'template', value: activeTemplate.template_key.slice(0, 32) },
          ],
        });

        const sentLog = await logMessage(supabase, {
          customer_id: customer?.id || null,
          channel: 'email',
          type: `template_${activeTemplate.category || 'general'}`,
          subject,
          body: message,
          status: 'sent',
          sent_at: new Date().toISOString(),
          metadata: {
            source: 'admin_order_panel',
            templateKey: activeTemplate.template_key,
            templateName: activeTemplate.name,
            variables,
            retryCount: retryContext.retryCount,
            retryLimit: retryContext.retryLimit,
            retryOfLogId: retryContext.retryOfLogId,
          },
        });
        await closeRetriedLog(supabase, retryContext, 'sent', sentLog?.id);
      } catch (emailError) {
        const failedLog = await logMessage(supabase, {
          customer_id: customer?.id || null,
          channel: 'email',
          type: `template_${activeTemplate.category || 'general'}`,
          subject,
          body: message,
          status: 'failed',
          error_message: emailError instanceof Error ? emailError.message : 'email_failed',
          metadata: {
            source: 'admin_order_panel',
            templateKey: activeTemplate.template_key,
            templateName: activeTemplate.name,
            variables,
            retryCount: retryContext.retryCount,
            retryLimit: retryContext.retryLimit,
            retryOfLogId: retryContext.retryOfLogId,
          },
        });
        await closeRetriedLog(supabase, retryContext, 'failed', failedLog?.id);
        throw emailError;
      }

      return jsonResponse({
        ok: true,
        sent: 1,
        template: {
          key: activeTemplate.template_key,
          name: activeTemplate.name,
        },
      });
    }

    return jsonResponse({ error: 'unknown_action' }, 400);
  } catch (error) {
    console.error('customer-marketing error:', error);
    const message = error instanceof Error ? error.message : 'customer_marketing_failed';
    return jsonResponse({ error: message }, 500);
  }
});
