import { supabase } from '../lib/supabase';

const ERROR_MESSAGES = {
  reviewer_name_required: 'يرجى كتابة الاسم.',
  rating_required: 'يرجى اختيار التقييم بالنجوم.',
  content_required: 'يرجى كتابة تعليقك.',
  content_or_screenshot_required: 'أضف نص المراجعة أو صورة المحادثة.',
  publication_consent_required: 'يلزم تأكيد الموافقة على النشر.',
  media_count_exceeded: 'عدد الملفات المرفقة أكبر من الحد المسموح.',
  image_too_large: 'حجم إحدى الصور أكبر من 5 ميجابايت.',
  video_too_large: 'حجم الفيديو أكبر من 50 ميجابايت.',
  unsupported_media_type: 'نوع الملف المرفق غير مدعوم.',
  rate_limit_exceeded: 'تم بلوغ الحد اليومي للمحاولات. حاول لاحقًا.',
  not_authorized: 'انتهت جلسة الإدارة أو لا تملك صلاحية تنفيذ هذا الإجراء.',
  invalid_order: 'رقم الطلب أو نوعه غير صحيح.',
  invalid_customer: 'تعذر العثور على ملف العميل.',
  customer_has_no_completed_order: 'لا يوجد طلب مكتمل لهذا العميل حتى الآن.',
  order_not_completed: 'يمكن إنشاء رابط تقييم موثّق بعد اكتمال الطلب فقط.',
  order_customer_missing: 'الطلب غير مرتبط بملف عميل.',
  verified_review_already_exists: 'سبق تسجيل مراجعة موثّقة لهذا الطلب.',
};

async function extractFunctionError(error) {
  try {
    const payload = await error?.context?.clone?.().json?.();
    return payload?.error || error?.message || 'review_service_unavailable';
  } catch {
    return error?.message || 'review_service_unavailable';
  }
}

export async function invokeReview(body) {
  const { data, error } = await supabase.functions.invoke('review-api', { body });
  if (!error) return data;
  const code = await extractFunctionError(error);
  throw new Error(ERROR_MESSAGES[code] || 'تعذر تنفيذ العملية. حاول مرة أخرى.');
}

export function appendReviewMedia(form, files, type = 'image') {
  files.forEach((file) => {
    form.append('media', file);
    form.append('mediaType', type);
  });
}

export function plainReviewText(html = '') {
  if (typeof document === 'undefined') return String(html).replace(/<[^>]+>/g, ' ');
  const node = document.createElement('div');
  node.innerHTML = html;
  return node.textContent || '';
}

export const REVIEW_SOURCES = {
  website: 'الموقع',
  whatsapp: 'واتساب',
  instagram: 'إنستغرام',
  snapchat: 'سناب شات',
  tiktok: 'تيك توك',
  direct: 'مباشر',
  other: 'مصدر آخر',
};
