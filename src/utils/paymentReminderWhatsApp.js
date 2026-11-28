const TRACKING_URL = 'https://www.art-moment.com/track';

export function normalizePhoneKey(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00966')) return digits.slice(5);
  if (digits.startsWith('966')) return digits.slice(3);
  if (digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function toWhatsAppPhone(value) {
  const localNumber = normalizePhoneKey(value);
  return localNumber ? `966${localNumber}` : '';
}

function formatOrderDate(value) {
  if (!value) return 'غير محدد';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ar-SA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function buildPaymentReminderMessage({
  customerName,
  remainingAmount,
  subscriptionCode,
  orderId,
  orderDate,
}) {
  const amount = Number(remainingAmount || 0).toFixed(2);
  const orderNumber = orderId ? `#${String(orderId).slice(0, 6)}` : 'غير محدد';

  return `أهلاً بك ${customerName || 'عميلنا العزيز'}

حبينا نذكّرك بالمبلغ المتبقي على طلبك في لحظة فن:
المبلغ المتبقي: ${amount} ر.س

فضلاً إرسال الإيصال لتأكيد السداد وشكراً لثقتك.!

معلومات الطلب
رقم الاشتراك: ${subscriptionCode || 'غير متوفر'}
رقم الطلب: ${orderNumber}
تاريخ الطلب: ${formatOrderDate(orderDate)}
كما يمكنك متابعة الطلب من خلال:
${TRACKING_URL}

للتحويل البنكي:
الاسم:
آيات معتوق بن حسين الشقاق
البنك:
البنك الأهلي السعودي
الآيبان:
SA0710000011100355694602
رقم الحساب:
11100355694602

اس تي سي باي STC Pay
0569663697`;
}

export function buildPaymentReminderWhatsAppUrl(order, remainingAmount) {
  const phone = toWhatsAppPhone(order?.phone);
  if (!phone) return '';

  const message = buildPaymentReminderMessage({
    customerName: order?.customer_name,
    remainingAmount,
    subscriptionCode: order?.subscription_code,
    orderId: order?.id,
    orderDate: order?.created_at,
  });

  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`;
}
