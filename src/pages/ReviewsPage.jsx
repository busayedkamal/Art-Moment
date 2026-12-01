import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Camera, CheckCircle2, ChevronDown, House, ImagePlus, Loader2, MessageSquarePlus, Share2, ShoppingBag, SlidersHorizontal, Upload, Video, X } from 'lucide-react';
import toast from 'react-hot-toast';
import PublicHeader from '../components/PublicHeader';
import ReviewCard from '../components/reviews/ReviewCard';
import ReviewEditor from '../components/reviews/ReviewEditor';
import StarRating from '../components/reviews/StarRating';
import { appendReviewMedia, invokeReview, plainReviewText, REVIEW_SOURCES } from '../utils/reviewApi';

const EMPTY_SUMMARY = { average: 0, ratedCount: 0, publishedCount: 0, distribution: {} };
const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

function ReviewForm({ invitationToken, onSubmitted }) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [rating, setRating] = useState(0);
  const [content, setContent] = useState('');
  const [images, setImages] = useState([]);
  const [video, setVideo] = useState(null);
  const [consent, setConsent] = useState(false);
  const [notify, setNotify] = useState(false);
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const imageInput = useRef(null);
  const videoInput = useRef(null);

  const addImages = (event) => {
    const selected = Array.from(event.target.files || []);
    if (images.length + selected.length > MAX_IMAGES) return toast.error('يمكن إرفاق 5 صور كحد أقصى.');
    if (selected.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_IMAGE_BYTES)) return toast.error('الصور المسموحة JPG وPNG وWebP وبحجم 5MB للصورة.');
    setImages((current) => [...current, ...selected]);
    event.target.value = '';
  };

  const addVideo = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type) || file.size > MAX_VIDEO_BYTES) return toast.error('الفيديو المسموح MP4 أو WebM وبحجم 50MB كحد أقصى.');
    const url = URL.createObjectURL(file);
    const element = document.createElement('video');
    element.preload = 'metadata';
    element.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      if (element.duration > 60) return toast.error('مدة الفيديو يجب ألا تتجاوز 60 ثانية.');
      setVideo(file);
    };
    element.src = url;
    event.target.value = '';
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return toast.error('يرجى كتابة الاسم.');
    if (!rating) return toast.error('يرجى اختيار التقييم بالنجوم.');
    if (plainReviewText(content).trim().length < 3) return toast.error('يرجى كتابة تعليقك.');
    if (!consent) return toast.error('يلزم تأكيد الموافقة على النشر.');
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('action', 'submit');
      form.append('name', name.trim());
      form.append('city', city.trim());
      form.append('rating', String(rating));
      form.append('content', content);
      form.append('consent', 'true');
      form.append('notifyOnPublish', String(notify));
      form.append('contact', notify ? contact.trim() : '');
      form.append('invitationToken', invitationToken || '');
      appendReviewMedia(form, images, 'image');
      if (video) appendReviewMedia(form, [video], 'video');
      await invokeReview(form);
      setSubmitted(true);
      onSubmitted?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) return <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-8 text-center"><CheckCircle2 className="mx-auto text-emerald-600" size={38} /><h3 className="mt-4 text-xl font-black text-[#262626]">شكرًا لك</h3><p className="mx-auto mt-2 max-w-lg text-sm leading-7 text-[#666666]">تم استلام تقييمك، وسيظهر بعد مراجعته واعتماده من إدارة لحظة فن.</p></div>;

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-bold text-[#262626]">الاسم <span className="text-red-500">*</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="mt-2 h-11 w-full rounded-lg border px-3 outline-none focus:border-[#C6A56B]" /></label>
        <label className="text-sm font-bold text-[#262626]">المدينة <span className="font-normal text-[#666666]">(اختياري)</span><input value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} className="mt-2 h-11 w-full rounded-lg border px-3 outline-none focus:border-[#C6A56B]" /></label>
      </div>
      <fieldset><legend className="mb-2 text-sm font-bold text-[#262626]">تقييم التجربة <span className="text-red-500">*</span></legend><StarRating value={rating} onChange={setRating} size={30} /></fieldset>
      <div><label className="mb-2 block text-sm font-bold text-[#262626]">تعليقك <span className="text-red-500">*</span></label><ReviewEditor value={content} onChange={setContent} /></div>
      <div>
        <p className="mb-2 text-sm font-bold text-[#262626]">الصور والفيديو <span className="font-normal text-[#666666]">(اختياري)</span></p>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button type="button" onClick={() => imageInput.current?.click()} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border bg-white px-4 text-sm font-bold hover:border-[#C6A56B]"><ImagePlus size={17} /> إضافة صور ({images.length}/{MAX_IMAGES})</button>
          <button type="button" onClick={() => videoInput.current?.click()} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border bg-white px-4 text-sm font-bold hover:border-[#C6A56B]"><Video size={17} /> {video ? 'تغيير الفيديو' : 'إضافة فيديو'}</button>
          <input ref={imageInput} type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={addImages} className="hidden" />
          <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={addVideo} className="hidden" />
        </div>
        {(images.length > 0 || video) && <div className="mt-3 flex flex-wrap gap-2">{images.map((file, index) => <div key={`${file.name}-${index}`} className="relative size-20 overflow-hidden rounded-md border"><img src={URL.createObjectURL(file)} alt="معاينة" className="h-full w-full object-cover" /><button type="button" onClick={() => setImages((items) => items.filter((_, i) => i !== index))} className="absolute left-1 top-1 grid size-6 place-items-center rounded-full bg-white text-red-600"><X size={14} /></button></div>)}{video && <div className="relative flex h-20 min-w-36 items-center gap-2 rounded-md border bg-[#FAF9F7] px-3"><Video size={22} /><span className="max-w-24 truncate text-xs">{video.name}</span><button type="button" onClick={() => setVideo(null)} className="grid size-6 place-items-center rounded-full bg-white text-red-600"><X size={14} /></button></div>}</div>}
      </div>
      <label className="flex items-start gap-3 rounded-lg bg-[#FAF9F7] p-3 text-sm leading-6 text-[#666666]"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-4 accent-[#262626]" /><span>أوافق على نشر التقييم والمرفقات في موقع لحظة فن وقنواتها الرسمية، مع عدم إظهار بيانات الاتصال.</span></label>
      <label className="flex items-center gap-3 text-sm text-[#666666]"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-4 accent-[#262626]" /> أبلغني عند نشر التقييم</label>
      {notify && <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="البريد الإلكتروني أو رقم الجوال" className="h-11 w-full rounded-lg border px-3 outline-none focus:border-[#C6A56B]" />}
      <button disabled={submitting} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#262626] px-6 font-black text-white hover:bg-[#404040] disabled:opacity-60 sm:w-auto">{submitting ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />} إرسال التقييم للمراجعة</button>
    </form>
  );
}

export default function ReviewsPage() {
  const [params] = useSearchParams();
  const invitationToken = params.get('review_token') || '';
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({ rating: '', source: '', verifiedOnly: false, withMedia: false, sort: 'newest' });
  const [lightbox, setLightbox] = useState(null);

  const load = useCallback(async (targetPage = 1, append = false) => {
    append ? setLoadingMore(true) : setLoading(true);
    try {
      const result = await invokeReview({ action: 'list', page: targetPage, limit: 12, ...filters });
      setReviews((current) => append ? [...current, ...(result.reviews || [])] : (result.reviews || []));
      setSummary(result.summary || EMPTY_SUMMARY);
      setTotal(result.count || 0);
      setPage(targetPage);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [filters]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => {
    if (!loading && window.location.hash.startsWith('#review-')) {
      window.requestAnimationFrame(() => document.querySelector(window.location.hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, [loading, reviews]);
  const hasMore = reviews.length < total;
  const share = async () => {
    const data = { title: 'تقييمات عملاء لحظة فن', text: 'شاهد تجارب عملاء لحظة فن', url: window.location.href.split('?')[0] };
    if (navigator.share) return navigator.share(data).catch(() => {});
    await navigator.clipboard.writeText(data.url); toast.success('تم نسخ رابط الصفحة');
  };
  const shareReview = async (review) => {
    const url = `${window.location.origin}/reviews#review-${review.public_id}`;
    const text = `تجربة ${review.reviewer_name} مع لحظة فن تستحق القراءة. اطّلع على التقييم وشارك الصفحة مع من يهمه الأمر.\n\n${url}`;
    const data = { title: 'تقييم عميل لحظة فن', text, url };
    if (navigator.share) return navigator.share(data).catch(() => {});
    await navigator.clipboard.writeText(text);
    toast.success('تم نسخ رسالة التقييم ورابطه');
  };
  const report = async (review) => {
    const reason = window.prompt('ما سبب الإبلاغ عن هذه المراجعة؟');
    if (!reason?.trim()) return;
    try { await invokeReview({ action: 'report', publicId: review.public_id, reason }); toast.success('تم إرسال البلاغ للمراجعة'); } catch (error) { toast.error(error.message); }
  };

  const ratedCount = summary.ratedCount || 0;
  return (
    <div dir="rtl" className="min-h-screen bg-[#FAF9F7] font-[Tajawal] text-[#262626]">
      <PublicHeader />
      <main>
        <section className="border-b border-[#262626]/10 bg-white">
          <div className="art-shell grid gap-8 py-10 lg:grid-cols-[1fr_360px] lg:items-center lg:py-14">
            <div><p className="text-xs font-black text-[#C6A56B]">تجارب موثوقة وآراء حقيقية</p><h1 className="mt-2 text-3xl font-black sm:text-5xl">تقييمات عملاء لحظة فن</h1><p className="mt-3 max-w-2xl text-sm leading-7 text-[#666666]">اقرأ تجارب العملاء مع الطباعة والمنتجات، وشاركنا تجربتك لتساعد الآخرين على الاختيار.</p><div className="mt-6 flex flex-wrap gap-2"><a href="#share-review" className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#262626] px-5 text-sm font-black text-white hover:bg-[#404040]"><MessageSquarePlus size={17} /> اكتب تقييمك</a><button onClick={share} className="inline-flex h-11 items-center gap-2 rounded-lg border bg-white px-5 text-sm font-bold"><Share2 size={17} /> مشاركة الصفحة</button><Link to="/store" className="inline-flex h-11 items-center gap-2 rounded-lg border bg-white px-5 text-sm font-bold"><ShoppingBag size={17} /> تصفح المتجر</Link><Link to="/" className="flex min-h-12 items-center justify-center gap-2 border border-[#262626]/10 bg-white px-6 py-3 text-sm font-black text-[#666666] transition-colors hover:border-[#C6A56B] hover:text-[#404040] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C6A56B]"><House size={18} /> الصفحة الرئيسية</Link></div></div>
            <div className="rounded-lg border bg-[#FAF9F7] p-5"><div className="flex items-end gap-3"><strong className="text-5xl font-black">{Number(summary.average || 0).toFixed(1)}</strong><div className="pb-1"><StarRating value={Math.round(summary.average || 0)} size={17} label={false} /><p className="mt-1 text-xs text-[#666666]">من {ratedCount} تقييم بالنجوم</p></div></div><div className="mt-4 space-y-2">{[5,4,3,2,1].map((star) => <div key={star} className="grid grid-cols-[28px_1fr_32px] items-center gap-2 text-xs"><span>{star} ★</span><span className="h-1.5 overflow-hidden rounded-full bg-[#262626]/10"><span className="block h-full rounded-full bg-[#C6A56B]" style={{ width: `${ratedCount ? ((summary.distribution?.[star] || 0) / ratedCount) * 100 : 0}%` }} /></span><span className="text-[#666666]">{summary.distribution?.[star] || 0}</span></div>)}</div></div>
          </div>
        </section>
        <section className="art-shell py-8 sm:py-12">
          <div className="mb-5 flex items-center gap-2"><SlidersHorizontal size={18} /><h2 className="text-lg font-black">كل المراجعات</h2><span className="text-xs text-[#666666]">({summary.publishedCount || 0})</span></div>
          <div className="mb-6 grid gap-2 rounded-lg border bg-white p-3 sm:grid-cols-3 lg:grid-cols-5">
            <select value={filters.rating} onChange={(e) => setFilters((v) => ({...v, rating: e.target.value}))} className="h-11 rounded-lg border bg-white px-3 text-sm"><option value="">كل التقييمات</option>{[5,4,3,2,1].map((v) => <option key={v} value={v}>{v} نجوم</option>)}</select>
            <select value={filters.source} onChange={(e) => setFilters((v) => ({...v, source: e.target.value}))} className="h-11 rounded-lg border bg-white px-3 text-sm"><option value="">كل المصادر</option>{Object.entries(REVIEW_SOURCES).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select>
            <select value={filters.sort} onChange={(e) => setFilters((v) => ({...v, sort: e.target.value}))} className="h-11 rounded-lg border bg-white px-3 text-sm"><option value="newest">الأحدث</option><option value="oldest">الأقدم</option><option value="highest">الأعلى تقييمًا</option><option value="lowest">الأقل تقييمًا</option></select>
            <label className="flex h-11 items-center gap-2 rounded-lg border px-3 text-sm"><input type="checkbox" checked={filters.verifiedOnly} onChange={(e) => setFilters((v) => ({...v, verifiedOnly: e.target.checked}))} className="accent-[#262626]" /> موثوقة فقط</label>
            <label className="flex h-11 items-center gap-2 rounded-lg border px-3 text-sm"><input type="checkbox" checked={filters.withMedia} onChange={(e) => setFilters((v) => ({...v, withMedia: e.target.checked}))} className="accent-[#262626]" /> تحتوي وسائط</label>
          </div>
          {loading ? <div className="grid min-h-56 place-items-center"><Loader2 className="animate-spin text-[#C6A56B]" size={28} /></div> : reviews.length === 0 ? <div className="rounded-lg border bg-white py-16 text-center"><Camera className="mx-auto text-[#E8B4BC]" /><p className="mt-3 font-bold">لا توجد مراجعات مطابقة.</p></div> : <><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{reviews.map((review) => <ReviewCard key={review.public_id} review={review} onMedia={setLightbox} onShare={shareReview} onReport={report} />)}</div>{hasMore && <div className="mt-7 text-center"><button onClick={() => load(page + 1, true)} disabled={loadingMore} className="inline-flex h-11 items-center gap-2 rounded-lg border bg-white px-6 text-sm font-bold hover:border-[#C6A56B]">{loadingMore ? <Loader2 size={17} className="animate-spin" /> : <ChevronDown size={17} />} تحميل المزيد</button></div>}</>}
        </section>
        <section id="share-review" className="border-y border-[#262626]/10 bg-white scroll-mt-24"><div className="art-shell grid gap-8 py-10 lg:grid-cols-[.7fr_1.3fr] lg:py-14"><div><p className="text-xs font-black text-[#C6A56B]">رأيك يهمنا</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">شارك تجربتك</h2><p className="mt-3 text-sm leading-7 text-[#666666]">تُراجع جميع المشاركات قبل النشر. لن نظهر رقم الجوال أو البريد الإلكتروني ضمن التقييم.</p>{invitationToken && <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-700">تم فتح نموذج التقييم المرتبط بطلبك المكتمل.</div>}</div><ReviewForm invitationToken={invitationToken} /></div></section>
      </main>
      <footer className="border-t bg-[#262626] py-8 text-center text-sm text-white/70"><p>لحظة فن Art Moment</p><div className="mt-3 flex justify-center gap-4"><Link to="/" className="hover:text-white">الصفحة الرئيسية</Link><Link to="/privacy" className="hover:text-white">الخصوصية</Link></div></footer>
      {lightbox && <div className="fixed inset-0 z-[80] grid place-items-center bg-black/85 p-4" onClick={() => setLightbox(null)}><button className="absolute left-5 top-5 grid size-11 place-items-center rounded-full bg-white" aria-label="إغلاق"><X /></button>{lightbox.media_type === 'video' ? <video src={lightbox.url} controls autoPlay className="max-h-[88vh] max-w-[92vw]" onClick={(e) => e.stopPropagation()} /> : <img src={lightbox.url} alt="مرفق التقييم" className="max-h-[88vh] max-w-[92vw] object-contain" onClick={(e) => e.stopPropagation()} />}</div>}
    </div>
  );
}
