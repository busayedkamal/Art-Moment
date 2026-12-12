// src/pages/Customers.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import toast from "react-hot-toast";
import {
  Search, Users, Wallet, ShoppingBag, Sparkles, Crown,
  Phone, Gift, X, Loader2, ChevronDown, MapPin, StickyNote, Save,
  Edit2, Check, Package, Trash2, ArrowUpDown, Mail, ShieldCheck,
  RotateCcw, AlertTriangle, Tag, Megaphone, Send, History, ArrowRight
} from "lucide-react";
import RiyalSign from "../components/RiyalSign";
import ReceiptsPanel from "../components/ReceiptsPanel";
import { RewardPointsSummary } from "../components/RewardPointsSummary";
import { logAdminActivity } from "../utils/adminActivity";
import { getPreferredWallets } from "../utils/walletBalances";
import { getWalletRewardPoints, normalizeRewardRules, pointsToRewardValue } from "../utils/rewardPoints";

const CRM_STATUS_OPTIONS = [
  { value: 'active', label: 'نشط' },
  { value: 'vip', label: 'VIP يدوي' },
  { value: 'needs_followup', label: 'يحتاج متابعة' },
  { value: 'problem', label: 'لديه مشكلة' },
  { value: 'blocked', label: 'موقوف' },
];

const CONTACT_METHOD_LABELS = {
  whatsapp: 'واتساب',
  email: 'البريد',
  phone: 'اتصال',
};

const MESSAGE_TYPE_LABELS = {
  marketing_campaign: 'حملة تسويقية',
  marketing_unsubscribe: 'إلغاء اشتراك',
  customer_account: 'حساب العميل',
  store_return_request: 'استرجاع',
  template_order: 'إشعار طلب',
  template_payment: 'إشعار دفع',
  template_shipping: 'إشعار شحن',
  template_return: 'إشعار استرجاع',
  template_general: 'إشعار عام',
  reward_points_expiry_30: 'تنبيه انتهاء النقاط خلال 30 يوماً',
  reward_points_expiry_7: 'تنبيه انتهاء النقاط خلال 7 أيام',
};

const ACTIVITY_ACTION_LABELS = {
  customer_details_updated: 'تعديل بيانات العميل',
  customer_data_deletion_reviewed: 'مراجعة حذف البيانات',
  customer_wallet_balance_updated: 'تعديل رصيد العميل',
  customer_deleted: 'حذف عميل',
  marketing_campaign_sent: 'إرسال حملة تسويقية',
};

function CustomerActivityPanel({ logs = [], loading = false }) {
  return (
    <div className="bg-white/80 border border-[#C6A56B]/15 rounded-xl p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-black text-[#C6A56B]">
        <History size={13} /> آخر نشاط إداري
      </div>
      {loading ? (
        <div className="flex justify-center py-3">
          <Loader2 size={16} className="animate-spin text-[#C6A56B]" />
        </div>
      ) : logs.length === 0 ? (
        <p className="rounded-lg bg-[#FAF9F7] px-3 py-2 text-center text-[11px] font-bold text-[#666666]">
          لا يوجد نشاط مسجل لهذا العميل.
        </p>
      ) : (
        <div className="space-y-2">
          {logs.slice(0, 3).map((log) => (
            <div key={log.id} className="rounded-lg bg-[#FAF9F7] px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-3">
                <p className="truncate font-black text-[#262626]">
                  {ACTIVITY_ACTION_LABELS[log.action] || log.action}
                </p>
                <span className="shrink-0 text-[#666666]">
                  {log.created_at ? new Date(log.created_at).toLocaleDateString('en-GB') : '—'}
                </span>
              </div>
              <p className="truncate text-[#666666]">{log.actor_email || 'الحساب الإداري'}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

async function getFunctionError(error) {
  try {
    const body = await error?.context?.clone?.().json?.();
    return body?.error || error?.message;
  } catch {
    return error?.message;
  }
}

async function fetchAllRewardTransactions() {
  const pageSize = 1000;
  const transactions = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('id, wallet_id, type, reward_points_delta, reward_points_remaining, reward_point_value, reward_expires_at, reward_source_type, reward_source_id, created_at')
      .neq('reward_points_delta', 0)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    transactions.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  return transactions;
}

const SEGMENT_META = {
  needs_attention: {
    label: 'يحتاج متابعة',
    icon: AlertTriangle,
    className: 'bg-red-50 text-red-600 border-red-100',
  },
  high_value: {
    label: 'عالي القيمة',
    icon: Crown,
    className: 'bg-amber-50 text-amber-700 border-amber-100',
  },
  repeat: {
    label: 'متكرر',
    icon: ShoppingBag,
    className: 'bg-violet-50 text-violet-700 border-violet-100',
  },
  new: {
    label: 'جديد',
    icon: Sparkles,
    className: 'bg-blue-50 text-blue-600 border-blue-100',
  },
  inactive: {
    label: 'غير نشط',
    icon: Users,
    className: 'bg-slate-50 text-slate-500 border-slate-100',
  },
};

function getSegmentMeta(segment) {
  return SEGMENT_META[segment] || SEGMENT_META.inactive;
}

function normalizePhoneValue(raw) {
  if (!raw) return '';
  let value = String(raw).replace(/\D/g, '');
  if (value.startsWith('00966')) value = value.slice(5);
  if (value.startsWith('966')) value = value.slice(3);
  if (value.startsWith('0')) value = value.slice(1);
  return value;
}

function phoneWithZero(raw) {
  const clean = normalizePhoneValue(raw);
  return clean.length === 9 ? `0${clean}` : clean;
}

function getWhatsappPhone(raw) {
  const clean = normalizePhoneValue(raw);
  return clean.length === 9 ? `966${clean}` : clean;
}

function hasRegisteredEmail(raw) {
  const email = String(raw || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createCustomerBucket({ key, name = 'عميل لحظة فن', phone = '' }) {
  return {
    id: key,
    name,
    phone,
    cleanPhone: normalizePhoneValue(phone),
    totalRequired: 0,
    totalPaid: 0,
    debt: 0,
    orderIds: new Set(),
    storeOrderIds: new Set(),
    storeTotal: 0,
    storePaid: 0,
    storeRefunded: 0,
    storeDebt: 0,
    openReturnRequests: 0,
    returnRequestsCount: 0,
    pendingPaymentsCount: 0,
    lastOrderDate: null,
  };
}

function ensureStoreFields(customer) {
  if (!customer.storeOrderIds) customer.storeOrderIds = new Set();
  customer.storeTotal = Number(customer.storeTotal || 0);
  customer.storePaid = Number(customer.storePaid || 0);
  customer.storeRefunded = Number(customer.storeRefunded || 0);
  customer.storeDebt = Number(customer.storeDebt || 0);
  customer.openReturnRequests = Number(customer.openReturnRequests || 0);
  customer.returnRequestsCount = Number(customer.returnRequestsCount || 0);
  customer.pendingPaymentsCount = Number(customer.pendingPaymentsCount || 0);
  return customer;
}

function deriveSegment(customer) {
  if (
    customer.adminStatus === 'problem'
    || customer.adminStatus === 'needs_followup'
    || customer.dataDeletionRequestedAt
    || Number(customer.openReturnRequests || 0) > 0
    || Number(customer.debt || 0) > 0.5
    || Number(customer.storeDebt || 0) > 0.5
    || Number(customer.pendingPaymentsCount || 0) > 0
  ) return 'needs_attention';

  if (customer.isVip || customer.adminStatus === 'vip') return 'high_value';
  if (Number(customer.allOrdersCount || 0) >= 2) return 'repeat';
  if (customer.hasStoreAccount || Number(customer.allOrdersCount || 0) > 0) return 'new';
  return 'inactive';
}

export default function Customers() {
  const navigate = useNavigate();
  const { customerId: routeCustomerId } = useParams();
  const isCustomerProfile = Boolean(routeCustomerId);
  const [customersData, setCustomersData] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("netBalance");
  const [sortDesc, setSortDesc] = useState(true);

  const [expandedCustomerId, setExpandedCustomerId] = useState(null);
  const [customerDetails, setCustomerDetails] = useState({ name: '', phone: '', nickname: '', address: '', notes: '', adminStatus: 'active' });
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [isDeletingCustomer, setIsDeletingCustomer] = useState(false);
  const [reviewingDeletionFor, setReviewingDeletionFor] = useState(null);
  const [customerActivityLogs, setCustomerActivityLogs] = useState([]);
  const [customerActivityLoading, setCustomerActivityLoading] = useState(false);

  const [editingBalanceId, setEditingBalanceId] = useState(null);
  const [editWalletBalance, setEditWalletBalance] = useState('');
  const [isSavingBalance, setIsSavingBalance] = useState(false);
  const [sendingRewardReminderFor, setSendingRewardReminderFor] = useState(null);

  const [isBonusModalOpen, setIsBonusModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [paidAmount, setPaidAmount] = useState(10);
  const [addedAmount, setAddedAmount] = useState(10);
  const [packageNote, setPackageNote] = useState("شحن باقة مسبق");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isMarketingModalOpen, setIsMarketingModalOpen] = useState(false);
  const [campaignForm, setCampaignForm] = useState({ subject: '', title: '', message: '' });
  const [isSendingCampaign, setIsSendingCampaign] = useState(false);
  const [campaignResult, setCampaignResult] = useState(null);
  const [marketingTemplates, setMarketingTemplates] = useState([]);
  const [selectedMarketingTemplateId, setSelectedMarketingTemplateId] = useState('');

  // حالات شحن عميل جديد
  const [isNewCustomerModalOpen, setIsNewCustomerModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerPaid, setNewCustomerPaid] = useState('');
  const [isNewSubmitting, setIsNewSubmitting] = useState(false);

  // حالات تعديل رصيد الباقات
  const [isEditPkgModalOpen, setIsEditPkgModalOpen] = useState(false);
  const [editPkgCustomer, setEditPkgCustomer] = useState(null);
  const [editPkgAmount, setEditPkgAmount] = useState('');
  const [isSavingPkg, setIsSavingPkg] = useState(false);

  const [generatingCodeFor, setGeneratingCodeFor] = useState(null); // customer id

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    setLoading(true);
    try {
      const normalizePhone = normalizePhoneValue;

      // 1) الطلبات
      const { data: ordersData, error: ordersError } = await supabase
        .from('orders')
        .select('id, customer_id, customer_name, phone, total_amount, deposit, wallet_used, created_at')
        .order('created_at', { ascending: false });
      if (ordersError) throw ordersError;

      // 2) المحافظ (رصيد النقاط)
      const { data: walletsData, error: walletsError } = await supabase
        .from('wallets')
        .select('id, phone, points_balance, reward_points_balance, store_credit_balance, address, notes, subscription_code');
      if (walletsError) throw walletsError;

      const { data: rewardSettings } = await supabase
        .from('settings')
        .select('reward_program_enabled, reward_points_per_riyal, reward_point_value, reward_minimum_redemption_points, reward_maximum_redemption_percent, reward_expiry_months, reward_signup_bonus_enabled, reward_signup_bonus_points')
        .eq('id', 1)
        .maybeSingle();
      const rewardRules = normalizeRewardRules(rewardSettings || {});

      // 3) حركات الباقات لكل محفظة (package_charge = الشحن، package_redeem = الاستخدام)
      const { data: packageTxData } = await supabase
        .from('wallet_transactions')
        .select('wallet_id, type, points, amount_value')
        .in('type', ['package_charge', 'package_redeem']);

      await supabase.rpc('expire_reward_points', { p_wallet_id: null });
      const rewardTransactionsData = await fetchAllRewardTransactions();

      const { data: storeCustomersData, error: storeCustomersError } = await supabase
        .from('customers')
        .select('id, name, nickname, email, phone, marketing_opt_in, preferred_contact_method, saved_addresses, created_at, last_login_at, data_deletion_requested_at, data_deletion_reviewed_at, data_deletion_review_note, admin_notes, admin_status, admin_tags');
      if (storeCustomersError) throw storeCustomersError;

      const { data: storeOrdersData, error: storeOrdersError } = await supabase
        .from('store_orders')
        .select('id, short_id, customer_id, customer_name, phone, total_amount, delivery_fee, amount_paid, refunded_amount, payment_status, status, created_at');
      if (storeOrdersError) throw storeOrdersError;

      const { data: storeReturnRequestsData, error: storeReturnRequestsError } = await supabase
        .from('store_return_requests')
        .select('id, customer_id, store_order_id, status, requested_refund_amount, approved_refund_amount, created_at');
      if (storeReturnRequestsError) {
        if (!/store_return_requests|schema cache|relation|does not exist/i.test(storeReturnRequestsError.message || '')) {
          throw storeReturnRequestsError;
        }
      }

      const { data: marketingTemplatesData, error: marketingTemplatesError } = await supabase
        .from('customer_message_templates')
        .select('id, name, subject, body, variables')
        .eq('category', 'marketing')
        .eq('is_active', true)
        .order('name');
      if (marketingTemplatesError) {
        if (!/customer_message_templates|schema cache|relation|does not exist/i.test(marketingTemplatesError.message || '')) {
          throw marketingTemplatesError;
        }
      } else {
        setMarketingTemplates(marketingTemplatesData || []);
      }

      let messageLogsData = [];
      const { data: messageLogs, error: messageLogsError } = await supabase
        .from('customer_message_logs')
        .select('id, customer_id, channel, type, subject, status, sent_at, created_at')
        .order('created_at', { ascending: false })
        .limit(500);
      if (messageLogsError) {
        if (!/customer_message_logs|schema cache|relation|does not exist/i.test(messageLogsError.message || '')) {
          throw messageLogsError;
        }
      } else {
        messageLogsData = messageLogs || [];
      }

      // بناء خريطة رصيد الباقات لكل wallet_id
      // package_charge: points = الرصيد المضاف (مع المكافأة)
      // package_redeem: amount_value = المُخصوم
      const packageBalanceByWalletId = {};
      (packageTxData || []).forEach(tx => {
        if (!packageBalanceByWalletId[tx.wallet_id]) packageBalanceByWalletId[tx.wallet_id] = 0;
        if (tx.type === 'package_charge') {
          packageBalanceByWalletId[tx.wallet_id] += Number(tx.points || 0);
        } else if (tx.type === 'package_redeem') {
          packageBalanceByWalletId[tx.wallet_id] -= Number(tx.amount_value || 0);
        }
      });

      const walletMap = new Map();
      const rewardTransactionsByWallet = new Map();
      (rewardTransactionsData || []).forEach(transaction => {
        const list = rewardTransactionsByWallet.get(transaction.wallet_id) || [];
        list.push(transaction);
        rewardTransactionsByWallet.set(transaction.wallet_id, list);
      });
      getPreferredWallets(walletsData || [], rewardRules).forEach(w => {
        const key = normalizePhone(w.phone); // 9 أرقام
        const keyWithZero = key.length === 9 ? '0' + key : key; // 10 أرقام
        const entry = {
          id: w.id,
          rewardPoints: getWalletRewardPoints(w, rewardRules),
          balance: pointsToRewardValue(getWalletRewardPoints(w, rewardRules), rewardRules),
          storeCredit: Number(w.store_credit_balance || 0),
          packageBalance: Math.max(0, packageBalanceByWalletId[w.id] || 0),
          address: w.address || '',
          notes: w.notes || '',
          subscriptionCode: w.subscription_code || null
        };
        const setWallet = (mapKey) => {
          if (!mapKey) return;
          walletMap.set(mapKey, entry);
        };
        setWallet(key);
        if (keyWithZero !== key) setWallet(keyWithZero);
      });

      const map = {};

      // أولاً: العملاء من الطلبات
      (ordersData || []).forEach(order => {
        const clean = normalizePhone(order.phone);
        const key = clean || `unknown_${order.id}`;

        if (!map[key]) {
          map[key] = {
            id: key,
            name: order.customer_name || 'غير معروف',
            phone: order.phone || '',
            cleanPhone: clean,
            customerId: order.customer_id || null,
            totalRequired: 0,
            totalPaid: 0,
            debt: 0,
            orderIds: new Set(),
            lastOrderDate: order.created_at ? new Date(order.created_at) : null
          };
        }

        map[key].orderIds.add(order.id);
        if (!map[key].customerId && order.customer_id) map[key].customerId = order.customer_id;
        const totalAmount = Number(order.total_amount || 0);
        const paid = Number(order.deposit || 0);
        const walletUsed = Number(order.wallet_used || 0);
        const remaining = totalAmount - paid - walletUsed;
        map[key].totalRequired += totalAmount;
        map[key].totalPaid += paid + walletUsed;
        if (remaining > 0) map[key].debt += remaining;

        if (order.created_at) {
          const dt = new Date(order.created_at);
          if (!map[key].lastOrderDate || dt > map[key].lastOrderDate) map[key].lastOrderDate = dt;
        }
      });

      // ثانياً: العملاء الذين لديهم محافظ فقط (شحن باقة بدون طلبات سابقة)
      // نستخرج اسمهم من حقل notes بصيغة "اسم العميل: XXX"
      getPreferredWallets(walletsData || [], rewardRules).forEach(w => {
        if (!w.phone) return;
        const clean = normalizePhone(w.phone);
        const withZero = clean.length === 9 ? '0' + clean : clean;
        // إذا كان موجوداً مسبقاً في map من الطلبات فلا نضيفه مرة أخرى
        if (map[clean] || map[withZero]) return;

        // استخرج الاسم من notes
        let name = 'عميل باقة';
        if (w.notes && w.notes.includes('اسم العميل:')) {
          name = w.notes.replace('اسم العميل:', '').trim();
        }
        if (!name || name === 'اسم العميل:') name = 'عميل باقة';

        // تحقق أن هذه المحفظة لها رصيد باقات فعلاً (ليست محفظة فارغة)
        const hasPkgBalance = (packageBalanceByWalletId[w.id] || 0) > 0;
        const hasPoints = getWalletRewardPoints(w, rewardRules) > 0;
        if (!hasPkgBalance && !hasPoints) return; // تجاهل المحافظ الفارغة تماماً

        map[clean] = {
          id: clean,
          name,
          phone: withZero,
          cleanPhone: clean,
          totalRequired: 0,
          totalPaid: 0,
          debt: 0,
          orderIds: new Set(),
          lastOrderDate: null,
          isWalletOnly: true // علامة أنه عميل باقة بدون طلبات
        };
      });

      const storeCustomerById = new Map();
      const storeCustomerKeyById = new Map();
      const storeOrderKeyById = new Map();
      const messageLogsByCustomerId = new Map();

      (messageLogsData || []).forEach(log => {
        if (!log.customer_id) return;
        const logs = messageLogsByCustomerId.get(log.customer_id) || [];
        logs.push(log);
        messageLogsByCustomerId.set(log.customer_id, logs.slice(0, 8));
      });

      const getOrCreateStoreCustomer = ({ key, name, phone }) => {
        if (!map[key]) {
          map[key] = createCustomerBucket({
            key,
            name: name || 'عميل المتجر',
            phone: phone || phoneWithZero(key),
          });
        }
        return ensureStoreFields(map[key]);
      };

      (storeCustomersData || []).forEach(customer => {
        storeCustomerById.set(customer.id, customer);
        const clean = normalizePhone(customer.phone);
        const key = clean || `customer_${customer.id}`;
        const entry = getOrCreateStoreCustomer({
          key,
          name: customer.name || 'عميل المتجر',
          phone: customer.phone || '',
        });

        if (!entry.name || entry.name === 'غير معروف' || entry.name === 'عميل باقة') {
          entry.name = customer.name || entry.name;
        }
        entry.phone = entry.phone || phoneWithZero(customer.phone);
        entry.cleanPhone = entry.cleanPhone || clean;
        entry.customerId = customer.id;
        entry.nickname = customer.nickname || '';
        entry.email = customer.email || '';
        entry.hasStoreAccount = true;
        entry.marketingOptIn = Boolean(customer.marketing_opt_in);
        entry.preferredContactMethod = customer.preferred_contact_method || 'whatsapp';
        entry.savedAddresses = Array.isArray(customer.saved_addresses) ? customer.saved_addresses : [];
        entry.customerCreatedAt = customer.created_at || null;
        entry.lastLoginAt = customer.last_login_at || null;
        entry.dataDeletionRequestedAt = customer.data_deletion_requested_at || null;
        entry.dataDeletionReviewedAt = customer.data_deletion_reviewed_at || null;
        entry.dataDeletionReviewNote = customer.data_deletion_review_note || '';
        entry.adminNotes = customer.admin_notes || '';
        entry.adminStatus = customer.admin_status || 'active';
        entry.adminTags = Array.isArray(customer.admin_tags) ? customer.admin_tags : [];
        entry.messageLogs = messageLogsByCustomerId.get(customer.id) || [];
        storeCustomerKeyById.set(customer.id, key);
      });

      (storeOrdersData || []).forEach(order => {
        const storeCustomer = order.customer_id ? storeCustomerById.get(order.customer_id) : null;
        const clean = normalizePhone(storeCustomer?.phone || order.phone);
        const key = (order.customer_id && storeCustomerKeyById.get(order.customer_id)) || clean || `store_order_${order.id}`;
        const entry = getOrCreateStoreCustomer({
          key,
          name: storeCustomer?.name || order.customer_name || 'عميل المتجر',
          phone: storeCustomer?.phone || order.phone || '',
        });

        if (!entry.customerId && order.customer_id) entry.customerId = order.customer_id;
        if (!entry.name || entry.name === 'عميل المتجر') entry.name = storeCustomer?.name || order.customer_name || entry.name;
        if (!entry.phone) entry.phone = phoneWithZero(storeCustomer?.phone || order.phone);
        entry.cleanPhone = entry.cleanPhone || clean;
        entry.storeOrderIds.add(order.id);
        storeOrderKeyById.set(order.id, key);

        const orderTotal = Number(order.total_amount || 0) + Number(order.delivery_fee || 0);
        const amountPaid = Number(order.amount_paid || 0);
        const refunded = Number(order.refunded_amount || 0);
        entry.storeTotal += orderTotal;
        entry.storePaid += amountPaid;
        entry.storeRefunded += refunded;
        entry.storeDebt += Math.max(0, orderTotal - amountPaid);
        if (['pending_payment', 'awaiting_review', 'failed_payment'].includes(order.payment_status)) {
          entry.pendingPaymentsCount += 1;
        }

        if (order.created_at) {
          const dt = new Date(order.created_at);
          if (!entry.lastOrderDate || dt > entry.lastOrderDate) entry.lastOrderDate = dt;
        }
      });

      (storeReturnRequestsData || []).forEach(request => {
        const key = (request.customer_id && storeCustomerKeyById.get(request.customer_id))
          || storeOrderKeyById.get(request.store_order_id);
        if (!key || !map[key]) return;

        const entry = ensureStoreFields(map[key]);
        entry.returnRequestsCount += 1;
        if (!['rejected', 'refunded'].includes(request.status)) {
          entry.openReturnRequests += 1;
        }
      });

      const result = Object.values(map).map(c => {
        ensureStoreFields(c);
        // نبحث بالشكلين (مع وبدون الصفر)
        const cleanKey = c.cleanPhone || '';
        const cleanWithZero = cleanKey.length === 9 ? '0' + cleanKey : cleanKey;
        const walletData = walletMap.get(cleanKey) || walletMap.get(cleanWithZero) || null;

        const walletBalance = walletData ? walletData.balance : 0;
        const rewardPoints = walletData ? walletData.rewardPoints : 0;
        const storeCredit = walletData ? walletData.storeCredit : 0;
        const packageBalance = walletData ? walletData.packageBalance : 0;
        const address = walletData ? walletData.address : '';
        const notes = walletData ? walletData.notes : '';
        const subscriptionCode = walletData ? walletData.subscriptionCode : null;
        const walletId = walletData ? walletData.id : null;
        const rewardTransactions = walletId ? (rewardTransactionsByWallet.get(walletId) || []) : [];
        const activeRewardLots = rewardTransactions
          .filter(transaction => Number(transaction.reward_points_remaining || 0) > 0
            && new Date(transaction.reward_expires_at || 0).getTime() > Date.now())
          .map(transaction => ({
            id: transaction.id,
            points: Number(transaction.reward_points_remaining || 0),
            valueSar: Number((Number(transaction.reward_points_remaining || 0) * Number(transaction.reward_point_value || rewardRules.pointValue || 0.01)).toFixed(2)),
            expiresAt: transaction.reward_expires_at,
            daysRemaining: Math.max(0, Math.ceil((new Date(transaction.reward_expires_at).getTime() - Date.now()) / 86400000)),
            sourceType: transaction.reward_source_type || null,
            sourceId: transaction.reward_source_id || null,
            earnedAt: transaction.created_at,
          }))
          .sort((left, right) => new Date(left.expiresAt).getTime() - new Date(right.expiresAt).getTime());
        const rewardSum = (types, positive = false) => rewardTransactions.reduce((sum, transaction) => {
          if (!types.includes(transaction.type)) return sum;
          const delta = Number(transaction.reward_points_delta || 0);
          return sum + (positive ? Math.max(0, delta) : Math.abs(Math.min(0, delta)));
        }, 0);
        const rewardDetails = {
          enabled: rewardRules.enabled,
          points: rewardPoints,
          pointValue: Number(rewardRules.pointValue || 0.01),
          valueSar: walletBalance,
          pointsPerRiyal: rewardRules.pointsPerRiyal,
          minimumRedemptionPoints: rewardRules.minimumRedemptionPoints,
          maximumRedemptionPercent: rewardRules.maximumRedemptionPercent,
          expiryMonths: rewardRules.expiryMonths,
          earnedPointsTotal: rewardSum(['reward_points_earn', 'reward_signup_bonus', 'reward_friendship_bonus'], true),
          redeemedPointsTotal: rewardSum(['reward_points_redeem', 'redeem']),
          restoredPointsTotal: rewardSum(['reward_points_restore'], true),
          expiredPointsTotal: rewardSum(['reward_points_expire']),
          expiring7DaysPoints: activeRewardLots.filter(lot => lot.daysRemaining <= 7).reduce((sum, lot) => sum + lot.points, 0),
          expiring30DaysPoints: activeRewardLots.filter(lot => lot.daysRemaining <= 30).reduce((sum, lot) => sum + lot.points, 0),
          nextExpiryAt: activeRewardLots[0]?.expiresAt || null,
          nextExpiryInDays: activeRewardLots[0]?.daysRemaining ?? null,
          expiringLots: activeRewardLots,
          activities: rewardTransactions.slice(0, 12).map(transaction => ({
            id: transaction.id,
            type: transaction.type,
            pointsDelta: Number(transaction.reward_points_delta || 0),
            expiresAt: transaction.reward_expires_at,
            sourceType: transaction.reward_source_type,
            sourceId: transaction.reward_source_id,
            createdAt: transaction.created_at,
          })),
        };
        const debt = Number(c.debt || 0);
        const netBalance = walletBalance - debt;
        const printOrdersCount = c.orderIds?.size || 0;
        const storeOrdersCount = c.storeOrderIds?.size || 0;
        const allOrdersCount = printOrdersCount + storeOrdersCount;
        const lifetimeValue = Number(c.totalRequired || 0) + Number(c.storeTotal || 0);
        const isVip = allOrdersCount >= 3 || lifetimeValue >= 500 || c.adminStatus === 'vip';

        const customer = {
          ...c,
          walletBalance,
          rewardPoints,
          storeCredit,
          packageBalance,
          address,
          notes,
          subscriptionCode,
          walletId,
          rewardDetails,
          debt,
          netBalance,
          printOrdersCount,
          storeOrdersCount,
          allOrdersCount,
          lifetimeValue,
          totalOrders: allOrdersCount,
          isVip,
          isStoreCustomer: hasRegisteredEmail(c.email),
          marketingOptIn: Boolean(c.marketingOptIn),
          adminStatus: c.adminStatus || 'active',
          adminNotes: c.adminNotes || notes,
          dataDeletionReviewedAt: c.dataDeletionReviewedAt || null,
          dataDeletionReviewNote: c.dataDeletionReviewNote || '',
          messageLogs: c.messageLogs || [],
          savedAddresses: c.savedAddresses || [],
          preferredContactMethod: c.preferredContactMethod || 'whatsapp',
        };
        return { ...customer, segment: deriveSegment(customer) };
      });

      setCustomersData(result);
    } catch (error) {
      console.error("Error:", error);
      toast.error("حدث خطأ في تحميل العملاء");
    } finally {
      setLoading(false);
    }
  }

  const handleSaveCustomerDetails = async (customer) => {
    if (!customer.cleanPhone && !customer.customerId) {
      toast.error("لا يمكن حفظ البيانات لعميل بدون رقم هاتف أو حساب متجر");
      return;
    }
    setIsSavingDetails(true);
    try {
      const nextName = String(customerDetails.name || '').trim();
      const nextCleanPhone = normalizePhoneValue(customerDetails.phone);
      const nextPhone = phoneWithZero(nextCleanPhone);
      if (!nextName) throw new Error('customer_name_required');
      if (nextCleanPhone.length !== 9) throw new Error('customer_phone_invalid');

      const printOrderIds = Array.from(customer.orderIds || []);
      const storeOrderIds = Array.from(customer.storeOrderIds || []);
      const oldCleanPhone = normalizePhoneValue(customer.phone);
      const oldPhoneVariants = Array.from(new Set([
        customer.phone,
        oldCleanPhone,
        phoneWithZero(oldCleanPhone),
        oldCleanPhone ? `966${oldCleanPhone}` : '',
        oldCleanPhone ? `+966${oldCleanPhone}` : '',
        oldCleanPhone ? `00966${oldCleanPhone}` : '',
      ].filter(Boolean)));

      if (customer.customerId) {
        const { error: customerError } = await supabase
          .from('customers')
          .update({
            name: nextName,
            phone: nextPhone,
            nickname: String(customerDetails.nickname || '').trim() || null,
            admin_notes: customerDetails.notes,
            admin_status: customerDetails.adminStatus || 'active',
          })
          .eq('id', customer.customerId);
        if (customerError) throw customerError;
      }

      if (customer.customerId || printOrderIds.length > 0) {
        let orderUpdate = supabase.from('orders').update({ customer_name: nextName, phone: nextPhone });
        orderUpdate = customer.customerId
          ? orderUpdate.eq('customer_id', customer.customerId)
          : orderUpdate.in('id', printOrderIds);
        const { error } = await orderUpdate;
        if (error) throw error;
      }

      if (customer.customerId || storeOrderIds.length > 0) {
        let storeOrderUpdate = supabase.from('store_orders').update({ customer_name: nextName, phone: nextPhone });
        storeOrderUpdate = customer.customerId
          ? storeOrderUpdate.eq('customer_id', customer.customerId)
          : storeOrderUpdate.in('id', storeOrderIds);
        const { error } = await storeOrderUpdate;
        if (error) throw error;
      }

      let walletLookup = supabase.from('wallets').select('id');
      walletLookup = customer.customerId
        ? walletLookup.eq('customer_id', customer.customerId)
        : walletLookup.in('phone', oldPhoneVariants);
      const { data: existingWallets, error: walletLookupError } = await walletLookup;
      if (walletLookupError) throw walletLookupError;

      if (existingWallets?.length) {
        const { error } = await supabase.from('wallets')
          .update({ phone: nextPhone, address: customerDetails.address, notes: customerDetails.notes })
          .in('id', existingWallets.map(wallet => wallet.id));
        if (error) throw error;
      } else {
        const { error } = await supabase.from('wallets').insert([{
          customer_id: customer.customerId || null,
          phone: nextPhone,
          points_balance: 0,
          address: customerDetails.address,
          notes: customerDetails.notes
        }]);
        if (error) throw error;
      }

      await logAdminActivity({
        action: 'customer_details_updated',
        entityType: 'customer',
        entityId: customer.customerId || customer.cleanPhone,
        entityLabel: customer.name || customer.phone || 'عميل',
        oldValues: {
          name: customer.name || '',
          phone: customer.phone || '',
          nickname: customer.nickname || '',
          address: customer.address || '',
          notes: customer.adminNotes || customer.notes || '',
          admin_status: customer.adminStatus || 'active',
        },
        newValues: {
          name: nextName,
          phone: nextPhone,
          nickname: String(customerDetails.nickname || '').trim(),
          address: customerDetails.address || '',
          notes: customerDetails.notes || '',
          admin_status: customerDetails.adminStatus || 'active',
        },
        metadata: {
          previous_phone: customer.phone || '',
          clean_phone: nextCleanPhone,
          updated_print_orders: printOrderIds.length,
          updated_store_orders: storeOrderIds.length,
          has_store_account: Boolean(customer.customerId),
        },
      });
      fetchCustomerActivityLogs(customer);

      toast.success("تم حفظ بيانات العميل بنجاح ✨");
      fetchData();
    } catch (error) {
      if (error?.message === 'customer_name_required') toast.error('الاسم الرسمي مطلوب');
      else if (error?.message === 'customer_phone_invalid') toast.error('رقم الجوال يجب أن يكون رقمًا سعوديًا صحيحًا');
      else toast.error("حدث خطأ أثناء الحفظ");
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleReviewDataDeletionRequest = async (customer) => {
    if (!customer.customerId) {
      toast.error('لا يوجد حساب متجر مرتبط بهذا العميل.');
      return;
    }

    const reviewNote = window.prompt(
      'ملاحظة مراجعة طلب حذف البيانات',
      'تمت مراجعة طلب حذف البيانات والتواصل مع العميل عند الحاجة.'
    );
    if (reviewNote === null) return;

    const note = reviewNote.trim() || 'تمت مراجعة طلب حذف البيانات.';
    const reviewedAt = new Date().toISOString();
    const existingNotes = String(customer.adminNotes || customer.notes || '').trim();
    const auditLine = `[${new Date().toLocaleDateString('en-GB')}] ${note}`;
    const nextAdminNotes = [existingNotes, auditLine].filter(Boolean).join('\n');

    setReviewingDeletionFor(customer.id);
    const toastId = toast.loading('جاري إغلاق طلب حذف البيانات...');
    try {
      const { error } = await supabase
        .from('customers')
        .update({
          data_deletion_requested_at: null,
          data_deletion_reviewed_at: reviewedAt,
          data_deletion_review_note: note,
          admin_notes: nextAdminNotes,
          admin_status: customer.adminStatus === 'needs_followup' ? 'active' : (customer.adminStatus || 'active'),
        })
        .eq('id', customer.customerId);

      if (error) throw error;

      await logAdminActivity({
        action: 'customer_data_deletion_reviewed',
        entityType: 'customer',
        entityId: customer.customerId,
        entityLabel: customer.name || customer.phone || 'عميل',
        oldValues: {
          data_deletion_requested_at: customer.dataDeletionRequestedAt || null,
          admin_status: customer.adminStatus || 'active',
          admin_notes: existingNotes,
        },
        newValues: {
          data_deletion_requested_at: null,
          data_deletion_reviewed_at: reviewedAt,
          data_deletion_review_note: note,
          admin_status: customer.adminStatus === 'needs_followup' ? 'active' : (customer.adminStatus || 'active'),
        },
      });
      fetchCustomerActivityLogs(customer);

      toast.success('تم توثيق مراجعة طلب حذف البيانات', { id: toastId });
      fetchData();
    } catch (error) {
      console.error(error);
      toast.error('تعذر إغلاق طلب حذف البيانات', { id: toastId });
    } finally {
      setReviewingDeletionFor(null);
    }
  };

  const handleSendMarketingCampaign = async (event) => {
    event.preventDefault();

    const subject = campaignForm.subject.trim();
    const title = campaignForm.title.trim() || subject;
    const message = campaignForm.message.trim();
    const customerIds = marketingRecipients.map((customer) => customer.customerId).filter(Boolean);

    if (!subject || !message) {
      toast.error('أدخل عنوان الرسالة ومحتواها.');
      return;
    }

    if (customerIds.length === 0) {
      toast.error('لا يوجد عملاء موافقون لديهم بريد إلكتروني.');
      return;
    }

    if (!window.confirm(`سيتم إرسال الحملة إلى ${customerIds.length} عميل موافق على التسويق. هل تريد المتابعة؟`)) return;

    setIsSendingCampaign(true);
    setCampaignResult(null);
    const toastId = toast.loading('جاري إرسال حملة Resend...');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const { data, error } = await supabase.functions.invoke('customer-marketing', {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        body: {
          action: 'send_campaign',
          subject,
          title,
          message,
          customerIds,
        },
      });

      if (error) throw new Error(await getFunctionError(error));

      setCampaignResult(data);
      setCampaignForm({ subject: '', title: '', message: '' });
      setSelectedMarketingTemplateId('');
      await logAdminActivity({
        action: 'marketing_campaign_sent',
        entityType: 'customer_message',
        entityLabel: subject,
        newValues: {
          subject,
          title,
          recipients_count: customerIds.length,
          sent: data?.sent || 0,
          failed: data?.failed || 0,
        },
        metadata: {
          campaign_id: data?.campaignId || null,
          selected_template_id: selectedMarketingTemplateId || null,
        },
      });
      toast.success(`تم إرسال ${data?.sent || 0} رسالة`, { id: toastId });
      fetchData();
    } catch (error) {
      console.error(error);
      toast.error(error.message || 'تعذر إرسال الحملة', { id: toastId });
    } finally {
      setIsSendingCampaign(false);
    }
  };

  const applyMarketingTemplate = (templateId) => {
    setSelectedMarketingTemplateId(templateId);
    const template = marketingTemplates.find((item) => String(item.id) === String(templateId));
    if (!template) return;
    setCampaignForm({
      subject: template.subject || template.name || '',
      title: template.subject || template.name || '',
      message: template.body || '',
    });
  };

  const handleDeleteCustomer = async (customer) => {
    if (Number(customer.debt || 0) > 0.5) {
      return toast.error("لا يمكن حذف عميل عليه مديونية قائمة. قم بتسوية المديونية أولاً.");
    }

    const confirmMsg = "⚠️ تحذير خطير جداً:\n\nحذف هذا العميل سيؤدي إلى مسح جميع طلباته، مدفوعاته، وحركات محفظته السابقة نهائياً من قاعدة البيانات. هذا سيؤدي إلى اختفاء هذه المبالغ من (التقارير وصافي الربح).\n\nهذا الزر مخصص للعملاء الوهميين أو أخطاء الإدخال فقط.\n\nهل أنت متأكد تماماً من رغبتك في الحذف؟";
    if (!window.confirm(confirmMsg)) return;

    setIsDeletingCustomer(true);
    const toastId = toast.loading('جاري مسح بيانات العميل نهائياً...');

    try {
      const orderIds = Array.from(customer.orderIds || []);

      if (orderIds.length > 0) {
        await supabase.from('order_payments').delete().in('order_id', orderIds);
        await supabase.from('wallet_transactions').delete().in('order_id', orderIds);
        await supabase.from('orders').delete().in('id', orderIds);
      }

      if (customer.cleanPhone) {
        const { data: walletData } = await supabase.from('wallets').select('id').eq('phone', customer.cleanPhone).maybeSingle();
        if (walletData) {
          await supabase.from('wallet_transactions').delete().eq('wallet_id', walletData.id);
          await supabase.from('wallets').delete().eq('id', walletData.id);
        }
      }

      await logAdminActivity({
        action: 'customer_deleted',
        entityType: 'customer',
        entityId: customer.customerId || customer.cleanPhone,
        entityLabel: customer.name || customer.phone || 'عميل',
        oldValues: {
          phone: customer.phone || '',
          clean_phone: customer.cleanPhone || '',
          debt: Number(customer.debt || 0),
          order_count: customer.orderIds?.size || 0,
          wallet_balance: Number(customer.walletBalance || 0),
        },
      });

      toast.success('تم حذف العميل وجميع سجلاته بنجاح', { id: toastId });
      setExpandedCustomerId(null);
      fetchData();
    } catch (error) {
      console.error(error);
      toast.error('حدث خطأ أثناء حذف العميل', { id: toastId });
    } finally {
      setIsDeletingCustomer(false);
    }
  };

  const handleSaveWalletBalance = async (customer) => {
    if (!customer.cleanPhone) return toast.error("لا يمكن تعديل رصيد عميل بدون رقم هاتف");
    setIsSavingBalance(true);
    try {
      const parsedBalance = Number(editWalletBalance);
      if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
        throw new Error('invalid_reward_points');
      }
      const newBalance = Math.round(parsedBalance);
      const oldBalance = Math.round(Number(customer.rewardPoints || 0));
      const diff = newBalance - oldBalance;

      if (diff === 0) { setEditingBalanceId(null); setIsSavingBalance(false); return; }

      // نبحث بكل أشكال الرقم
      let digits = customer.cleanPhone;
      const withZero = digits.length === 9 ? '0' + digits : digits;
      const allFormats = [withZero, digits, '966' + digits, '+966' + digits];

      const { data: walletsFound } = await supabase
        .from('wallets').select('id, reward_points_balance, points_balance').in('phone', allFormats);

      let walletId;
      if (walletsFound && walletsFound.length > 0) {
        // اختر المحفظة ذات أعلى رصيد (توافقاً مع ما يُعرض للمستخدم)
        const bestWallet = walletsFound.reduce((best, w) =>
          Number(w.reward_points_balance || 0) > Number(best.reward_points_balance || 0) ? w : best,
          walletsFound[0]
        );
        walletId = bestWallet.id;
      } else {
        const { data: newW } = await supabase.from('wallets')
          .insert([{ phone: withZero, points_balance: 0, reward_points_balance: 0, store_credit_balance: 0 }]).select().single();
        walletId = newW.id;
      }

      const { error: adjustmentError } = await supabase.rpc('adjust_reward_points', {
        p_wallet_id: walletId,
        p_points_delta: diff,
        p_reason: 'تعديل يدوي من صفحة العملاء',
      });
      if (adjustmentError) throw adjustmentError;

      await logAdminActivity({
        action: 'customer_wallet_balance_updated',
        entityType: 'customer',
        entityId: customer.customerId || customer.cleanPhone,
        entityLabel: customer.name || customer.phone || 'عميل',
        oldValues: { reward_points: oldBalance },
        newValues: { reward_points: newBalance },
        metadata: {
          wallet_id: walletId,
          diff,
          phone: customer.phone || '',
        },
      });
      fetchCustomerActivityLogs(customer);

      toast.success('تم تعديل رصيد النقاط بنجاح');
      setEditingBalanceId(null);
      fetchData();
    } catch {
      toast.error('حدث خطأ أثناء تعديل الرصيد');
    } finally {
      setIsSavingBalance(false);
    }
  };

  const handleSendRewardExpiryReminder = async (customer) => {
    if (!customer.customerId || !customer.email) {
      toast.error('يلزم وجود حساب متجر وبريد إلكتروني لإرسال التنبيه');
      return;
    }
    setSendingRewardReminderFor(customer.id);
    const toastId = toast.loading('جاري إرسال تنبيه النقاط...');
    try {
      const { data, error } = await supabase.functions.invoke('reward-expiry-notifications', {
        body: { mode: 'manual', customerId: customer.customerId },
      });
      if (error) throw new Error(await getFunctionError(error));
      if (!data?.sent) throw new Error(data?.results?.[0]?.error || 'email_send_failed');
      toast.success('تم إرسال تنبيه النقاط وتسجيله في سجل المراسلات', { id: toastId });
      await fetchData();
    } catch (error) {
      console.error(error);
      const message = String(error?.message || '');
      toast.error(
        message.includes('no_expiring_reward_points')
          ? 'لا توجد حالياً نقاط لها تاريخ انتهاء قادم.'
          : message.includes('customer_email_missing')
            ? 'لا يوجد بريد إلكتروني مسجل للعميل.'
            : 'تعذر إرسال تنبيه النقاط حالياً.',
        { id: toastId },
      );
    } finally {
      setSendingRewardReminderFor(null);
    }
  };

  const fetchCustomerActivityLogs = async (customer) => {
    const ids = Array.from(new Set([customer.customerId, customer.cleanPhone].filter(Boolean).map(String)));
    setCustomerActivityLogs([]);
    if (ids.length === 0) return;

    setCustomerActivityLoading(true);
    try {
      const { data, error } = await supabase
        .from('admin_activity_logs')
        .select('id, action, actor_email, entity_label, created_at')
        .eq('entity_type', 'customer')
        .in('entity_id', ids)
        .order('created_at', { ascending: false })
        .limit(6);
      if (error) {
        if (/admin_activity_logs|schema cache|relation|does not exist/i.test(error.message || '')) return;
        throw error;
      }
      setCustomerActivityLogs(data || []);
    } catch (error) {
      console.error(error);
      toast.error('فشل تحميل سجل نشاط العميل');
    } finally {
      setCustomerActivityLoading(false);
    }
  };

  const handleExpandRow = (customer) => {
    if (!isCustomerProfile) {
      navigate(`/app/customers/${encodeURIComponent(customer.customerId || customer.id)}`);
      return;
    }

    if (expandedCustomerId === customer.id && !isCustomerProfile) {
      setExpandedCustomerId(null);
      setEditingBalanceId(null);
      setCustomerActivityLogs([]);
      setCustomerActivityLoading(false);
    } else {
      setExpandedCustomerId(customer.id);
      setCustomerDetails({
        name: customer.name || '',
        phone: phoneWithZero(customer.phone),
        nickname: customer.nickname || '',
        address: customer.address || '',
        notes: customer.adminNotes || customer.notes || '',
        adminStatus: customer.adminStatus || 'active',
      });
      fetchCustomerActivityLogs(customer);
    }
  };

  useEffect(() => {
    if (!isCustomerProfile) {
      if (expandedCustomerId !== null) setExpandedCustomerId(null);
      if (customerActivityLogs.length > 0) setCustomerActivityLogs([]);
      return;
    }

    if (loading || expandedCustomerId) return;

    const customer = customersData.find((item) => (
      String(item.customerId || '') === String(routeCustomerId)
      || String(item.id || '') === String(routeCustomerId)
    ));

    if (!customer) return;
    setExpandedCustomerId(customer.id);
    setCustomerDetails({
      name: customer.name || '',
      phone: phoneWithZero(customer.phone),
      nickname: customer.nickname || '',
      address: customer.address || '',
      notes: customer.adminNotes || customer.notes || '',
      adminStatus: customer.adminStatus || 'active',
    });
    fetchCustomerActivityLogs(customer);
  }, [customerActivityLogs.length, customersData, expandedCustomerId, isCustomerProfile, loading, routeCustomerId]);

  const handleChargePackage = async (e) => {
    e.preventDefault();
    if (!selectedCustomer || !paidAmount || paidAmount <= 0 || !packageNote) {
      toast.error("يرجى تعبئة جميع الحقول"); return;
    }
    setIsSubmitting(true);
    try {
      const paidNum = Number(paidAmount);
      
      let creditToAdd;
      if (paidNum >= 999) creditToAdd = paidNum + 203;
      else if (paidNum >= 699) creditToAdd = paidNum + 109;
      else if (paidNum >= 299) creditToAdd = paidNum + 34;
      else creditToAdd = paidNum;
      
      const rawPhone = selectedCustomer.cleanPhone || selectedCustomer.phone || '';
      if (!rawPhone) throw new Error("لا يوجد رقم هاتف صالح");

      // نبني كل أشكال الرقم للبحث
      let digits = rawPhone.replace(/\D/g, '');
      if (digits.startsWith('966')) digits = digits.slice(3);
      if (digits.startsWith('0')) digits = digits.slice(1);
      const withZero = digits.length === 9 ? '0' + digits : digits;
      const allFormats = [withZero, digits, '966' + digits, '+966' + digits];

      // جلب المحفظة بكل الأشكال الممكنة
      let wallet;
      const { data: walletsFound } = await supabase
        .from('wallets').select('id, points_balance').in('phone', allFormats);

      if (walletsFound && walletsFound.length > 0) {
        wallet = walletsFound[0];
      } else {
        // ننشئ محفظة جديدة بالرقم بصيغة 05xxxxxxxx
        const { data: newWallet, error: createErr } = await supabase.from('wallets')
          .insert([{ 
            phone: withZero,
            points_balance: 0,
            notes: `اسم العميل: ${selectedCustomer.name}`
          }]).select('id, points_balance').single();
        if (createErr) throw createErr;
        wallet = newWallet;
      }

      // تسجيل الحركة في wallet_transactions فقط
      const { error: txErr } = await supabase.from('wallet_transactions').insert({
        wallet_id: wallet.id,
        type: 'package_charge',
        amount_value: paidNum.toString(),
        points: creditToAdd,
        created_at: new Date().toISOString()
      });
      if (txErr) throw txErr;

      toast.success(`✅ تم شحن الباقة! المدفوع: ${paidNum} ريال | الرصيد المضاف: ${creditToAdd} ريال`);

      setIsBonusModalOpen(false);
      fetchData();
    } catch (error) {
      console.error('Package charge error:', error);
      toast.error(error.message || 'حدث خطأ أثناء تنفيذ العملية');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openBonusModal = (customer, e) => {
    e.stopPropagation();
    setSelectedCustomer(customer);
    setPaidAmount('');
    setPackageNote("شحن باقة مسبق");
    setIsBonusModalOpen(true);
  };

  const openEditPkgModal = (customer, e) => {
    e.stopPropagation();
    setEditPkgCustomer(customer);
    setEditPkgAmount(Number(customer.packageBalance || 0).toFixed(2));
    setIsEditPkgModalOpen(true);
  };

  // شحن باقة لعميل جديد (بدون طلبات سابقة)
  const handleNewCustomerCharge = async (e) => {
    e.preventDefault();
    if (!newCustomerName.trim() || !newCustomerPhone.trim() || !newCustomerPaid || Number(newCustomerPaid) <= 0) {
      toast.error("يرجى تعبئة جميع الحقول"); return;
    }
    setIsNewSubmitting(true);
    try {
      const paidNum = Number(newCustomerPaid);
      let creditToAdd;
      if (paidNum >= 999) creditToAdd = paidNum + 203;
      else if (paidNum >= 699) creditToAdd = paidNum + 109;
      else if (paidNum >= 299) creditToAdd = paidNum + 34;
      else creditToAdd = paidNum;

      const normalizeP = (raw) => {
        let p = String(raw || '').replace(/\D/g, '');
        if (p.startsWith('966')) p = p.slice(3);
        if (p.startsWith('0')) p = p.slice(1);
        return p;
      };
      const digits = normalizeP(newCustomerPhone);
      const withZero = digits.length === 9 ? '0' + digits : digits;
      if (!digits) throw new Error("رقم الهاتف غير صالح");

      const { data: found } = await supabase.from('wallets').select('id')
        .in('phone', [withZero, digits, '966' + digits]);

      let walletId;
      if (found && found.length > 0) {
        walletId = found[0].id;
      } else {
        const { data: created, error: cErr } = await supabase.from('wallets')
          .insert([{ phone: withZero, points_balance: 0, notes: `اسم العميل: ${newCustomerName.trim()}` }])
          .select('id').single();
        if (cErr) throw cErr;
        walletId = created.id;
      }

      const { error: txErr } = await supabase.from('wallet_transactions').insert({
        wallet_id: walletId, type: 'package_charge',
        amount_value: paidNum.toString(), points: creditToAdd,
        created_at: new Date().toISOString()
      });
      if (txErr) throw txErr;

      toast.success(`✅ تم شحن الباقة لـ ${newCustomerName.trim()}! المدفوع: ${paidNum} | الرصيد: ${creditToAdd} ريال`);
      setIsNewCustomerModalOpen(false);
      setNewCustomerName(''); setNewCustomerPhone(''); setNewCustomerPaid('');
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'حدث خطأ');
    } finally {
      setIsNewSubmitting(false);
    }
  };

  // تعديل رصيد الباقات (يُسجَّل كـ package_charge إضافة أو package_redeem خصم)
  const handleEditPkgBalance = async (e) => {
    e.preventDefault();
    const newBalance = Number(editPkgAmount);
    if (isNaN(newBalance) || newBalance < 0) { toast.error("أدخل مبلغاً صحيحاً"); return; }
    setIsSavingPkg(true);
    try {
      const customer = editPkgCustomer;

      // ✅ جلب أشكال الرقم الممكنة
      const digits = customer.cleanPhone || '';
      const withZero = digits.length === 9 ? '0' + digits : digits;
      const { data: wallets } = await supabase.from('wallets').select('id')
        .in('phone', [withZero, digits, '966' + digits]);
      if (!wallets || wallets.length === 0) throw new Error('لا توجد محفظة لهذا العميل');

      const walletIds = wallets.map(w => w.id);

      // ✅ جلب الرصيد الحقيقي من قاعدة البيانات مباشرةً (ليس من الحالة المخزنة)
      // هذا يحمي من حالة التبادل السريع التي تُنشئ حركات مكررة
      const { data: pkgTx } = await supabase
        .from('wallet_transactions')
        .select('type, points, amount_value, wallet_id')
        .in('wallet_id', walletIds)
        .in('type', ['package_charge', 'package_redeem']);

      const balanceByWallet = {};
      wallets.forEach(w => { balanceByWallet[w.id] = 0; });
      (pkgTx || []).forEach(tx => {
        if (tx.type === 'package_charge') balanceByWallet[tx.wallet_id] = (balanceByWallet[tx.wallet_id] || 0) + Number(tx.points || 0);
        if (tx.type === 'package_redeem') balanceByWallet[tx.wallet_id] = (balanceByWallet[tx.wallet_id] || 0) - Number(tx.amount_value || 0);
      });

      // الرصيد الحقيقي الحالي (قبل أي تعديل)
      const currentBalanceFromDB = Object.values(balanceByWallet).reduce((sum, v) => sum + v, 0);
      const diff = newBalance - currentBalanceFromDB;

      // ✅ إذا كان الرصيد الفعلي مطابقاً للمطلوب → لا حاجة لعمل أي شيء
      if (Math.abs(diff) < 0.01) {
        setIsEditPkgModalOpen(false);
        setIsSavingPkg(false);
        return;
      }

      // ✅ اختيار المحفظة الأنسب (الأعلى رصيداً من جانب الباقات)
      const bestWalletId = wallets.reduce((bestId, w) =>
        (balanceByWallet[w.id] || 0) > (balanceByWallet[bestId] || 0) ? w.id : bestId
      , wallets[0].id);

      if (diff > 0) {
        await supabase.from('wallet_transactions').insert({
          wallet_id: bestWalletId, type: 'package_charge',
          amount_value: diff.toFixed(2), points: diff,
          created_at: new Date().toISOString()
        });
        toast.success(`تمت إضافة ${diff.toFixed(2)} ريال لرصيد الباقات ✅`);
      } else {
        const absAmount = Math.abs(diff);
        // ✅ منع الخصم إذا كان الرصيد الفعلي لا يكفي (حماية من السالب)
        if (absAmount > currentBalanceFromDB + 0.01) {
          throw new Error(`لا يمكن الخصم — الرصيد الفعلي ${currentBalanceFromDB.toFixed(2)} ريال فقط`);
        }
        await supabase.from('wallet_transactions').insert({
          wallet_id: bestWalletId, type: 'package_redeem',
          amount_value: absAmount.toFixed(2), points: 0,
          created_at: new Date().toISOString()
        });
        toast.success(`تم خصم ${absAmount.toFixed(2)} ريال من رصيد الباقات`);
      }

      setIsEditPkgModalOpen(false);
      fetchData();
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'حدث خطأ');
    } finally {
      setIsSavingPkg(false);
    }
  };

  // توليد رقم اشتراك للعميل الذي ليس لديه محفظة أو كود
  const handleGenerateCode = async (customer, e) => {
    e.stopPropagation();
    if (!customer.cleanPhone) { toast.error('لا يوجد رقم هاتف'); return; }
    setGeneratingCodeFor(customer.id);
    try {
      const withZero = customer.cleanPhone.length === 9 ? '0' + customer.cleanPhone : customer.cleanPhone;
      const { data: code, error } = await supabase.rpc('get_or_create_friendship_code', {
        p_phone: withZero,
        p_customer_name: customer.name,
      });
      if (error) throw error;
      toast.success(`✅ رقم الاشتراك: ${code} — تم الحفظ`);
      fetchData();
    } catch (err) {
      console.error('Friendship code generation failed:', err);
      toast.error('فشل في توليد كود الصداقة');
    } finally {
      setGeneratingCodeFor(null);
    }
  };

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortDesc(!sortDesc);
    } else {
      setSortBy(column);
      setSortDesc(true);
    }
  };

  const filtered = useMemo(() => {
    let data = customersData;
    if (isCustomerProfile) {
      data = data.filter((customer) => (
        String(customer.customerId || '') === String(routeCustomerId)
        || String(customer.id || '') === String(routeCustomerId)
      ));
    }
    if (filter === "vip") data = data.filter(c => c.isVip);
    if (filter === "store") data = data.filter(c => c.isStoreCustomer);
    if (filter === "marketing") data = data.filter(c => c.marketingOptIn);
    if (filter === "attention") data = data.filter(c => c.segment === 'needs_attention');
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      data = data.filter(c => (
        (c.name || "").toLowerCase().includes(q)
        || (c.nickname || "").toLowerCase().includes(q)
        || (c.phone || "").toLowerCase().includes(q)
        || (c.email || "").toLowerCase().includes(q)
        || (c.cleanPhone || "").toLowerCase().includes(q)
        || (c.subscriptionCode || "").toLowerCase().includes(q)
      ));
    }
    data = [...data].sort((a, b) => {
      let valA = a[sortBy];
      let valB = b[sortBy];
      let comparison = 0;
      if (sortBy === "lastOrderDate") {
        comparison = (valA?.getTime() || 0) - (valB?.getTime() || 0);
      } else if (sortBy === 'name' || sortBy === 'phone' || sortBy === 'subscriptionCode') {
        comparison = String(valA || "").localeCompare(String(valB || ""), 'ar');
      } else {
        comparison = Number(valA || 0) - Number(valB || 0);
      }
      return sortDesc ? -comparison : comparison;
    });
    return data;
  }, [customersData, filter, isCustomerProfile, routeCustomerId, search, sortBy, sortDesc]);

  const stats = useMemo(() => {
    const totalCustomers = customersData.length;
    const vipCustomers = customersData.filter(c => c.isVip).length;
    const totalPackageBalance = customersData.reduce((sum, c) => sum + (Number(c.packageBalance || 0)), 0);
    const storeCustomers = customersData.filter(c => c.isStoreCustomer).length;
    const marketingCustomers = customersData.filter(c => c.marketingOptIn).length;
    const attentionCustomers = customersData.filter(c => c.segment === 'needs_attention').length;
    const storeRevenue = customersData.reduce((sum, c) => sum + Number(c.storePaid || 0), 0);
    return { totalCustomers, vipCustomers, totalPackageBalance, storeCustomers, marketingCustomers, attentionCustomers, storeRevenue };
  }, [customersData]);

  const marketingRecipients = useMemo(() => (
    customersData.filter((customer) => (
      customer.customerId
      && customer.marketingOptIn
      && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(customer.email || '').trim())
    ))
  ), [customersData]);

  return (
    <div className="w-full space-y-3 pb-20 text-[#262626] sm:space-y-6">

      {/* Header */}
      <div className="flex justify-between items-start pt-1 gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-[#262626] tracking-tight flex items-center gap-2">
            {isCustomerProfile ? (
              <button type="button" onClick={() => navigate('/app/customers')} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E8B4BC]/20 bg-white text-[#262626] hover:border-[#E8B4BC]" aria-label="العودة إلى العملاء">
                <ArrowRight size={19} />
              </button>
            ) : <Users size={20} className="text-[#E8B4BC] shrink-0" />}
            {isCustomerProfile ? (filtered[0]?.name || 'ملف العميل') : 'سجل ولاء العملاء'}
          </h1>
          <p className="text-xs sm:text-sm text-[#666666] mt-0.5">{isCustomerProfile ? 'بيانات العميل ونشاطه وأرصدته وإيصالاته في صفحة واحدة' : 'إدارة متقدمة لبيانات ومحافظ العملاء'}</p>
        </div>
        {!isCustomerProfile && <div className="flex gap-2 shrink-0">
          <button
            onClick={() => setIsMarketingModalOpen(true)}
            className="inline-flex items-center gap-1.5 bg-emerald-600 text-white px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow hover:shadow-emerald-500/25 transition-all whitespace-nowrap"
          >
            <Megaphone size={15} />
            حملة Resend
          </button>
          <button
            onClick={() => setIsNewCustomerModalOpen(true)}
            className="inline-flex items-center gap-1.5 bg-gradient-to-r from-amber-500 to-amber-400 text-white px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow hover:shadow-amber-500/30 transition-all whitespace-nowrap"
          >
            <Package size={15} />
            <span className="hidden xs:inline sm:inline">شحن باقة /</span> عميل جديد
          </button>
        </div>}
      </div>

      {/* Stats */}
      <div className={`${isCustomerProfile ? 'hidden' : 'grid'} grid-cols-4 gap-2 sm:gap-4 xl:grid-cols-7`}>
        <div className="min-h-24 rounded-lg border border-[#E8B4BC]/20 bg-white p-2.5 shadow-sm sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-[#666666] sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <Users size={12} className="mt-0.5 shrink-0 sm:mt-0" /> إجمالي العملاء
          </div>
          <div className="text-xl font-black text-[#262626] sm:text-3xl">{stats.totalCustomers}</div>
        </div>
        <div className="min-h-24 rounded-lg border border-[#E8B4BC]/20 bg-white p-2.5 shadow-sm sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-amber-600/80 sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <Crown size={12} className="mt-0.5 shrink-0 sm:mt-0" /> كبار العملاء VIP
          </div>
          <div className="text-xl font-black text-amber-600 sm:text-3xl">{stats.vipCustomers}</div>
        </div>
        <div className="min-h-24 rounded-lg border border-[#E8B4BC]/20 bg-white p-2.5 shadow-sm sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-violet-500/80 sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <Wallet size={12} className="mt-0.5 shrink-0 sm:mt-0" /> رصيد النقاط
          </div>
          <div className="text-lg font-black text-[#262626] sm:text-3xl">
            {customersData.reduce((sum, c) => sum + Number(c.rewardPoints || 0), 0).toLocaleString()}
            <span className="mr-1 hidden text-sm font-normal text-[#666666] sm:inline">نقطة</span>
          </div>
        </div>
        <div className="min-h-24 rounded-lg border border-[#E8B4BC]/20 bg-white p-2.5 shadow-sm sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-blue-500/80 sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <ShieldCheck size={12} className="mt-0.5 shrink-0 sm:mt-0" /> حسابات المتجر
          </div>
          <div className="text-xl font-black text-blue-600 sm:text-3xl">{stats.storeCustomers}</div>
          <div className="mt-1 hidden text-[10px] text-[#666666] sm:block">{stats.storeRevenue.toFixed(0)} <RiyalSign size="0.8em" /> مدفوعات</div>
        </div>
        <div className="min-h-24 rounded-lg border border-[#E8B4BC]/20 bg-white p-2.5 shadow-sm sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-emerald-500/80 sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <Mail size={12} className="mt-0.5 shrink-0 sm:mt-0" /> موافقات التسويق
          </div>
          <div className="text-xl font-black text-emerald-600 sm:text-3xl">{stats.marketingCustomers}</div>
          <div className="mt-1 hidden text-[10px] text-[#666666] sm:block">جاهزون لحملات Resend</div>
        </div>
        <div className="min-h-24 rounded-lg bg-gradient-to-br from-amber-500 to-amber-400 p-2.5 shadow-lg shadow-amber-500/20 sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-white/80 sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <Package size={12} className="mt-0.5 shrink-0 sm:mt-0" /> رصيد الباقات الكلي
          </div>
          <div className="text-lg font-black text-white sm:text-3xl">
            {stats.totalPackageBalance.toFixed(1)}
            <span className="mr-1 text-xs font-normal text-white/70 sm:text-sm"><RiyalSign light /></span>
          </div>
          <div className="mt-1 hidden text-[10px] text-white/70 sm:block">ربح مشحون مسبقاً</div>
        </div>
        <div className="min-h-24 rounded-lg bg-gradient-to-br from-red-500 to-rose-400 p-2.5 shadow-lg shadow-red-500/15 sm:min-h-0 sm:p-5">
          <div className="flex min-h-8 items-start gap-1 text-[9px] font-bold leading-4 text-white/80 sm:mb-2 sm:min-h-0 sm:items-center sm:gap-2 sm:text-xs">
            <AlertTriangle size={12} className="mt-0.5 shrink-0 sm:mt-0" /> يحتاج متابعة
          </div>
          <div className="text-xl font-black text-white sm:text-3xl">{stats.attentionCustomers}</div>
          <div className="mt-1 hidden text-[10px] text-white/70 sm:block">مدفوعات، مديونية، أو استرجاع</div>
        </div>
      </div>

      {/* Controls */}
      <div className={`${isCustomerProfile ? 'hidden' : 'flex'} bg-white border border-[#E8B4BC]/20 rounded-2xl p-4 shadow-sm flex-col md:flex-row gap-3 justify-between items-center`}>
        <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
          <div className="relative w-full md:w-80">
            {search ? (
              <X size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] cursor-pointer hover:text-red-500 transition-colors" onClick={() => setSearch("")} />
            ) : (
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666]" />
            )}
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم الرسمي أو التعريفي أو الجوال أو البريد..."
              className="w-full border border-[#E8B4BC]/20 rounded-xl px-4 py-2.5 pr-9 outline-none focus:border-[#E8B4BC] focus:ring-2 focus:ring-[#E8B4BC]/20 text-sm bg-[#FAF9F7]/40"
            />
          </div>
          <button onClick={() => setFilter("all")} className={`px-3 py-2.5 rounded-xl text-sm font-bold border transition-all ${filter === "all" ? "bg-[#262626] text-white border-[#262626]" : "bg-white text-[#666666] border-[#E8B4BC]/20 hover:border-[#262626]/30"}`}>
            الكل
          </button>
          <button onClick={() => setFilter("vip")} className={`px-3 py-2.5 rounded-xl text-sm font-bold border flex items-center gap-1.5 transition-all ${filter === "vip" ? "bg-amber-500 text-white border-amber-500 shadow-sm" : "bg-white text-[#666666] border-[#E8B4BC]/20 hover:border-amber-300"}`}>
            <Crown size={13} /> VIP
          </button>
          <button onClick={() => setFilter("store")} className={`px-3 py-2.5 rounded-xl text-sm font-bold border flex items-center gap-1.5 transition-all ${filter === "store" ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-[#666666] border-[#E8B4BC]/20 hover:border-blue-300"}`}>
            <ShieldCheck size={13} /> المتجر
          </button>
          <button onClick={() => setFilter("marketing")} className={`px-3 py-2.5 rounded-xl text-sm font-bold border flex items-center gap-1.5 transition-all ${filter === "marketing" ? "bg-emerald-600 text-white border-emerald-600 shadow-sm" : "bg-white text-[#666666] border-[#E8B4BC]/20 hover:border-emerald-300"}`}>
            <Mail size={13} /> التسويق
          </button>
          <button onClick={() => setFilter("attention")} className={`px-3 py-2.5 rounded-xl text-sm font-bold border flex items-center gap-1.5 transition-all ${filter === "attention" ? "bg-red-500 text-white border-red-500 shadow-sm" : "bg-white text-[#666666] border-[#E8B4BC]/20 hover:border-red-300"}`}>
            <AlertTriangle size={13} /> متابعة
          </button>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <span className="text-xs text-[#666666] font-bold shrink-0">ترتيب حسب:</span>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="border border-[#E8B4BC]/20 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-[#E8B4BC] bg-[#FAF9F7]/40 flex-1 md:flex-none">
            <option value="netBalance">الرصيد الصافي</option>
            <option value="lifetimeValue">قيمة العميل</option>
            <option value="storePaid">مدفوعات المتجر</option>
            <option value="storeOrdersCount">طلبات المتجر</option>
            <option value="packageBalance">رصيد الباقات</option>
            <option value="totalRequired">أعلى المبيعات</option>
            <option value="totalOrders">أكثر الطلبات</option>
            <option value="lastOrderDate">تاريخ آخر زيارة</option>
          </select>
        </div>
      </div>

      {/* ══ بطاقات الجوال (أقل من md) ══ */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="text-center py-12 text-[#666666]">جاري التحميل...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-[#666666]">لا يوجد عملاء</div>
        ) : filtered.map((customer) => {
          const isExpanded = expandedCustomerId === customer.id;
          const segment = getSegmentMeta(customer.segment);
          const SegmentIcon = segment.icon;
          return (
            <div key={customer.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${isCustomerProfile ? 'border-[#E8B4BC]/30' : 'border-[#E8B4BC]/20'}`}>
              {/* صف رئيسي */}
              <div
                onClick={() => handleExpandRow(customer)}
                className="flex items-center gap-3 p-4 cursor-pointer active:bg-[#FAF9F7]"
              >
                {/* الأفاتار */}
                <div className={`w-11 h-11 rounded-full flex items-center justify-center font-black text-lg shrink-0 ${isExpanded ? 'bg-[#E8B4BC] text-white' : 'bg-[#E8B4BC]/10 text-[#E8B4BC]'}`}>
                  {(customer.name || "؟").slice(0, 1)}
                </div>

                {/* الاسم + الجوال */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-[#262626] text-sm leading-tight">{customer.name}</span>
                    {customer.nickname && <span className="text-[11px] font-bold text-[#C6A56B]">({customer.nickname})</span>}
                    {customer.isVip && <Crown size={12} className="text-amber-500 shrink-0"/>}
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black ${segment.className}`}>
                      <SegmentIcon size={10} /> {segment.label}
                    </span>
                  </div>
                  <div className="text-xs text-[#666666] font-mono mt-0.5" dir="ltr">{customer.email || customer.phone || "—"}</div>
                  {/* الأرصدة */}
                  <div className="flex gap-2 mt-1.5 flex-wrap">
                    {customer.isStoreCustomer && (
                      <span className="text-[10px] font-bold bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded-lg">
                        <ShieldCheck size={9} className="inline ml-0.5"/> متجر
                      </span>
                    )}
                    {customer.marketingOptIn && (
                      <span className="text-[10px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-100 px-2 py-0.5 rounded-lg">
                        <Mail size={9} className="inline ml-0.5"/> عروض
                      </span>
                    )}
                    {customer.dataDeletionRequestedAt && (
                      <span className="text-[10px] font-bold bg-red-50 text-red-600 border border-red-100 px-2 py-0.5 rounded-lg">
                        <AlertTriangle size={9} className="inline ml-0.5"/> حذف بيانات
                      </span>
                    )}
                    {customer.subscriptionCode && (
                      <button
                        onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(customer.subscriptionCode); toast.success(`كود: ${customer.subscriptionCode}`); }}
                        className="text-[10px] font-black bg-[#262626] text-white px-2 py-0.5 rounded-lg tracking-widest font-mono"
                      >{customer.subscriptionCode}</button>
                    )}
                    {customer.packageBalance > 0.5 && (
                      <span className="text-[10px] font-bold bg-amber-50 text-amber-600 border border-amber-200 px-2 py-0.5 rounded-lg">
                        <Package size={9} className="inline ml-0.5"/> {customer.packageBalance.toFixed(1)} <RiyalSign size="0.8em" />
                      </span>
                    )}
                    {customer.rewardPoints > 0 && (
                      <span className="text-[10px] font-bold bg-violet-50 text-violet-600 border border-violet-100 px-2 py-0.5 rounded-lg">
                        {Number(customer.rewardPoints).toLocaleString()} نقطة
                      </span>
                    )}
                  </div>
                </div>

                {/* أزرار الإجراء السريعة */}
                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {customer.phone && (
                    <a href={`https://api.whatsapp.com/send?phone=${getWhatsappPhone(customer.phone || customer.cleanPhone)}`}
                      target="_blank" rel="noreferrer"
                      className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                      <Phone size={15}/>
                    </a>
                  )}
                  {customer.cleanPhone && (
                    <button onClick={(e) => openBonusModal(customer, e)}
                      className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-100">
                      <Gift size={15}/>
                    </button>
                  )}
                  {!isCustomerProfile && (
                    <button onClick={() => handleExpandRow(customer)} className="p-2 rounded-xl text-[#666666] transition-all" aria-label="عرض ملف العميل">
                      <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              </div>

              {/* التفاصيل الموسّعة — جوال */}
              {isCustomerProfile && isExpanded && (
                <div className="border-t border-[#E8B4BC]/15 bg-[#FAF9F7]/50 p-4 space-y-4 animate-in slide-in-from-top-1 fade-in duration-200">
                  {/* رقم الاشتراك إذا لم يكن موجوداً */}
                  {!customer.subscriptionCode && (
                    <button onClick={(e) => handleGenerateCode(customer, e)}
                      disabled={generatingCodeFor === customer.id}
                      className="w-full flex items-center justify-center gap-2 text-xs font-bold text-[#E8B4BC] border border-dashed border-[#E8B4BC]/40 rounded-xl py-2 hover:bg-[#E8B4BC]/5">
                      {generatingCodeFor === customer.id ? <Loader2 size={13} className="animate-spin"/> : <Sparkles size={13}/>}
                      توليد رقم اشتراك
                    </button>
                  )}
                  {/* ملخص النشاط */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-white rounded-xl p-3 text-center border border-[#E8B4BC]/15">
                      <span className="text-[9px] text-[#666666] block mb-1">قيمة العميل</span>
                      <span className="font-black text-[#262626] text-sm">{Number(customer.lifetimeValue || 0).toFixed(0)}</span>
                      <span className="text-[9px] text-[#666666] block"><RiyalSign size="0.8em" /></span>
                    </div>
                    <div className="bg-white rounded-xl p-3 text-center border border-[#E8B4BC]/15">
                      <span className="text-[9px] text-[#666666] block mb-1">طلبات المتجر</span>
                      <span className="font-black text-blue-600 text-sm">{customer.storeOrdersCount}</span>
                    </div>
                    <div className="bg-white rounded-xl p-3 text-center border border-red-100">
                      <span className="text-[9px] text-red-400 block mb-1">استرجاعات</span>
                      <span className={`font-black text-sm ${customer.openReturnRequests > 0 ? 'text-red-500' : 'text-[#666666]/70'}`}>{customer.openReturnRequests || '—'}</span>
                    </div>
                    <div className="bg-white rounded-xl p-3 text-center border border-[#E8B4BC]/15">
                      <span className="text-[9px] text-[#666666] block mb-1">طلبات الطباعة</span>
                      <span className="font-black text-[#262626] text-sm">{customer.printOrdersCount}</span>
                    </div>
                    <div className="bg-white rounded-xl p-3 text-center border border-emerald-100">
                      <span className="text-[9px] text-emerald-500 block mb-1">مدفوعات المتجر</span>
                      <span className="font-black text-emerald-600 text-sm">{Number(customer.storePaid || 0).toFixed(0)}</span>
                    </div>
                    <div className="bg-white rounded-xl p-3 text-center border border-red-100">
                      <span className="text-[9px] text-red-400 block mb-1">مديونية</span>
                      <span className={`font-black text-sm ${customer.debt + customer.storeDebt > 0.5 ? 'text-red-500' : 'text-[#666666]/70'}`}>
                        {customer.debt + customer.storeDebt > 0.5 ? (customer.debt + customer.storeDebt).toFixed(1) : '—'}
                      </span>
                    </div>
                  </div>
                  <RewardPointsSummary
                    rewards={customer.rewardDetails}
                    compact
                    embedded
                    actions={(
                      <button
                        type="button"
                        onClick={() => handleSendRewardExpiryReminder(customer)}
                        disabled={sendingRewardReminderFor === customer.id || !customer.email || !customer.rewardDetails?.nextExpiryAt}
                        className="flex items-center justify-center gap-2 rounded-xl bg-[#262626] px-3 py-2 text-xs font-black text-white disabled:opacity-40"
                      >
                        {sendingRewardReminderFor === customer.id ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        إرسال تنبيه الانتهاء
                      </button>
                    )}
                  />
                  {/* تعديل الباقة */}
                  {customer.packageBalance > 0 && (
                    <button onClick={(e) => openEditPkgModal(customer, e)}
                      className="w-full flex items-center justify-center gap-2 bg-orange-50 text-orange-600 border border-orange-100 rounded-xl py-2.5 text-xs font-bold">
                      <Package size={13}/> تعديل رصيد الباقة ({customer.packageBalance.toFixed(1)} <RiyalSign size="0.8em" />)
                    </button>
                  )}
                  {customer.dataDeletionRequestedAt && (
                    <div className="bg-red-50 border border-red-100 text-red-600 rounded-xl p-3 text-xs font-black space-y-3">
                      <div className="flex items-center gap-2">
                        <AlertTriangle size={14} /> العميل طلب حذف بياناته.
                      </div>
                      <button
                        onClick={() => handleReviewDataDeletionRequest(customer)}
                        disabled={reviewingDeletionFor === customer.id}
                        className="w-full rounded-lg bg-white border border-red-100 px-3 py-2 text-red-600 hover:bg-red-100 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        {reviewingDeletionFor === customer.id ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                        تمت مراجعة طلب الحذف
                      </button>
                    </div>
                  )}
                  {customer.messageLogs?.length > 0 && (
                    <div className="bg-white rounded-xl border border-blue-100 p-3">
                      <div className="mb-2 flex items-center gap-2 text-xs font-black text-blue-700">
                        <Mail size={13} /> سجل المراسلات
                      </div>
                      <div className="space-y-2">
                        {customer.messageLogs.slice(0, 2).map((log) => (
                          <div key={log.id} className="rounded-lg bg-[#FAF9F7] px-3 py-2 text-[11px]">
                            <div className="font-black text-[#262626] truncate">{log.subject || MESSAGE_TYPE_LABELS[log.type] || log.type}</div>
                            <div className="text-[#666666]">
                              {MESSAGE_TYPE_LABELS[log.type] || log.type} · {log.sent_at || log.created_at ? new Date(log.sent_at || log.created_at).toLocaleDateString('en-GB') : '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mt-4">
                    <ReceiptsPanel customerId={customer.customerId} customerName={customer.name} customerPhone={customer.phone} compact />
                  </div>
                  <div className="mt-4">
                    <CustomerActivityPanel logs={customerActivityLogs} loading={customerActivityLoading} />
                  </div>
                  {/* العنوان والملاحظات */}
                  <div className="space-y-3">
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-bold text-[#666666] mb-1"><Users size={10}/> الاسم الرسمي</label>
                      <input type="text" maxLength={120} value={customerDetails.name}
                        onChange={(e) => setCustomerDetails({ ...customerDetails, name: e.target.value })}
                        className="w-full bg-white border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm font-bold outline-none focus:border-[#C6A56B]"/>
                      <p className="mt-1 text-[9px] text-[#666666]">يُستخدم في الطلبات والإيصالات والتواصل.</p>
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-bold text-[#666666] mb-1"><Phone size={10}/> رقم الجوال</label>
                      <input type="tel" inputMode="numeric" dir="ltr" value={customerDetails.phone}
                        onChange={(e) => setCustomerDetails({ ...customerDetails, phone: e.target.value })}
                        className="w-full bg-white border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm text-right outline-none focus:border-[#C6A56B]"/>
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-bold text-[#666666] mb-1"><Tag size={10}/> الاسم التعريفي الداخلي</label>
                      <input type="text" maxLength={80} placeholder="مثال: أم محمد (اختياري)" value={customerDetails.nickname}
                        disabled={!customer.customerId}
                        onChange={(e) => setCustomerDetails({ ...customerDetails, nickname: e.target.value })}
                        className="w-full bg-white border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#C6A56B] disabled:opacity-50"/>
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-bold text-[#666666] mb-1"><MapPin size={10}/> العنوان</label>
                      <input type="text" placeholder="العنوان / موقع التوصيل" value={customerDetails.address}
                        onChange={(e) => setCustomerDetails({ ...customerDetails, address: e.target.value })}
                        className="w-full bg-white border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#E8B4BC]"/>
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-bold text-[#666666] mb-1"><Tag size={10}/> الحالة الإدارية</label>
                      <select
                        value={customerDetails.adminStatus}
                        onChange={(e) => setCustomerDetails({ ...customerDetails, adminStatus: e.target.value })}
                        className="w-full bg-white border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#E8B4BC]"
                      >
                        {CRM_STATUS_OPTIONS.map(option => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-bold text-[#666666] mb-1"><StickyNote size={10}/> ملاحظات</label>
                      <textarea placeholder="ملاحظات خاصة بالعميل..." value={customerDetails.notes}
                        onChange={(e) => setCustomerDetails({ ...customerDetails, notes: e.target.value })}
                        className="w-full h-16 resize-none bg-white border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#E8B4BC]"/>
                    </div>
                    <button onClick={() => handleSaveCustomerDetails(customer)} disabled={isSavingDetails}
                      className="w-full bg-[#262626] text-white text-sm font-bold py-2.5 rounded-xl flex items-center justify-center gap-2">
                      {isSavingDetails ? <Loader2 size={14} className="animate-spin"/> : <Save size={14}/>} حفظ
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ══ جدول الديسكتوب (md فأعلى) ══ */}
      <div className={`hidden md:block bg-white border rounded-2xl shadow-sm overflow-hidden ${isCustomerProfile ? 'border-[#E8B4BC]/30' : 'border-[#E8B4BC]/20'}`}>
        <div className="overflow-x-auto">
        <table className="min-w-full text-right">
          <thead className={`${isCustomerProfile ? 'hidden' : ''} bg-[#FAF9F7] border-b border-[#E8B4BC]/20`}>
            <tr className="text-sm font-bold text-[#666666] select-none">
              <th className="px-6 py-4 cursor-pointer hover:bg-[#E8B4BC]/10 transition-colors" onClick={() => handleSort('name')}>
                <div className="flex items-center gap-2">بيانات العميل <ArrowUpDown size={12} className={sortBy === 'name' ? 'text-[#E8B4BC]' : 'opacity-30'} /></div>
              </th>
              <th className="px-6 py-4 cursor-pointer hover:bg-[#E8B4BC]/10 transition-colors" onClick={() => handleSort('phone')}>
                <div className="flex items-center justify-end gap-2">رقم الجوال <ArrowUpDown size={12} className={sortBy === 'phone' ? 'text-[#E8B4BC]' : 'opacity-30'} /></div>
              </th>
              <th className="px-6 py-4 text-center cursor-pointer hover:bg-[#E8B4BC]/10 transition-colors" onClick={() => handleSort('subscriptionCode')}>
                <div className="flex items-center justify-center gap-2">رقم الاشتراك <ArrowUpDown size={12} className={sortBy === 'subscriptionCode' ? 'text-[#E8B4BC]' : 'opacity-30'} /></div>
              </th>
              <th className="px-6 py-4 text-center cursor-pointer hover:bg-[#E8B4BC]/10 transition-colors" onClick={() => handleSort('packageBalance')}>
                <div className="flex items-center justify-center gap-2">رصيد الباقات <ArrowUpDown size={12} className={sortBy === 'packageBalance' ? 'text-[#E8B4BC]' : 'opacity-30'} /></div>
              </th>
              <th className="px-6 py-4 text-center cursor-pointer hover:bg-[#E8B4BC]/10 transition-colors" onClick={() => handleSort('rewardPoints')}>
                <div className="flex items-center justify-center gap-2">رصيد النقاط <ArrowUpDown size={12} className={sortBy === 'rewardPoints' ? 'text-[#E8B4BC]' : 'opacity-30'} /></div>
              </th>
              <th className="px-6 py-4 text-left">إجراءات</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E8B4BC]/10">
            {loading ? (
              <tr><td className="p-8 text-center text-[#666666]" colSpan={6}>جاري التحميل...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td className="p-8 text-center text-[#666666]" colSpan={6}>لا يوجد عملاء</td></tr>
            ) : (
              filtered.map((customer) => {
                const isExpanded = expandedCustomerId === customer.id;
                const segment = getSegmentMeta(customer.segment);
                const SegmentIcon = segment.icon;
                return (
                  <React.Fragment key={customer.id}>
                    <tr
                      onClick={() => handleExpandRow(customer)}
                      className={`${isCustomerProfile ? 'bg-white' : 'hover:bg-[#FAF9F7] cursor-pointer'} transition-colors group ${isExpanded ? 'bg-[#FAF9F7]/50' : ''}`}
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-lg transition-transform ${isExpanded ? 'bg-[#E8B4BC] text-white scale-110' : 'bg-[#E8B4BC]/10 text-[#E8B4BC] group-hover:scale-105'}`}>
                            {(customer.name || "؟").slice(0, 1)}
                          </div>
                          <div>
                            <div className="font-bold text-[#262626] text-base flex items-center gap-2">
                              {customer.name}
                              {customer.isVip && (
                                <span className="bg-amber-100 text-amber-700 p-1 rounded-full" title="عميل VIP">
                                  <Crown size={12} />
                                </span>
                              )}
                            </div>
                            {customer.nickname && <div className="mt-0.5 text-xs font-bold text-[#C6A56B]">{customer.nickname}</div>}
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black ${segment.className}`}>
                                <SegmentIcon size={10} /> {segment.label}
                              </span>
                              {customer.isStoreCustomer && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black bg-blue-50 text-blue-600 border-blue-100">
                                  <ShieldCheck size={10} /> متجر
                                </span>
                              )}
                              {customer.marketingOptIn && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black bg-emerald-50 text-emerald-600 border-emerald-100">
                                  <Mail size={10} /> عروض
                                </span>
                              )}
                            </div>
                            {customer.email && <div className="text-[11px] text-[#666666] mt-1 dir-ltr text-right">{customer.email}</div>}
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4 font-mono text-sm text-[#666666] dir-ltr text-right">
                        {customer.phone || "-"}
                      </td>

                      {/* عمود رقم الاشتراك */}
                      <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                        {customer.subscriptionCode ? (
                          <button
                            onClick={() => { navigator.clipboard.writeText(customer.subscriptionCode); toast.success(`تم نسخ الكود: ${customer.subscriptionCode}`); }}
                            className="inline-flex items-center gap-1.5 bg-[#262626] text-white px-3 py-1.5 rounded-xl text-sm font-black tracking-widest hover:bg-[#404040] transition-colors shadow-sm font-mono"
                            title="انقر لنسخ رقم الاشتراك"
                          >
                            {customer.subscriptionCode}
                          </button>
                        ) : (
                          <button
                            onClick={(e) => handleGenerateCode(customer, e)}
                            disabled={generatingCodeFor === customer.id}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-[#666666] hover:text-[#E8B4BC] border border-dashed border-[#E8B4BC]/30 hover:border-[#E8B4BC] px-2 py-1 rounded-lg transition-all"
                          >
                            {generatingCodeFor === customer.id ? <Loader2 size={11} className="animate-spin"/> : <Sparkles size={11}/>}
                            توليد
                          </button>
                        )}
                      </td>

                      {/* عمود رصيد الباقات */}
                      <td className="px-6 py-4 text-center">
                        {customer.packageBalance > 0.5 ? (
                          <span className="bg-amber-50 border border-amber-200 text-amber-700 px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 min-w-[80px]">
                            <Package size={11} />
                            {customer.packageBalance.toFixed(1)} <RiyalSign />
                          </span>
                        ) : (
                          <span className="text-[#666666]/70 text-xs font-bold">—</span>
                        )}
                      </td>

                      {/* عمود رصيد النقاط */}
                      <td className="px-6 py-4 text-center">
                        {customer.rewardPoints > 0 ? (
                          <span className="bg-violet-50 border border-violet-100 text-violet-700 px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center min-w-[80px]">
                            {Number(customer.rewardPoints).toLocaleString()} نقطة
                          </span>
                        ) : (
                          <span className="text-[#666666]/70 text-xs font-bold">—</span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          {customer.phone && (
                            <a
                              href={`https://api.whatsapp.com/send?phone=${getWhatsappPhone(customer.phone || customer.cleanPhone)}`}
                              target="_blank" rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="p-2 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white transition-colors border border-emerald-100"
                            >
                              <Phone size={18} />
                            </a>
                          )}
                          {customer.cleanPhone && (
                            <button onClick={(e) => openBonusModal(customer, e)}
                              className="p-2 rounded-xl bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white transition-colors border border-amber-100">
                              <Gift size={18} />
                            </button>
                          )}
                          {customer.packageBalance > 0 && (
                            <button onClick={(e) => openEditPkgModal(customer, e)}
                              className="p-2 rounded-xl bg-orange-50 text-orange-600 hover:bg-orange-500 hover:text-white transition-colors border border-orange-100">
                              <Package size={18} />
                            </button>
                          )}
                          {!isCustomerProfile && (
                            <button className="p-2 rounded-xl text-[#666666] transition-all group-hover:bg-[#FAF9F7]" aria-label="عرض ملف العميل">
                              <ArrowRight size={18} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* القائمة المنسدلة */}
                    {isCustomerProfile && isExpanded && (
                      <tr className="bg-[#FAF9F7]/40 border-b-2 border-[#E8B4BC]/20">
                        <td colSpan="6" className="p-0">
                          <div className="p-5 xl:p-7 grid grid-cols-1 xl:grid-cols-2 gap-5 xl:gap-7 animate-in slide-in-from-top-2 fade-in duration-300">

                            {/* القسم الأيمن */}
                            <div className="bg-white p-5 rounded-2xl border border-[#E8B4BC]/20 shadow-sm">
                              <h4 className="font-bold text-[#262626] mb-4 flex items-center gap-2 border-b border-[#FAF9F7] pb-3">
                                <ShoppingBag size={18} className="text-[#C6A56B]" /> ملخص نشاط العميل
                              </h4>
                              <div className="grid grid-cols-2 gap-4">
                                <div className="bg-[#FAF9F7] p-3 rounded-xl">
                                  <span className="block text-[10px] text-[#666666] font-bold mb-1">مشتريات الطباعة</span>
                                  <span className="font-black text-[#262626] text-lg">{Number(customer.totalRequired || 0).toFixed(0)} <RiyalSign size="0.65em" /></span>
                                </div>
                                <div className="bg-[#FAF9F7] p-3 rounded-xl">
                                  <span className="block text-[10px] text-[#666666] font-bold mb-1">طلبات الطباعة</span>
                                  <span className="font-black text-[#262626] text-lg">{customer.printOrdersCount} <span className="text-xs font-normal">طلبات</span></span>
                                </div>
                                <div className="bg-[#FAF9F7] p-3 rounded-xl">
                                  <span className="block text-[10px] text-[#666666] font-bold mb-1">تاريخ آخر طلب</span>
                                  <span className="font-bold text-[#262626] text-sm mt-1 block">
                                    {customer.lastOrderDate ? customer.lastOrderDate.toLocaleDateString("en-GB") : "-"}
                                  </span>
                                </div>

                                {/* تفصيل الرصيد */}
                                <div className="bg-[#FAF9F7] p-3 rounded-xl relative group">
                                  <span className="block text-[10px] text-[#666666] font-bold mb-1">تفصيل الرصيد</span>

                                  {editingBalanceId === customer.id ? (
                                    <div className="mt-1 animate-in fade-in">
                                      <div className="flex items-center gap-1 mb-1">
                                        <span className="text-[10px] font-bold text-[#262626]">النقاط:</span>
                                        <input
                                          type="number"
                                          value={editWalletBalance}
                                          onChange={(e) => setEditWalletBalance(e.target.value)}
                                          className="w-full h-6 text-xs text-center border border-[#E8B4BC]/40 rounded outline-none font-bold text-violet-600 bg-white"
                                        />
                                      </div>
                                      <div className="flex items-center gap-1 mt-2">
                                        <button onClick={() => handleSaveWalletBalance(customer)} disabled={isSavingBalance} className="flex-1 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded py-0.5 text-[10px] font-bold hover:bg-emerald-100 flex justify-center items-center gap-1">
                                          {isSavingBalance ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />} حفظ
                                        </button>
                                        <button onClick={() => setEditingBalanceId(null)} className="flex-1 bg-red-50 text-red-600 border border-red-200 rounded py-0.5 text-[10px] font-bold hover:bg-red-100 flex justify-center items-center gap-1">
                                          <X size={10} /> إلغاء
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <span className="font-bold text-[#262626] text-[11px] mt-1 block leading-tight">
                                        نقاط: <span className="text-violet-600">{Number(customer.rewardPoints || 0).toLocaleString()}</span>
                                        <span className="text-[#666666]"> ({Number(customer.walletBalance || 0).toFixed(2)} ر.س)</span><br />
                                        رصيد متجر: <span className="text-emerald-600">{Number(customer.storeCredit || 0).toFixed(2)} ر.س</span><br />
                                        باقات: <span className="text-amber-600">{Number(customer.packageBalance || 0).toFixed(1)}</span><br />
                                        مديونية: <span className="text-red-500">{Number(customer.debt || 0).toFixed(1)}</span>
                                      </span>
                                      <button
                                        onClick={() => { setEditingBalanceId(customer.id); setEditWalletBalance(customer.rewardPoints || 0); }}
                                        className="absolute top-2 left-2 p-1 bg-white border border-[#E8B4BC]/20 rounded shadow-sm text-[#666666] hover:text-[#E8B4BC] opacity-0 group-hover:opacity-100 transition-opacity"
                                        title="تعديل رصيد النقاط"
                                      >
                                        <Edit2 size={12} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
                                <div className="bg-blue-50 border border-blue-100 p-3 rounded-xl">
                                  <span className="block text-[10px] text-blue-600/70 font-bold mb-1">طلبات المتجر</span>
                                  <span className="font-black text-blue-700 text-lg">{customer.storeOrdersCount}</span>
                                </div>
                                <div className="bg-emerald-50 border border-emerald-100 p-3 rounded-xl">
                                  <span className="block text-[10px] text-emerald-600/70 font-bold mb-1">مدفوعات المتجر</span>
                                  <span className="font-black text-emerald-700 text-lg">{Number(customer.storePaid || 0).toFixed(0)} <RiyalSign size="0.65em" /></span>
                                </div>
                                <div className="bg-rose-50 border border-rose-100 p-3 rounded-xl">
                                  <span className="block text-[10px] text-rose-600/70 font-bold mb-1">استرجاعات مفتوحة</span>
                                  <span className="font-black text-rose-700 text-lg">{customer.openReturnRequests}</span>
                                </div>
                                <div className="bg-[#FAF9F7] border border-[#E8B4BC]/10 p-3 rounded-xl">
                                  <span className="block text-[10px] text-[#666666] font-bold mb-1">قيمة العميل</span>
                                  <span className="font-black text-[#262626] text-lg">{Number(customer.lifetimeValue || 0).toFixed(0)} <RiyalSign size="0.65em" /></span>
                                </div>
                              </div>

                              <div className="mt-4">
                                <RewardPointsSummary
                                  rewards={customer.rewardDetails}
                                  embedded
                                  actions={(
                                    <button
                                      type="button"
                                      onClick={() => handleSendRewardExpiryReminder(customer)}
                                      disabled={sendingRewardReminderFor === customer.id || !customer.email || !customer.rewardDetails?.nextExpiryAt}
                                      className="flex items-center justify-center gap-2 rounded-xl bg-[#262626] px-4 py-2.5 text-xs font-black text-white disabled:opacity-40"
                                    >
                                      {sendingRewardReminderFor === customer.id ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                      إرسال تنبيه انتهاء النقاط
                                    </button>
                                  )}
                                />
                              </div>

                              {customer.hasStoreAccount && (
                                <div className="mt-4 bg-blue-50/60 border border-blue-100 rounded-xl p-4 space-y-3">
                                  <div className="flex items-center justify-between gap-3">
                                    <h5 className="font-black text-blue-800 text-sm flex items-center gap-2">
                                      <ShieldCheck size={15} /> ملف المتجر
                                    </h5>
                                    <span className={`px-2 py-1 rounded-lg text-[10px] font-black border ${customer.marketingOptIn ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-100'}`}>
                                      {customer.marketingOptIn ? 'موافق على التسويق' : 'لا ترسل عروض'}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                    <div className="bg-white/80 rounded-lg p-2">
                                      <span className="text-[#666666] block mb-0.5">البريد</span>
                                      <span className="font-bold dir-ltr text-right block">{customer.email || 'غير مسجل'}</span>
                                    </div>
                                    <div className="bg-white/80 rounded-lg p-2">
                                      <span className="text-[#666666] block mb-0.5">التواصل المفضل</span>
                                      <span className="font-bold">{CONTACT_METHOD_LABELS[customer.preferredContactMethod] || 'واتساب'}</span>
                                    </div>
                                    <div className="bg-white/80 rounded-lg p-2">
                                      <span className="text-[#666666] block mb-0.5">العناوين المحفوظة</span>
                                      <span className="font-bold">{customer.savedAddresses?.length || 0}</span>
                                    </div>
                                    <div className="bg-white/80 rounded-lg p-2">
                                      <span className="text-[#666666] block mb-0.5">آخر دخول</span>
                                      <span className="font-bold">{customer.lastLoginAt ? new Date(customer.lastLoginAt).toLocaleDateString('en-GB') : '—'}</span>
                                    </div>
                                  </div>
                                  {customer.dataDeletionRequestedAt && (
                                    <div className="bg-red-50 border border-red-100 text-red-600 rounded-lg p-3 text-xs font-black space-y-3">
                                      <div className="flex items-center gap-2">
                                        <AlertTriangle size={14} /> العميل طلب حذف بياناته، راجع الطلب قبل أي إجراء.
                                      </div>
                                      <button
                                        onClick={() => handleReviewDataDeletionRequest(customer)}
                                        disabled={reviewingDeletionFor === customer.id}
                                        className="w-full rounded-lg bg-white border border-red-100 px-3 py-2 text-red-600 hover:bg-red-100 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                                      >
                                        {reviewingDeletionFor === customer.id ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                                        تمت مراجعة طلب الحذف
                                      </button>
                                    </div>
                                  )}
                                  {customer.messageLogs?.length > 0 && (
                                    <div className="bg-white/80 border border-blue-100 rounded-lg p-3">
                                      <div className="mb-2 flex items-center gap-2 text-xs font-black text-blue-700">
                                        <Mail size={13} /> سجل المراسلات
                                      </div>
                                      <div className="space-y-2">
                                        {customer.messageLogs.slice(0, 3).map((log) => (
                                          <div key={log.id} className="flex items-center justify-between gap-3 rounded-lg bg-[#FAF9F7] px-3 py-2 text-[11px]">
                                            <div className="min-w-0">
                                              <p className="font-black text-[#262626] truncate">{log.subject || MESSAGE_TYPE_LABELS[log.type] || log.type}</p>
                                              <p className="text-[#666666]">{MESSAGE_TYPE_LABELS[log.type] || log.type} · {log.status}</p>
                                            </div>
                                            <span className="shrink-0 text-[#666666]">
                                              {log.sent_at || log.created_at ? new Date(log.sent_at || log.created_at).toLocaleDateString('en-GB') : '—'}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              <div className="mt-4">
                                <ReceiptsPanel customerId={customer.customerId} customerName={customer.name} customerPhone={customer.phone} compact />
                              </div>

                              <div className="mt-4">
                                <CustomerActivityPanel logs={customerActivityLogs} loading={customerActivityLoading} />
                              </div>

                              {/* بطاقة رصيد الباقات المفصّلة */}
                              {customer.packageBalance > 0 && (
                                <div className="mt-4 bg-gradient-to-r from-amber-50 to-amber-100/30 border border-amber-200/60 rounded-xl p-3 flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <Package size={16} className="text-amber-600" />
                                    <div>
                                      <div className="text-[10px] font-bold text-amber-700">رصيد الباقات المتاح</div>
                                      <div className="text-xs text-amber-600/70">يُخصم من الطلبات القادمة</div>
                                    </div>
                                  </div>
                                  <span className="text-lg font-black text-amber-700">{Number(customer.packageBalance).toFixed(1)} <RiyalSign size="0.65em" /></span>
                                </div>
                              )}
                            </div>

                            {/* القسم الأيسر: التفاصيل القابلة للتعديل */}
                            <div className="bg-white p-5 rounded-2xl border border-[#E8B4BC]/20 shadow-sm flex flex-col">
                              <h4 className="font-bold text-[#262626] mb-4 flex items-center gap-2 border-b border-[#FAF9F7] pb-3">
                                <StickyNote size={18} className="text-[#E8B4BC]" /> بيانات وتفاصيل العميل
                              </h4>
                              <div className="space-y-4 flex-1">
                                <div>
                                  <label className="flex items-center gap-1 text-xs font-bold text-[#666666] mb-1.5">
                                    <Users size={12} /> الاسم الرسمي
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={120}
                                    value={customerDetails.name}
                                    onChange={(e) => setCustomerDetails({ ...customerDetails, name: e.target.value })}
                                    className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm font-bold outline-none focus:border-[#C6A56B] transition-colors"
                                  />
                                  <p className="mt-1 text-[10px] text-[#666666]">يُستخدم في الطلبات والإيصالات والتواصل.</p>
                                </div>
                                <div>
                                  <label className="flex items-center gap-1 text-xs font-bold text-[#666666] mb-1.5">
                                    <Phone size={12} /> رقم الجوال
                                  </label>
                                  <input
                                    type="tel"
                                    inputMode="numeric"
                                    dir="ltr"
                                    value={customerDetails.phone}
                                    onChange={(e) => setCustomerDetails({ ...customerDetails, phone: e.target.value })}
                                    className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm text-right outline-none focus:border-[#C6A56B] transition-colors"
                                  />
                                </div>
                                <div>
                                  <label className="flex items-center gap-1 text-xs font-bold text-[#666666] mb-1.5">
                                    <Tag size={12} /> الاسم التعريفي الداخلي
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={80}
                                    placeholder="مثال: أم محمد (اختياري)"
                                    value={customerDetails.nickname}
                                    disabled={!customer.customerId}
                                    onChange={(e) => setCustomerDetails({ ...customerDetails, nickname: e.target.value })}
                                    className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#C6A56B] transition-colors disabled:opacity-50"
                                  />
                                </div>
                                <div>
                                  <label className="flex items-center gap-1 text-xs font-bold text-[#666666] mb-1.5">
                                    <MapPin size={12} /> العنوان / موقع التوصيل
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="مثال: الرميلة، العمران، شارع..."
                                    value={customerDetails.address}
                                    onChange={(e) => setCustomerDetails({ ...customerDetails, address: e.target.value })}
                                    className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#E8B4BC] transition-colors"
                                  />
                                </div>
                                <div>
                                  <label className="flex items-center gap-1 text-xs font-bold text-[#666666] mb-1.5">
                                    <Tag size={12} /> الحالة الإدارية
                                  </label>
                                  <select
                                    value={customerDetails.adminStatus}
                                    onChange={(e) => setCustomerDetails({ ...customerDetails, adminStatus: e.target.value })}
                                    className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#E8B4BC] transition-colors"
                                  >
                                    {CRM_STATUS_OPTIONS.map(option => (
                                      <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex-1">
                                  <label className="flex items-center gap-1 text-xs font-bold text-[#666666] mb-1.5">
                                    <StickyNote size={12} /> ملاحظات خاصة بالعميل
                                  </label>
                                  <textarea
                                    placeholder="مثال: يفضل التغليف الوردي، يطلب دائماً طباعة مطفية..."
                                    value={customerDetails.notes}
                                    onChange={(e) => setCustomerDetails({ ...customerDetails, notes: e.target.value })}
                                    className="w-full h-20 resize-none bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#E8B4BC] transition-colors"
                                  ></textarea>
                                </div>
                              </div>
                              <div className="mt-4 pt-4 border-t border-[#FAF9F7] flex justify-between items-center">
                                <button
                                  onClick={() => handleDeleteCustomer(customer)}
                                  disabled={isDeletingCustomer || Number(customer.debt || 0) > 0.5}
                                  title={Number(customer.debt || 0) > 0.5 ? "لا يمكن حذف عميل عليه مديونية" : "حذف نهائي"}
                                  className="bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold py-2 px-4 rounded-xl transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed border border-red-200"
                                >
                                  {isDeletingCustomer ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                  حذف العميل نهائياً
                                </button>
                                <button
                                  onClick={() => handleSaveCustomerDetails(customer)}
                                  disabled={isSavingDetails}
                                  className="bg-[#262626] hover:bg-[#404040] text-white text-sm font-bold py-2 px-6 rounded-xl transition-all flex items-center gap-2 disabled:opacity-70"
                                >
                                  {isSavingDetails ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                  حفظ التعديلات
                                </button>
                              </div>
                            </div>

                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>

      {isMarketingModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#262626]/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="bg-emerald-50 p-6 border-b border-emerald-100 flex justify-between items-center relative overflow-hidden">
              <div className="absolute -right-4 -top-4 text-emerald-200 opacity-60"><Megaphone size={88} /></div>
              <div className="relative z-10">
                <h3 className="text-xl font-black text-emerald-800 flex items-center gap-2">
                  <Megaphone size={20} /> حملة Resend
                </h3>
                <p className="text-emerald-700/70 text-sm mt-1">{marketingRecipients.length} عميل موافق لديه بريد إلكتروني</p>
              </div>
              <button onClick={() => setIsMarketingModalOpen(false)} className="p-2 bg-white rounded-full text-[#262626] hover:bg-red-50 hover:text-red-500 transition-colors relative z-10 shadow-sm"><X size={16} /></button>
            </div>

            <form onSubmit={handleSendMarketingCampaign} className="p-6 space-y-4">
              {campaignResult && (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm font-bold text-emerald-700">
                  تم إرسال {campaignResult.sent || 0} رسالة، وفشل {campaignResult.failed || 0}.
                </div>
              )}
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1.5">قالب جاهز</label>
                <select
                  value={selectedMarketingTemplateId}
                  onChange={(event) => applyMarketingTemplate(event.target.value)}
                  className="w-full border border-[#E8B4BC]/25 rounded-xl px-4 py-3 outline-none focus:border-emerald-400 focus:ring-4 ring-emerald-400/10 font-bold bg-white"
                >
                  <option value="">كتابة رسالة بدون قالب</option>
                  {marketingTemplates.map((template) => (
                    <option key={template.id} value={template.id}>{template.name}</option>
                  ))}
                </select>
                <p className="text-[11px] text-[#666666] mt-1">
                  يمكن استخدام المتغير {'{customer_name}'} داخل القالب وسيتم استبداله باسم العميل.
                </p>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1.5">عنوان البريد</label>
                <input
                  value={campaignForm.subject}
                  onChange={(event) => setCampaignForm((current) => ({ ...current, subject: event.target.value }))}
                  maxLength={140}
                  className="w-full border border-[#E8B4BC]/25 rounded-xl px-4 py-3 outline-none focus:border-emerald-400 focus:ring-4 ring-emerald-400/10 font-bold"
                  placeholder="مثال: عرض خاص على الألبومات"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1.5">العنوان داخل الرسالة</label>
                <input
                  value={campaignForm.title}
                  onChange={(event) => setCampaignForm((current) => ({ ...current, title: event.target.value }))}
                  maxLength={160}
                  className="w-full border border-[#E8B4BC]/25 rounded-xl px-4 py-3 outline-none focus:border-emerald-400 focus:ring-4 ring-emerald-400/10 font-bold"
                  placeholder="يُستخدم عنوان البريد إذا ترك فارغاً"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1.5">نص الرسالة</label>
                <textarea
                  value={campaignForm.message}
                  onChange={(event) => setCampaignForm((current) => ({ ...current, message: event.target.value }))}
                  maxLength={5000}
                  rows={7}
                  className="w-full resize-none border border-[#E8B4BC]/25 rounded-xl px-4 py-3 outline-none focus:border-emerald-400 focus:ring-4 ring-emerald-400/10 font-bold leading-7"
                  placeholder="اكتب نص الحملة هنا..."
                  required
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsMarketingModalOpen(false)}
                  className="flex-1 bg-[#FAF9F7] text-[#262626] py-3 rounded-xl font-bold hover:bg-gray-100"
                >
                  إغلاق
                </button>
                <button
                  type="submit"
                  disabled={isSendingCampaign || marketingRecipients.length === 0}
                  className="flex-1 bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-500 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSendingCampaign ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                  إرسال الحملة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal إضافة رصيد */}
      {isBonusModalOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-[#262626]/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="bg-amber-50 p-6 border-b border-amber-100 flex justify-between items-center relative overflow-hidden">
              <div className="absolute -right-4 -top-4 text-amber-200 opacity-50"><Gift size={80} /></div>
              <div className="relative z-10">
                <h3 className="text-xl font-black text-amber-800 flex items-center gap-2">
                  <Gift size={20} /> إضافة رصيد للباقات (دفع مسبق)
                </h3>
                <p className="text-amber-700/70 text-sm mt-1">{selectedCustomer.name}</p>
              </div>
              <button onClick={() => setIsBonusModalOpen(false)} className="p-2 bg-white rounded-full text-[#262626] hover:bg-red-50 hover:text-red-500 transition-colors relative z-10 shadow-sm"><X size={16} /></button>
            </div>

            <form onSubmit={handleChargePackage} className="p-6 space-y-5">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700 flex items-start gap-2">
                <Package size={14} className="shrink-0 mt-0.5" />
                <span>شحن الباقة: المبلغ المدفوع يُحفظ كسجل، والرصيد المضاف يُضاف للمحفظة للاستخدام في الطلبات القادمة.</span>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1">المبلغ المدفوع (<RiyalSign />):</label>
                <input
                  type="number" min="1" required
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="w-full border border-[#E8B4BC]/30 rounded-xl px-4 py-3 outline-none focus:border-amber-400 focus:ring-4 ring-amber-400/10 font-bold text-lg text-amber-600"
                  placeholder="0"
                />
                {paidAmount && Number(paidAmount) > 0 && (
                  <div className="mt-2 text-xs text-amber-600 font-medium">
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-2">
                      💰 الرصيد الذي سيتم إضافته: 
                      {Number(paidAmount) >= 999 && ` ${Number(paidAmount) + 203} ريال (+203 مكافأة)`}
                      {Number(paidAmount) >= 699 && Number(paidAmount) < 999 && ` ${Number(paidAmount) + 109} ريال (+109 مكافأة)`}
                      {Number(paidAmount) >= 299 && Number(paidAmount) < 699 && ` ${Number(paidAmount) + 34} ريال (+34 مكافأة)`}
                      {Number(paidAmount) < 299 && ` ${Number(paidAmount)} ريال (لا توجد مكافأة)`}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1">ملاحظة / اسم الباقة:</label>
                <input
                  type="text" required
                  value={packageNote}
                  onChange={(e) => setPackageNote(e.target.value)}
                  className="w-full border border-[#E8B4BC]/30 rounded-xl px-4 py-3 outline-none focus:border-amber-400 focus:ring-4 ring-amber-400/10 text-sm"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit" disabled={isSubmitting}
                  className="w-full bg-gradient-to-r from-amber-500 to-amber-400 text-white font-bold py-3.5 rounded-xl shadow-lg hover:shadow-amber-500/30 transition-all flex justify-center items-center gap-2 disabled:opacity-70"
                >
                  {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                  {isSubmitting ? 'جاري التنفيذ...' : 'شحن الباقة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal شحن باقة / عميل جديد */}
      {isNewCustomerModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#262626]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-amber-50 p-5 border-b border-amber-100 flex justify-between items-center">
              <div>
                <h3 className="text-lg font-black text-amber-800 flex items-center gap-2"><Package size={18} /> شحن باقة / عميل جديد</h3>
                <p className="text-amber-700/70 text-xs mt-0.5">إضافة رصيد باقات لعميل جديد</p>
              </div>
              <button onClick={() => setIsNewCustomerModalOpen(false)} className="p-2 bg-white rounded-full text-[#262626] hover:bg-red-50 hover:text-red-500 transition-colors shadow-sm"><X size={16} /></button>
            </div>
            <form onSubmit={handleNewCustomerCharge} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1">اسم العميل:</label>
                <input type="text" required value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)}
                  className="w-full border border-[#E8B4BC]/30 rounded-xl px-4 py-2.5 outline-none focus:border-amber-400 text-sm"
                  placeholder="أدخل اسم العميل" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1">رقم الجوال:</label>
                <input type="tel" required dir="ltr" value={newCustomerPhone} onChange={e => setNewCustomerPhone(e.target.value)}
                  className="w-full border border-[#E8B4BC]/30 rounded-xl px-4 py-2.5 outline-none focus:border-amber-400 text-sm text-right"
                  placeholder="05xxxxxxxx" />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1">المبلغ المدفوع (<RiyalSign />):</label>
                <input type="number" min="1" required value={newCustomerPaid} onChange={e => setNewCustomerPaid(e.target.value)}
                  className="w-full border border-[#E8B4BC]/30 rounded-xl px-4 py-3 outline-none focus:border-amber-400 font-bold text-lg text-amber-600" />
                {newCustomerPaid && Number(newCustomerPaid) > 0 && (
                  <div className="mt-2 bg-amber-50 border border-amber-200 rounded-lg p-2 text-xs text-amber-700 font-medium">
                    💰 الرصيد المضاف:
                    {Number(newCustomerPaid) >= 999 && ` ${Number(newCustomerPaid) + 203} ريال (+203 مكافأة)`}
                    {Number(newCustomerPaid) >= 699 && Number(newCustomerPaid) < 999 && ` ${Number(newCustomerPaid) + 109} ريال (+109 مكافأة)`}
                    {Number(newCustomerPaid) >= 299 && Number(newCustomerPaid) < 699 && ` ${Number(newCustomerPaid) + 34} ريال (+34 مكافأة)`}
                    {Number(newCustomerPaid) < 299 && ` ${Number(newCustomerPaid)} ريال (بدون مكافأة)`}
                  </div>
                )}
              </div>
              <button type="submit" disabled={isNewSubmitting}
                className="w-full bg-gradient-to-r from-amber-500 to-amber-400 text-white font-bold py-3 rounded-xl flex justify-center items-center gap-2 disabled:opacity-70">
                {isNewSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Package size={16} />}
                {isNewSubmitting ? 'جاري الشحن...' : 'شحن الباقة'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal تعديل رصيد الباقات */}
      {isEditPkgModalOpen && editPkgCustomer && (
        <div className="fixed inset-0 z-50 bg-[#262626]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-orange-50 p-5 border-b border-orange-100 flex justify-between items-center">
              <div>
                <h3 className="text-lg font-black text-orange-800 flex items-center gap-2"><Package size={18} /> تعديل رصيد الباقات</h3>
                <p className="text-orange-700/70 text-xs mt-0.5">{editPkgCustomer.name}</p>
              </div>
              <button onClick={() => setIsEditPkgModalOpen(false)} className="p-2 bg-white rounded-full hover:bg-red-50 hover:text-red-500 transition-colors shadow-sm"><X size={16} /></button>
            </div>
            <form onSubmit={handleEditPkgBalance} className="p-5 space-y-4">
              <div className="bg-orange-50 border border-orange-100 rounded-xl p-3 flex justify-between items-center">
                <span className="text-sm text-orange-700">الرصيد الحالي</span>
                <span className="font-black text-orange-600">{Number(editPkgCustomer.packageBalance || 0).toFixed(2)} <RiyalSign /></span>
              </div>
              <div>
                <label className="block text-sm font-bold text-[#262626] mb-1">الرصيد الجديد (<RiyalSign />):</label>
                <input type="number" min="0" step="0.01" required value={editPkgAmount} onChange={e => setEditPkgAmount(e.target.value)}
                  className="w-full border border-orange-200 rounded-xl px-4 py-3 outline-none focus:border-orange-400 font-bold text-lg text-orange-600 text-center" />
              </div>
              {editPkgAmount !== '' && Math.abs(Number(editPkgAmount) - Number(editPkgCustomer.packageBalance || 0)) > 0.01 && (
                <div className={`text-xs font-bold rounded-lg p-2 text-center ${Number(editPkgAmount) > Number(editPkgCustomer.packageBalance || 0) ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                  {Number(editPkgAmount) > Number(editPkgCustomer.packageBalance || 0)
                    ? `↑ إضافة ${(Number(editPkgAmount) - Number(editPkgCustomer.packageBalance || 0)).toFixed(2)} ريال`
                    : `↓ خصم ${(Number(editPkgCustomer.packageBalance || 0) - Number(editPkgAmount)).toFixed(2)} ريال`}
                </div>
              )}
              <button type="submit" disabled={isSavingPkg}
                className="w-full bg-orange-500 hover:bg-orange-400 text-white font-bold py-3 rounded-xl flex justify-center items-center gap-2 disabled:opacity-70">
                {isSavingPkg ? <Loader2 size={16} className="animate-spin" /> : <Package size={16} />}
                {isSavingPkg ? 'جاري الحفظ...' : 'حفظ التعديل'}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
