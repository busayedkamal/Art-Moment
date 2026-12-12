import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Ban, BellRing, Check, ChevronDown, ExternalLink, Eye, EyeOff, ImagePlus, Link2, Loader2, Mail, MessageCircle, MessageCircleReply, MessageSquareText, Pencil, Plus, RefreshCw, Search, Send, ShieldAlert, Smartphone, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import ReviewEditor from '../components/reviews/ReviewEditor';
import StarRating from '../components/reviews/StarRating';
import { appendReviewMedia, invokeReview, plainReviewText, REVIEW_SOURCES } from '../utils/reviewApi';

const STATUS_META = {
  pending: { label: 'بانتظار المراجعة', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  published: { label: 'منشور', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'مرفوض', className: 'bg-red-50 text-red-700 border-red-200' },
  hidden: { label: 'مخفي', className: 'bg-[#FAF9F7] text-[#666666] border-[#262626]/15' },
};

const normalizeCustomerPhone = (value) => String(value || '').replace(/\D/g, '').replace(/^00966/, '0').replace(/^966/, '0');

function VerifiedInviteModal({ onClose }) {
  const [customers, setCustomers] = useState([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [shareUrl, setShareUrl] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [customerResult, walletResult, reviewResult] = await Promise.all([
          supabase.from('customers').select('id, name, phone').order('name', { ascending: true }),
          supabase.from('wallets').select('customer_id, phone, subscription_code').not('subscription_code', 'is', null),
          supabase.from('reviews').select('customer_id').eq('status', 'published').eq('is_verified', true).not('customer_id', 'is', null),
        ]);
        if (customerResult.error) throw customerResult.error;
        if (walletResult.error) throw walletResult.error;
        if (reviewResult.error) throw reviewResult.error;
        const walletsByCustomer = new Map();
        const walletsByPhone = new Map();
        (walletResult.data || []).forEach((wallet) => {
          if (wallet.customer_id) walletsByCustomer.set(wallet.customer_id, wallet);
          const phone = normalizeCustomerPhone(wallet.phone);
          if (phone) walletsByPhone.set(phone, wallet);
        });
        const reviewedCustomerIds = new Set((reviewResult.data || []).map((review) => review.customer_id));
        const rows = (customerResult.data || []).map((customer) => {
          const wallet = walletsByCustomer.get(customer.id) || walletsByPhone.get(normalizeCustomerPhone(customer.phone));
          return {
            ...customer,
            subscriptionCode: wallet?.subscription_code || '',
            hasPublishedVerifiedReview: reviewedCustomerIds.has(customer.id),
          };
        });
        if (active) setCustomers(rows);
      } catch (error) {
        console.error(error);
        toast.error('تعذر تحميل بيانات العملاء');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const digits = normalizeCustomerPhone(term);
    return customers.filter((customer) => {
      const phone = normalizeCustomerPhone(customer.phone);
      const subscription = String(customer.subscriptionCode || '').toLowerCase();
      const name = String(customer.name || '').toLowerCase();
      return name.includes(term) || (digits && phone.includes(digits)) || subscription.includes(term);
    }).slice(0, 8);
  }, [customers, query]);

  const create = async () => {
    if (!selected) return toast.error('اختر العميل من القائمة أولًا.');
    setSaving(true);
    try {
      const result = await invokeReview({ action: 'create_invitation', customerId: selected.id });
      const message = `أهلًا ${selected.name}،\n\nيسعدنا في لحظة فن معرفة رأيك في تجربتك معنا. تقييمك يساعدنا على تحسين خدماتنا، ويساعد الآخرين على اتخاذ قرارهم بثقة.\n\nشاركنا تقييمك من خلال الرابط التالي:\n${result.url}\n\nشكرًا لثقتك بلحظة فن.`;
      setShareMessage(message);
      setShareUrl(result.url);
      if (navigator.share) {
        try {
          await navigator.share({ title: 'دعوة لتقييم تجربتك مع لحظة فن', text: message, url: result.url });
          toast.success('تم فتح مشاركة الرسالة');
          onClose();
          return;
        } catch (shareError) {
          if (shareError?.name !== 'AbortError') console.error('Share dialog error:', shareError);
        }
      }
      toast.success('تم إنشاء الرابط؛ اختر منصة النشر');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const normalizedSharePhone = (() => {
    const phone = normalizeCustomerPhone(selected?.phone);
    return phone.startsWith('0') ? `966${phone.slice(1)}` : phone;
  })();
  const encodedMessage = encodeURIComponent(shareMessage);

  return <div className="fixed inset-0 z-[100] grid place-items-center bg-black/55 p-3" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="w-full max-w-lg rounded-lg bg-white p-4 shadow-2xl sm:p-6" dir="rtl"><div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-black">إنشاء رابط تقييم موثوق</h2><p className="mt-1 text-xs leading-6 text-[#666666]">ابحث بالاسم أو رقم الاشتراك أو رقم الجوال، ثم اختر العميل الصحيح.</p></div><button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-md border" title="إغلاق"><X size={17} /></button></div>
    <label className="relative mt-5 block"><Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666]" /><input autoFocus value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} placeholder="الاسم أو رقم الاشتراك أو رقم الجوال" className="h-12 w-full rounded-lg border pr-10 pl-3 outline-none focus:border-[#C6A56B]" /></label>
    <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">{loading ? <div className="grid h-24 place-items-center"><Loader2 className="animate-spin text-[#C6A56B]" /></div> : query.trim() && matches.length === 0 ? <p className="rounded-lg bg-[#FAF9F7] p-4 text-center text-sm text-[#666666]">لا يوجد عميل مطابق.</p> : matches.map((customer) => <button type="button" key={customer.id} onClick={() => setSelected(customer)} className={`flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-right ${selected?.id === customer.id ? 'border-[#C6A56B] bg-[#C6A56B]/10' : 'bg-white hover:bg-[#FAF9F7]'}`}><div className="min-w-0"><strong className="block truncate text-sm">{customer.name}</strong><span className="mt-1 block text-xs text-[#666666]" dir="ltr">{customer.phone || 'بدون رقم جوال'}</span></div><span title={customer.hasPublishedVerifiedReview ? 'سبق أن نشر العميل تقييمًا موثوقًا' : 'لم يُنشر للعميل تقييم موثوق بعد'} className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-black ${customer.hasPublishedVerifiedReview ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-transparent bg-[#FAF9F7] text-[#262626]'}`}>{customer.hasPublishedVerifiedReview && <Check size={13} />}{customer.subscriptionCode || 'بدون اشتراك'}</span></button>)}</div>
    {query.trim() && <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#666666]"><span className="inline-block size-2 rounded-full bg-emerald-500" />الرمز الأخضر يعني أن للعميل تقييمًا موثوقًا منشورًا، ويمكن إنشاء رابط جديد له.</p>}
    {selected && <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><BadgeCheck size={18} className="shrink-0" /><span>سيُنشأ الرابط للعميل <strong>{selected.name}</strong></span></div>}
    {shareMessage && <div className="mt-4 rounded-lg border bg-[#FAF9F7] p-3"><p className="mb-3 text-xs font-black text-[#666666]">اختر منصة النشر</p><div className="grid grid-cols-2 gap-2"><a href={`https://wa.me/${normalizedSharePhone}?text=${encodedMessage}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-black text-emerald-700"><MessageCircle size={17} /> واتساب</a><a href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareMessage.replace(shareUrl, '').trim())}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-sky-200 bg-sky-50 text-xs font-black text-sky-700"><Send size={17} /> تيليجرام</a><a href={`sms:${normalizedSharePhone}?body=${encodedMessage}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border bg-white text-xs font-black text-[#262626]"><Smartphone size={17} /> رسالة نصية</a><a href={`mailto:?subject=${encodeURIComponent('دعوة لتقييم تجربتك مع لحظة فن')}&body=${encodedMessage}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border bg-white text-xs font-black text-[#262626]"><Mail size={17} /> البريد</a></div></div>}
    <div className="mt-5 grid grid-cols-2 gap-2"><button type="button" onClick={onClose} className="h-11 rounded-lg border text-sm font-bold">إلغاء</button><button type="button" onClick={create} disabled={!selected || saving || Boolean(shareMessage)} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#262626] px-2 text-sm font-black text-white hover:bg-[#404040] disabled:opacity-40">{saving ? <Loader2 size={17} className="animate-spin" /> : <Link2 size={17} />} إنشاء ونشر</button></div></section></div>;
}

async function signReviewMedia(rows) {
  const media = rows.flatMap((row) => row.review_media || []);
  const { data, error } = media.length
    ? await supabase.storage.from('review-media').createSignedUrls(media.map((item) => item.storage_path), 3600)
    : { data: [], error: null };
  if (error) throw error;
  const map = new Map((data || []).map((item) => [item.path, item.signedUrl]));
  return rows.map((row) => ({
    ...row,
    review_media: (row.review_media || []).map((item) => ({ ...item, url: map.get(item.storage_path) || '' })),
    review_replies: Array.isArray(row.review_replies)
      ? row.review_replies
      : row.review_replies
        ? [row.review_replies]
        : [],
  }));
}

function ManualReviewModal({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [source, setSource] = useState('whatsapp');
  const [rating, setRating] = useState(0);
  const [content, setContent] = useState('');
  const [reviewedAt, setReviewedAt] = useState('');
  const [status, setStatus] = useState('published');
  const [permission, setPermission] = useState(false);
  const [verified, setVerified] = useState(false);
  const [printOrderId, setPrintOrderId] = useState('');
  const [storeOrderId, setStoreOrderId] = useState('');
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  const addFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    const images = selected.filter((file) => file.type.startsWith('image/'));
    const videos = selected.filter((file) => file.type.startsWith('video/'));
    if (images.length > 5 || videos.length > 1) return toast.error('الحد الأقصى 5 صور وفيديو واحد.');
    if (images.some((file) => file.size > 5 * 1024 * 1024) || videos.some((file) => file.size > 50 * 1024 * 1024)) return toast.error('حجم أحد الملفات أكبر من الحد المسموح.');
    setFiles(selected);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return toast.error('اكتب اسم العميل.');
    if (!plainReviewText(content).trim() && files.length === 0) return toast.error('أضف نص المراجعة أو صورة المحادثة.');
    if (!permission) return toast.error('أكد موافقة العميل على النشر.');
    if (printOrderId && storeOrderId) return toast.error('اربط المراجعة بطلب واحد فقط.');
    setSaving(true);
    try {
      const form = new FormData();
      form.append('action', 'admin_submit');
      form.append('name', name.trim()); form.append('city', city.trim()); form.append('source', source);
      form.append('rating', rating ? String(rating) : ''); form.append('content', content);
      form.append('reviewedAt', reviewedAt ? new Date(reviewedAt).toISOString() : ''); form.append('status', status);
      form.append('externalPermission', 'true'); form.append('verified', String(verified));
      form.append('printOrderId', printOrderId.trim()); form.append('storeOrderId', storeOrderId.trim());
      appendReviewMedia(form, files, source === 'whatsapp' ? 'screenshot' : 'image');
      await invokeReview(form);
      toast.success('تمت إضافة المراجعة');
      onCreated(); onClose();
    } catch (error) { toast.error(error.message); }
    finally { setSaving(false); }
  };

  return <div className="fixed inset-0 z-[80] grid place-items-center bg-black/45 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form onSubmit={submit} className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-4 shadow-2xl sm:p-6" dir="rtl"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-xl font-black">إضافة مراجعة خارجية</h2><p className="mt-1 text-xs text-[#666666]">واتساب أو إحدى منصات التواصل</p></div><button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-lg border"><X size={18} /></button></div>
    <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">اسم العميل *<input value={name} onChange={(e) => setName(e.target.value)} className="mt-2 h-11 w-full rounded-lg border px-3" /></label><label className="text-sm font-bold">المدينة<input value={city} onChange={(e) => setCity(e.target.value)} className="mt-2 h-11 w-full rounded-lg border px-3" /></label><label className="text-sm font-bold">المصدر<select value={source} onChange={(e) => setSource(e.target.value)} className="mt-2 h-11 w-full rounded-lg border bg-white px-3">{Object.entries(REVIEW_SOURCES).filter(([value]) => value !== 'website').map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="text-sm font-bold">تاريخ المراجعة<input type="datetime-local" value={reviewedAt} onChange={(e) => setReviewedAt(e.target.value)} className="mt-2 h-11 w-full rounded-lg border px-3" /></label></div>
    <div className="mt-4"><p className="mb-2 text-sm font-bold">التقييم <span className="font-normal text-[#666666]">(اختياري)</span></p><div className="flex items-center gap-3"><StarRating value={rating} onChange={setRating} size={27} /><button type="button" onClick={() => setRating(0)} className="text-xs text-[#666666] underline">بدون نجوم</button></div></div>
    <div className="mt-4"><label className="mb-2 block text-sm font-bold">نص المراجعة</label><ReviewEditor value={content} onChange={setContent} placeholder="انقل نص رسالة العميل كما وردت..." /></div>
    <div className="mt-4"><button type="button" onClick={() => inputRef.current?.click()} className="inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ImagePlus size={17} /> إرفاق صورة المحادثة أو وسائط</button><input ref={inputRef} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={addFiles} className="hidden" />{files.length > 0 && <p className="mt-2 text-xs text-[#666666]">تم اختيار {files.length} ملف</p>}</div>
    <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">رقم طلب الطباعة <span className="font-normal text-[#666666]">(اختياري)</span><input value={printOrderId} onChange={(e) => setPrintOrderId(e.target.value)} className="mt-2 h-11 w-full rounded-lg border px-3" dir="ltr" /></label><label className="text-sm font-bold">معرّف طلب المتجر <span className="font-normal text-[#666666]">(اختياري)</span><input value={storeOrderId} onChange={(e) => setStoreOrderId(e.target.value)} className="mt-2 h-11 w-full rounded-lg border px-3" dir="ltr" /></label></div>
    <div className="mt-4 grid gap-3 rounded-lg bg-[#FAF9F7] p-4 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} className="size-4 accent-[#262626]" /> طلب مكتمل موثوق</label><label className="text-sm font-bold">حالة البداية<select value={status} onChange={(e) => setStatus(e.target.value)} className="mt-2 h-10 w-full rounded-lg border bg-white px-3"><option value="published">منشور</option><option value="pending">بانتظار المراجعة</option></select></label></div>
    <label className="mt-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6"><input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} className="mt-1 size-4 accent-[#262626]" /> أؤكد أن العميل وافق على نشر هذه المراجعة والمرفقات.</label>
    <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="h-11 rounded-lg border px-5 font-bold">إلغاء</button><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#262626] px-6 font-black text-white hover:bg-[#404040] disabled:opacity-50">{saving ? <Loader2 size={17} className="animate-spin" /> : <Plus size={17} />} إضافة</button></div>
  </form></div>;
}

function ReviewRow({ review, onReload }) {
  const [editing, setEditing] = useState(false);
  const [publishedContent, setPublishedContent] = useState(review.published_content || '');
  const [reply, setReply] = useState(review.review_replies?.[0]?.reply_text || '');
  const [busy, setBusy] = useState(false);
  const status = STATUS_META[review.status] || STATUS_META.pending;
  const notificationContact = String(review.submitted_contact || '').trim();
  const contactHref = notificationContact
    ? notificationContact.includes('@') ? `mailto:${notificationContact}` : `tel:${notificationContact.replace(/\s/g, '')}`
    : '';

  const update = async (values, success) => {
    setBusy(true);
    try { const { error } = await supabase.from('reviews').update(values).eq('id', review.id); if (error) throw error; toast.success(success); onReload(); }
    catch (error) { console.error(error); toast.error('تعذر حفظ التغيير'); }
    finally { setBusy(false); }
  };
  const publish = () => update({ status: 'published', published_at: review.published_at || new Date().toISOString(), hidden_at: null, rejected_at: null, rejection_reason: null }, 'تم نشر المراجعة');
  const reject = () => { const reason = window.prompt('سبب رفض المراجعة:'); if (reason?.trim()) update({ status: 'rejected', rejected_at: new Date().toISOString(), rejection_reason: reason.trim() }, 'تم رفض المراجعة'); };
  const saveContent = async () => { if (!plainReviewText(publishedContent).trim() && review.review_media.length === 0) return toast.error('لا يمكن نشر مراجعة فارغة.'); await update({ published_content: publishedContent }, 'تم تحديث النص المنشور'); setEditing(false); };
  const saveReply = async () => {
    setBusy(true);
    try {
      if (!reply.trim()) { if (review.review_replies?.[0]?.id) await supabase.from('review_replies').delete().eq('id', review.review_replies[0].id); }
      else { const { error } = await supabase.from('review_replies').upsert({ review_id: review.id, reply_text: reply.trim(), published: true }, { onConflict: 'review_id' }); if (error) throw error; }
      toast.success(reply.trim() ? 'تم حفظ الرد' : 'تم حذف الرد'); onReload();
    } catch { toast.error('تعذر حفظ الرد'); } finally { setBusy(false); }
  };
  const toggleMedia = async (media) => { const { error } = await supabase.from('review_media').update({ is_visible: !media.is_visible }).eq('id', media.id); if (error) return toast.error('تعذر تحديث المرفق'); toast.success(media.is_visible ? 'تم إخفاء المرفق' : 'تم إظهار المرفق'); onReload(); };

  return <article id={`review-${review.id}`} className="scroll-mt-24 rounded-lg border bg-white p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-black">{review.reviewer_name}</h3>{review.is_verified && <BadgeCheck size={17} className="text-emerald-600" />}<span className={`rounded-md border px-2 py-1 text-[10px] font-black ${status.className}`}>{status.label}</span><span className="rounded-md bg-[#FAF9F7] px-2 py-1 text-[10px] font-bold text-[#666666]">{REVIEW_SOURCES[review.source]}</span></div><p className="mt-1 text-xs text-[#666666]">{review.city || 'بدون مدينة'} · {new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(review.created_at))}</p></div>{review.rating ? <StarRating value={review.rating} size={16} /> : <span className="text-xs text-[#666666]">بدون تقييم</span>}</div>
    {(review.notify_on_publish || notificationContact) && <div className="mt-4 flex items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sky-900"><BellRing size={19} className="shrink-0" /><div className="min-w-0"><p className="text-xs font-black">طلب إبلاغه عند نشر التقييم</p>{contactHref ? <a href={contactHref} dir="ltr" className="mt-1 block truncate text-sm font-bold underline decoration-sky-300 underline-offset-2">{notificationContact}</a> : <p className="mt-1 text-xs text-sky-700">لم تُسجّل وسيلة تواصل.</p>}</div></div>}
    <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_260px]"><div><div className="rounded-lg bg-[#FAF9F7] p-3"><p className="mb-2 text-[10px] font-black text-[#666666]">النص الأصلي المحفوظ</p><div className="review-content text-sm leading-7 text-[#666666]" dangerouslySetInnerHTML={{ __html: review.original_content || '<p>مراجعة مصورة</p>' }} /></div>{editing ? <div className="mt-3"><ReviewEditor value={publishedContent} onChange={setPublishedContent} /><div className="mt-2 flex gap-2"><button onClick={saveContent} disabled={busy} className="h-9 rounded-md bg-[#262626] px-4 text-xs font-black text-white">حفظ النص</button><button onClick={() => { setEditing(false); setPublishedContent(review.published_content || ''); }} className="h-9 rounded-md border px-4 text-xs font-bold">إلغاء</button></div></div> : <div className="mt-3 rounded-lg border p-3"><div className="flex justify-between"><p className="text-[10px] font-black text-[#666666]">النص المنشور</p><button onClick={() => setEditing(true)} className="text-[#666666] hover:text-[#262626]" title="تعديل النص المنشور"><Pencil size={15} /></button></div><div className="review-content mt-2 text-sm leading-7" dangerouslySetInnerHTML={{ __html: review.published_content || '<p>مراجعة مصورة</p>' }} /></div>}</div>
      <div><textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} placeholder="رد الإدارة على المراجعة" className="w-full rounded-lg border p-3 text-sm outline-none focus:border-[#C6A56B]" /><button onClick={saveReply} disabled={busy} className="mt-2 inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs font-bold"><MessageCircleReply size={15} /> حفظ الرد</button>{review.rejection_reason && <p className="mt-3 rounded-md bg-red-50 p-2 text-xs text-red-700">سبب الرفض: {review.rejection_reason}</p>}</div></div>
    {review.review_media?.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{review.review_media.map((media) => <div key={media.id} className={`relative size-24 overflow-hidden rounded-md border ${media.is_visible ? '' : 'opacity-45'}`}>{media.media_type === 'video' ? <video src={media.url} className="h-full w-full object-cover" controls /> : <img src={media.url} alt="مرفق المراجعة" className="h-full w-full object-cover" />}<button onClick={() => toggleMedia(media)} className="absolute left-1 top-1 grid size-7 place-items-center rounded-full bg-white shadow" title={media.is_visible ? 'إخفاء المرفق' : 'إظهار المرفق'}>{media.is_visible ? <EyeOff size={14} /> : <Eye size={14} />}</button></div>)}</div>}
    <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">{review.status !== 'published' && <button onClick={publish} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-4 text-xs font-black text-white"><Check size={15} /> نشر</button>}{review.status !== 'rejected' && <button onClick={reject} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 text-xs font-black text-red-700"><Ban size={15} /> رفض</button>}{review.status === 'published' && <button onClick={() => update({ status: 'hidden', hidden_at: new Date().toISOString() }, 'تم إخفاء المراجعة')} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md border px-4 text-xs font-bold"><EyeOff size={15} /> إخفاء</button>}{review.status === 'hidden' && <button onClick={publish} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md border px-4 text-xs font-bold"><Eye size={15} /> إعادة النشر</button>}</div>
  </article>;
}

export default function AdminReviews() {
  const [reviews, setReviews] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('pending');
  const [source, setSource] = useState('all');
  const [search, setSearch] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(true);
  const [busyReportId, setBusyReportId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data, error }, { data: reportRows, error: reportsError }] = await Promise.all([
        supabase.from('reviews').select('*, review_media(*), review_replies(*)').order('created_at', { ascending: false }),
        supabase.from('review_reports').select('id, review_id, reason, details, reporter_contact, status, created_at').eq('status', 'open').order('created_at', { ascending: false }),
      ]);
      if (error) throw error; if (reportsError) throw reportsError;
      setReviews(await signReviewMedia(data || [])); setReports(reportRows || []);
    } catch (error) { console.error(error); toast.error('تعذر تحميل مراجعات العملاء'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => reviews.filter((review) => {
    if (status !== 'all' && review.status !== status) return false;
    if (source !== 'all' && review.source !== source) return false;
    const haystack = `${review.reviewer_name} ${review.city || ''} ${review.submitted_contact || ''} ${plainReviewText(review.original_content)} ${review.print_order_id || ''} ${review.store_order_id || ''}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }), [reviews, search, source, status]);
  const counts = reviews.reduce((acc, review) => ({ ...acc, [review.status]: (acc[review.status] || 0) + 1 }), {});

  const showReportedReview = (report) => {
    const review = reviews.find((item) => item.id === report.review_id);
    if (!review) return toast.error('تعذر العثور على المراجعة المرتبطة');
    setStatus('all');
    setSource('all');
    setSearch(review.reviewer_name);
    window.requestAnimationFrame(() => {
      document.getElementById(`review-${review.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const closeReport = async (report, nextStatus) => {
    setBusyReportId(report.id);
    try {
      const { error } = await supabase
        .from('review_reports')
        .update({ status: nextStatus, resolved_at: new Date().toISOString() })
        .eq('id', report.id);
      if (error) throw error;
      toast.success(nextStatus === 'resolved' ? 'تم إغلاق البلاغ بعد المعالجة' : 'تم رفض البلاغ');
      await load();
    } catch (error) {
      console.error(error);
      toast.error('تعذر تحديث حالة البلاغ');
    } finally {
      setBusyReportId(null);
    }
  };

  return <div className="space-y-5 pb-16 text-[#262626]" dir="rtl"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="flex items-center gap-2 text-2xl font-black"><MessageSquareText className="text-[#C6A56B]" /> تقييمات العملاء</h1><p className="mt-1 text-sm text-[#666666]">مراجعة المشاركات والرد عليها قبل ظهورها للزوار</p></div><div className="grid w-full grid-cols-[44px_repeat(3,minmax(0,1fr))] gap-1.5 sm:flex sm:w-auto sm:gap-2"><button onClick={load} className="grid size-11 place-items-center rounded-lg border bg-white" title="تحديث"><RefreshCw size={18} /></button><Link to="/reviews" className="inline-flex h-11 min-w-0 items-center justify-center gap-1 rounded-lg border bg-white px-1.5 text-[10px] font-bold sm:gap-2 sm:px-4 sm:text-sm"><ExternalLink size={16} className="shrink-0" /><span className="sm:hidden">التقييمات</span><span className="hidden sm:inline">تقييمات العملاء</span></Link><button onClick={() => setShowInvite(true)} className="inline-flex h-11 min-w-0 items-center justify-center gap-1 rounded-lg border bg-white px-1.5 text-[10px] font-bold sm:gap-2 sm:px-4 sm:text-sm"><Link2 size={16} className="shrink-0" /><span className="sm:hidden">رابط موثوق</span><span className="hidden sm:inline">رابط تقييم موثوق</span></button><button onClick={() => setShowManual(true)} className="inline-flex h-11 min-w-0 items-center justify-center gap-1 rounded-lg bg-[#262626] px-1.5 text-[10px] font-black text-white hover:bg-[#404040] sm:gap-2 sm:px-4 sm:text-sm"><Plus size={16} className="shrink-0" /><span className="sm:hidden">إضافة خارجية</span><span className="hidden sm:inline">إضافة مراجعة خارجية</span></button></div></div>
    <div className="grid grid-cols-4 gap-2">{[['pending','بانتظار المراجعة'],['published','منشورة'],['hidden','مخفية'],['rejected','مرفوضة']].map(([key,label]) => <button key={key} onClick={() => setStatus(key)} className={`min-w-0 rounded-lg border p-3 text-right ${status === key ? 'border-[#C6A56B] bg-[#C6A56B]/10' : 'bg-white'}`}><span className="block truncate text-[10px] text-[#666666] sm:text-xs">{label}</span><strong className="mt-1 block text-lg">{counts[key] || 0}</strong></button>)}</div>
    {reports.length > 0 && <section className="overflow-hidden rounded-lg border border-red-200 bg-red-50"><button type="button" onClick={() => setReportsOpen((open) => !open)} className="flex w-full items-center gap-3 p-4 text-right text-sm text-red-700" aria-expanded={reportsOpen}><ShieldAlert size={20} className="shrink-0" /><strong className="flex-1">{reports.length === 1 ? 'بلاغ محتوى مفتوح يحتاج المراجعة' : `${reports.length} بلاغات محتوى مفتوحة تحتاج المراجعة`}</strong><ChevronDown size={18} className={`shrink-0 transition-transform ${reportsOpen ? 'rotate-180' : ''}`} /></button>{reportsOpen && <div className="space-y-2 border-t border-red-200 p-3 sm:p-4">{reports.map((report) => { const linkedReview = reviews.find((item) => item.id === report.review_id); return <article key={report.id} className="rounded-lg border border-red-100 bg-white p-3 sm:p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-black text-[#262626]">{report.reason || 'بلاغ محتوى'}</p><p className="mt-1 text-[11px] text-[#666666]">{new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(report.created_at))}</p></div>{linkedReview && <span className="rounded-md bg-[#FAF9F7] px-2 py-1 text-[10px] font-bold text-[#666666]">المراجعة: {linkedReview.reviewer_name}</span>}</div>{report.details && <p className="mt-3 rounded-md bg-red-50 p-3 text-sm leading-6 text-red-800">{report.details}</p>}{linkedReview && <p className="mt-3 line-clamp-2 text-xs leading-6 text-[#666666]">{plainReviewText(linkedReview.published_content || linkedReview.original_content)}</p>}{report.reporter_contact && <p className="mt-2 text-[11px] text-[#666666]">وسيلة تواصل المبلّغ: <span dir="ltr">{report.reporter_contact}</span></p>}<div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => showReportedReview(report)} className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-xs font-bold"><Eye size={15} /> عرض المراجعة</button><button type="button" onClick={() => closeReport(report, 'resolved')} disabled={busyReportId === report.id} className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-3 text-xs font-black text-white disabled:opacity-50"><Check size={15} /> تمت المعالجة</button><button type="button" onClick={() => closeReport(report, 'dismissed')} disabled={busyReportId === report.id} className="inline-flex h-9 items-center gap-2 rounded-md border border-red-200 px-3 text-xs font-bold text-red-700 disabled:opacity-50"><X size={15} /> رفض البلاغ</button></div></article>; })}</div>}</section>}
    <div className="grid gap-2 rounded-lg border bg-white p-3 sm:grid-cols-[1fr_180px_180px]"><label className="relative"><Search size={17} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666]" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالعميل أو النص أو الطلب" className="h-11 w-full rounded-lg border pr-10 pl-3" /></label><select value={status} onChange={(e) => setStatus(e.target.value)} className="h-11 rounded-lg border bg-white px-3"><option value="all">كل الحالات</option>{Object.entries(STATUS_META).map(([value,meta]) => <option key={value} value={value}>{meta.label}</option>)}</select><select value={source} onChange={(e) => setSource(e.target.value)} className="h-11 rounded-lg border bg-white px-3"><option value="all">كل المصادر</option>{Object.entries(REVIEW_SOURCES).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></div>
    {loading ? <div className="grid min-h-64 place-items-center"><Loader2 className="animate-spin text-[#C6A56B]" /></div> : filtered.length === 0 ? <div className="rounded-lg border bg-white py-16 text-center text-sm font-bold text-[#666666]">لا توجد مراجعات مطابقة.</div> : <div className="space-y-3">{filtered.map((review) => <ReviewRow key={review.id} review={review} onReload={load} />)}</div>}
    {showManual && <ManualReviewModal onClose={() => setShowManual(false)} onCreated={load} />}
    {showInvite && <VerifiedInviteModal onClose={() => setShowInvite(false)} />}
  </div>;
}
