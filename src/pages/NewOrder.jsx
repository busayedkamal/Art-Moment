// src/pages/NewOrder.jsx
import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';
import RiyalSign from '../components/RiyalSign';
import {
  Loader2, Tag, Percent, MinusCircle,
  Crown, AlertTriangle, Sparkles, Wallet, Coins, MapPin, User, Phone, Package, Gift, Info
} from 'lucide-react';
import { choosePreferredWallet } from '../utils/walletBalances';
import {
  getRewardRedemptionLimit,
  getWalletRewardPoints,
  normalizeRewardRules,
  pointsToRewardValue,
} from '../utils/rewardPoints';

export default function NewOrder() {
  const navigate = useNavigate();
  const [loadingSettings, setLoadingSettings] = useState(true);

  const [settings, setSettings] = useState({
    a4_price: 2, a5_price: 0, photo_4x6_price: 1, delivery_fee_default: 0,
    is_dynamic_pricing_enabled: false,
    tier_1_limit: 20, tier_1_price: 2,
    tier_2_limit: 50, tier_2_price: 1.5,
    tier_3_price: 1
  });

  const CITIES = ['الهفوف', 'المبرز', 'القرى', 'الدمام', 'الخبر', 'الرميلة', 'أخرى'];

  const [couponCode, setCouponCode] = useState('');
  const [couponData, setCouponData] = useState(null);
  const [activeCoupons, setActiveCoupons] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [lowStockItems, setLowStockItems] = useState([]);

  const [wallet, setWallet] = useState(null);
  const [walletId, setWalletId] = useState(null);
  const [packageBalance, setPackageBalance] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const [usePackage, setUsePackage] = useState(false);
  const [packageAmountInput, setPackageAmountInput] = useState(''); // مبلغ جزئي من الباقات
  const [pointsAmountInput, setPointsAmountInput] = useState('');   // عدد النقاط المراد استخدامه
  const [checkingLoyalty, setCheckingLoyalty] = useState(false);
  const [checkingFriendship, setCheckingFriendship] = useState(false);
  const [friendshipEligibility, setFriendshipEligibility] = useState(null);
  const [friendshipCheckError, setFriendshipCheckError] = useState('');
  const [friendshipOwners, setFriendshipOwners] = useState([]);

  const [previousCustomers, setPreviousCustomers] = useState([]);
  const [filteredSuggestions, setFilteredSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(null);
  const suggestionsRef = useRef(null);

  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      customerName: '', customerNickname: '', phone: '', deliveryDate: new Date().toISOString().slice(0, 10),
      source: 'الهفوف', sourceOther: '',
      a4Qty: '', a5Qty: '', photo4x6Qty: '', deliveryFee: 0, deposit: 0, notes: '',
      manualDiscount: 0, friendshipCode: ''
    }
  });

  const orderData = watch();
  const phoneWatcher = watch('phone');
  const nameWatcher = watch('customerName');
  const friendshipCodeWatcher = watch('friendshipCode');
  const currentCity = watch('source');
  const [a4Qty, a5Qty, photo4x6Qty, deliveryFee, deposit, manualDiscount] = watch([
    'a4Qty', 'a5Qty', 'photo4x6Qty', 'deliveryFee', 'deposit', 'manualDiscount'
  ]);

  const normalizePhone = (raw) => {
    if (!raw) return '';
    let digits = String(raw).replace(/\D/g, '');
    if (digits.startsWith('966')) digits = digits.slice(3);
    if (digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 9 && digits.startsWith('5')) return '0' + digits;
    return digits;
  };

  useEffect(() => {
    async function fetchData() {
      try {
        const { data: settingsData } = await supabase.from('settings').select('*').eq('id', 1).single();
        if (settingsData) { setSettings(settingsData); setValue('deliveryFee', settingsData.delivery_fee_default); }

        const { data: invData } = await supabase.from('inventory').select('*');
        if (invData) {
          const printInventory = invData.filter(item => !/ألبوم|البوم|album/i.test(String(item.item_name || '')));
          setInventory(printInventory);
          setLowStockItems(printInventory.filter(item => item.quantity <= item.threshold));
        }

        const { data: couponsData } = await supabase.from('coupons').select('*').eq('is_active', true);
        if (couponsData) setActiveCoupons(couponsData);

        const { data: customersData } = await supabase.from('orders').select('customer_id, customer_name, phone').order('created_at', { ascending: false });
        if (customersData) {
          const uniqueCustomers = [];
          const seenPhones = new Set();
          customersData.forEach(c => {
            const cleanPhone = normalizePhone(c.phone);
            if (cleanPhone && !seenPhones.has(cleanPhone)) {
              seenPhones.add(cleanPhone);
              uniqueCustomers.push({ customerId: c.customer_id || null, name: c.customer_name, nickname: '', phone: c.phone });
            }
          });
          setPreviousCustomers(uniqueCustomers);
        }

        const [
          { data: friendshipWallets, error: friendshipWalletsError },
          { data: customerDirectory, error: customerDirectoryError },
        ] = await Promise.all([
          supabase
            .from('wallets')
            .select('phone, subscription_code, customer_id')
            .not('subscription_code', 'is', null),
          supabase
            .from('customers')
            .select('id, name, nickname, phone'),
        ]);

        if (friendshipWalletsError || customerDirectoryError) {
          console.error('Friendship code directory fetch failed:', friendshipWalletsError || customerDirectoryError);
        } else {
          const mergedCustomers = [];
          const seenCustomerPhones = new Set();
          (customerDirectory || []).forEach((customer) => {
            const phone = normalizePhone(customer.phone);
            if (!phone || seenCustomerPhones.has(phone)) return;
            seenCustomerPhones.add(phone);
            mergedCustomers.push({
              customerId: customer.id,
              name: customer.name || 'عميل مسجل',
              nickname: customer.nickname || '',
              phone: customer.phone || '',
            });
          });
          (customersData || []).forEach((customer) => {
            const phone = normalizePhone(customer.phone);
            if (!phone || seenCustomerPhones.has(phone)) return;
            seenCustomerPhones.add(phone);
            mergedCustomers.push({
              customerId: customer.customer_id || null,
              name: customer.customer_name || 'عميل طباعة',
              nickname: '',
              phone: customer.phone || '',
            });
          });
          setPreviousCustomers(mergedCustomers);

          const customerNameById = new Map(
            (customerDirectory || []).map((customer) => [customer.id, customer.name || 'عميل مسجل'])
          );
          const customerNameByPhone = new Map();

          (customerDirectory || []).forEach((customer) => {
            const phone = normalizePhone(customer.phone);
            if (phone && customer.name) customerNameByPhone.set(phone, customer.name);
          });
          (customersData || []).forEach((customer) => {
            const phone = normalizePhone(customer.phone);
            if (phone && customer.customer_name && !customerNameByPhone.has(phone)) {
              customerNameByPhone.set(phone, customer.customer_name);
            }
          });

          const ownersByCode = new Map();
          (friendshipWallets || []).forEach((walletRow) => {
            const code = String(walletRow.subscription_code || '').trim();
            if (!/^\d{4}$/.test(code) || ownersByCode.has(code)) return;

            const name = customerNameById.get(walletRow.customer_id)
              || customerNameByPhone.get(normalizePhone(walletRow.phone))
              || 'عميل مسجل';
            ownersByCode.set(code, { code, name });
          });

          setFriendshipOwners(
            Array.from(ownersByCode.values()).sort((a, b) => a.code.localeCompare(b.code, 'ar'))
          );
        }
      } catch { toast.error('فشل جلب البيانات'); } finally { setLoadingSettings(false); }
    }
    fetchData();
  }, [setValue]);

  useEffect(() => {
    if (showSuggestions === 'name' && nameWatcher) {
      setFilteredSuggestions(previousCustomers.filter(c => `${c.name || ''} ${c.nickname || ''}`.toLowerCase().includes(nameWatcher.toLowerCase())).slice(0, 5));
    } else if (showSuggestions === 'phone' && phoneWatcher) {
      setFilteredSuggestions(previousCustomers.filter(c => c.phone?.includes(phoneWatcher)).slice(0, 5));
    } else {
      setFilteredSuggestions([]);
    }
  }, [nameWatcher, phoneWatcher, showSuggestions, previousCustomers]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target)) setShowSuggestions(null);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectCustomer = (customer) => {
    setValue('customerName', customer.name);
    setValue('customerNickname', customer.nickname || '');
    setValue('phone', customer.phone);
    setShowSuggestions(null);
    toast.success('تم اختيار بيانات العميل');
  };

  const friendshipCodeQuery = String(friendshipCodeWatcher || '').trim();
  const matchingFriendshipOwners = friendshipCodeQuery
    ? friendshipOwners
      .filter((owner) => owner.code.startsWith(friendshipCodeQuery))
      .slice(0, 8)
    : [];
  const selectedFriendshipOwner = friendshipOwners.find(
    (owner) => owner.code === friendshipCodeQuery
  ) || null;

  // جلب بيانات المحفظة ورصيد الباقات عند تغيير رقم الجوال
  useEffect(() => {
    const fetchWalletData = async () => {
      const rawPhone = phoneWatcher || '';
      const digits = rawPhone.replace(/\D/g, '');
      // نبني كل الأشكال الممكنة للرقم للبحث في قاعدة البيانات
      let stripped = digits;
      if (stripped.startsWith('966')) stripped = stripped.slice(3);
      if (stripped.startsWith('0')) stripped = stripped.slice(1);
      // stripped = 9 أرقام بدون 0  |  withZero = 10 أرقام بـ 05
      const withZero = stripped.length === 9 ? '0' + stripped : stripped;

      if (stripped.length < 9) {
        setWallet(null); setWalletId(null); setPackageBalance(0);
        setUsePoints(false); setUsePackage(false);
        return;
      }

      setCheckingLoyalty(true);
      try {
        // نبحث بكل الأشكال الممكنة للرقم
        const { data: allWallets } = await supabase
          .from('wallets')
          .select('*')
          .in('phone', [withZero, stripped, '966' + stripped, '+966' + stripped,
            '+966' + withZero, '00966' + stripped]);

        // نجمع كل المحافظ المطابقة
        const data = choosePreferredWallet(allWallets || [], normalizeRewardRules(settings));
        const allWalletIds = (allWallets || []).map(w => w.id);

        if (data) {
          setWallet(data);
          setWalletId(data.id);

          // حساب رصيد الباقات من كل المحافظ المطابقة
          const { data: pkgTx } = await supabase
            .from('wallet_transactions')
            .select('type, points, amount_value')
            .in('wallet_id', allWalletIds.length > 0 ? allWalletIds : [data.id])
            .in('type', ['package_charge', 'package_redeem']);

          let pkgBalance = 0;
          (pkgTx || []).forEach(tx => {
            if (tx.type === 'package_charge') pkgBalance += Number(tx.points || 0);
            if (tx.type === 'package_redeem') pkgBalance -= Number(tx.amount_value || 0);
          });
          setPackageBalance(Math.max(0, pkgBalance));
        } else {
          // عميل جديد: لا محفظة، لكن ممكن يكون له رصيد باقات تم شحنه من Orders
          // نبحث في wallet_transactions عبر الـ wallet الذي قد يكون أُنشئ بشكل مختلف
          setWallet({ points_balance: 0, reward_points_balance: 0, total_spent: 0, isNew: true });
          setWalletId(null);
          setPackageBalance(0);
        }
      } catch (err) {
        console.error('wallet fetch error:', err);
      } finally {
        setCheckingLoyalty(false);
      }
    };
    const timeoutId = setTimeout(fetchWalletData, 500);
    return () => clearTimeout(timeoutId);
  }, [phoneWatcher, settings]);

  useEffect(() => {
    const normalizedPhone = normalizePhone(phoneWatcher);
    if (!/^05\d{8}$/.test(normalizedPhone)) {
      setFriendshipEligibility(null);
      setFriendshipCheckError('');
      setCheckingFriendship(false);
      setValue('friendshipCode', '');
      return undefined;
    }

    let cancelled = false;
    setFriendshipCheckError('');
    setCheckingFriendship(true);
    const timeoutId = setTimeout(async () => {
      const { data, error } = await supabase.rpc('check_friendship_referral_eligibility', {
        p_phone: normalizedPhone,
      });

      if (cancelled) return;
      if (error) {
        console.error('Friendship eligibility check failed:', error);
        setFriendshipEligibility(null);
        setFriendshipCheckError('تعذر التحقق من أهلية كود الصداقة. تأكدي من تشغيل تحديث قاعدة البيانات ثم أعيدي المحاولة.');
      } else {
        const result = data || null;
        setFriendshipEligibility(result);
        setFriendshipCheckError('');
        if (!result?.eligible) setValue('friendshipCode', '');
      }
      setCheckingFriendship(false);
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [phoneWatcher, setValue]);

  // عند تفعيل أحد الخيارين، يُلغى الآخر تلقائياً
  const toggleUsePoints = () => {
    const next = !usePoints;
    setUsePoints(next);
    setUsePackage(false);
    if (next && rewardRedemptionLimit.canRedeem) setPointsAmountInput(String(rewardRedemptionLimit.maximumPoints));
    else setPointsAmountInput('');
  };
  const toggleUsePackage = () => {
    const next = !usePackage;
    setUsePackage(next);
    setUsePoints(false);
    if (next && packageBalance > 0) setPackageAmountInput(Math.min(packageBalance, Math.max(0, baseAfterCoupon)).toFixed(2));
    else setPackageAmountInput('');
  };

  let active4x6Price = settings.photo_4x6_price;
  let isDynamicApplied = false;
  if (settings.is_dynamic_pricing_enabled) {
    const qty = Number(photo4x6Qty || 0);
    if (qty > 0) {
      isDynamicApplied = true;
      if (qty <= settings.tier_1_limit) active4x6Price = settings.tier_1_price;
      else if (qty <= settings.tier_2_limit) active4x6Price = settings.tier_2_price;
      else active4x6Price = settings.tier_3_price;
    }
  }

  const subtotal = (Number(a4Qty || 0) * settings.a4_price)
    + (Number(a5Qty || 0) * Number(settings.a5_price || 0))
    + (Number(photo4x6Qty || 0) * active4x6Price);

  let couponDiscountValue = 0;
  if (couponData) {
    const calculatedCoupon = couponData.discount_type === 'percent'
      ? subtotal * (couponData.discount_amount / 100)
      : Number(couponData.discount_amount);
    couponDiscountValue = Math.min(subtotal, Math.max(0, Math.round((calculatedCoupon + Number.EPSILON) * 100) / 100));
  }

  const grossAmount = subtotal + Number(deliveryFee || 0);
  const directDiscountValue = Math.min(
    Math.max(0, grossAmount - couponDiscountValue),
    Math.max(0, Number(manualDiscount || 0)),
  );
  const baseAfterCoupon = Math.max(
    0,
    grossAmount - couponDiscountValue - directDiscountValue,
  );

  // حساب الخصم من الباقات (يأخذ المبلغ المُدخل أو الحد الأقصى)
  let packageDiscountValue = 0;
  if (usePackage && packageBalance > 0) {
    const inputVal = Number(packageAmountInput) || 0;
    const maxPkg = Math.min(packageBalance, Math.max(0, baseAfterCoupon));
    packageDiscountValue = inputVal > 0 ? Math.min(inputVal, maxPkg) : maxPkg;
  }

  // الباقات خصم سعري، بينما النقاط وسيلة دفع لا تغيّر قيمة الطلب.
  const total = Math.max(0, baseAfterCoupon - packageDiscountValue);

  const rewardRules = normalizeRewardRules(settings);
  const walletRewardPoints = getWalletRewardPoints(wallet, rewardRules);
  const rewardRedemptionLimit = getRewardRedemptionLimit(total, walletRewardPoints, rewardRules);
  let pointsDiscountValue = 0;
  let pointsUsedCount = 0;
  if (usePoints && walletRewardPoints > 0) {
    const inputPoints = Math.max(0, Math.floor(Number(pointsAmountInput) || 0));
    pointsUsedCount = Math.min(inputPoints, rewardRedemptionLimit.maximumPoints);
    pointsDiscountValue = pointsToRewardValue(pointsUsedCount, rewardRules);
  }

  const remaining = Math.max(0, total - pointsDiscountValue - Number(deposit || 0));

  const checkCoupon = async () => {
    if (!couponCode.trim()) return;
    const toastId = toast.loading('جاري التحقق...');
    try {
      const { data } = await supabase.from('coupons').select('*').eq('code', couponCode.toUpperCase().trim()).eq('is_active', true).single();
      toast.dismiss(toastId);
      if (data) { setCouponData(data); toast.success(`تم تطبيق كوبون: ${data.code}`); }
      else { setCouponData(null); toast.error('كود غير صالح'); }
    } catch { toast.dismiss(toastId); setCouponData(null); toast.error('خطأ'); }
  };

  const onSubmit = async (data) => {
    try {
      const cleanPhone = normalizePhone(data.phone);
      if (Number(data.a5Qty) > 0 && !(Number(settings.a5_price) > 0)) {
        throw new Error('حدد سعر طباعة A5 في الإعدادات أولاً');
      }
      if (usePoints) {
        if (pointsUsedCount < rewardRules.minimumRedemptionPoints) {
          throw new Error(`الحد الأدنى للاستبدال ${rewardRules.minimumRedemptionPoints.toLocaleString()} نقطة`);
        }
        if (pointsUsedCount > rewardRedemptionLimit.maximumPoints) {
          throw new Error(`الحد الأعلى لهذا الطلب ${rewardRedemptionLimit.maximumPoints.toLocaleString()} نقطة`);
        }
      }

      const cleanData = {
        customer_name: data.customerName,
        phone: cleanPhone,
        delivery_date: data.deliveryDate,
        source: data.source,
        source_other: data.sourceOther,
        a4_qty: Number(data.a4Qty) || 0,
        a5_qty: Number(data.a5Qty) || 0,
        photo_4x6_qty: Number(data.photo4x6Qty) || 0,
        album_qty: 0,
        album_price: 0,
        delivery_fee: Number(data.deliveryFee) || 0,
        financial_schema_version: 2,
        direct_discount_amount: directDiscountValue,
        coupon_discount_amount: couponDiscountValue,
        coupon_code: couponData?.code || null,
        friendship_code: data.friendshipCode?.trim() || null,
        package_discount_amount: packageDiscountValue,
        points_used_amount: pointsDiscountValue,
        reward_points_used: pointsUsedCount,
        photo_4x6_unit_price: Number(active4x6Price) || 0,
        a4_unit_price: Number(settings.a4_price) || 0,
        a5_unit_price: Number(data.a5Qty) > 0 ? Number(settings.a5_price) : null,
        manual_discount: directDiscountValue + couponDiscountValue + packageDiscountValue,
        subtotal: subtotal,
        total_amount: total,
        deposit: Number(data.deposit) || 0,
        wallet_used: pointsDiscountValue,
        notes: data.notes
          + (couponData ? ` | كوبون: ${couponData.code}` : '')
          + (isDynamicApplied ? ` | تسعير ذكي` : '')
          + (pointsDiscountValue > 0 ? ` | دفع بالنقاط: ${pointsUsedCount} نقطة (${pointsDiscountValue.toFixed(2)} ريال)` : '')
          + (packageDiscountValue > 0 ? ` | خصم باقات: ${packageDiscountValue.toFixed(2)} ريال` : ''),
        status: 'new',
        payment_status: remaining <= 0.5 ? 'paid' : 'unpaid'
      };

      const { data: orderResult, error } = await supabase.from('orders').insert(cleanData).select().single();
      if (error) throw error;

      const customerNickname = String(data.customerNickname || '').trim().slice(0, 80);
      if (customerNickname && orderResult.customer_id) {
        const { error: nicknameError } = await supabase
          .from('customers')
          .update({ nickname: customerNickname })
          .eq('id', orderResult.customer_id);
        if (nicknameError) {
          console.error('Customer nickname update failed:', nicknameError);
          toast.error('تم حفظ الطلب، وتعذر حفظ الاسم التعريفي');
        }
      }

      // تحديث المحفظة
      if (cleanPhone && (pointsDiscountValue > 0 || packageDiscountValue > 0)) {
        let currentWallet = wallet;
        let currentWalletId = walletId;

        if (wallet?.isNew || !wallet) {
          // نبحث بكل أشكال الرقم
          let cleanDigits = cleanPhone.replace(/\D/g, '');
          if (cleanDigits.startsWith('966')) cleanDigits = cleanDigits.slice(3);
          if (cleanDigits.startsWith('0')) cleanDigits = cleanDigits.slice(1);
          const cleanWithZero = cleanDigits.length === 9 ? '0' + cleanDigits : cleanDigits;

          const { data: foundWallets } = await supabase.from('wallets').select('*')
            .in('phone', [cleanWithZero, cleanDigits, '966' + cleanDigits, '+966' + cleanDigits]);

          if (foundWallets && foundWallets.length > 0) {
            currentWallet = foundWallets[0];
            currentWalletId = foundWallets[0].id;
          } else {
            const { data: newWallet } = await supabase.from('wallets')
              .insert([{ phone: cleanWithZero, points_balance: 0, reward_points_balance: 0, total_spent: 0 }]).select().single();
            currentWallet = newWallet;
            currentWalletId = newWallet?.id;
          }
        }

        if (currentWallet && currentWalletId) {
          // خصم رصيد النقاط
          if (pointsDiscountValue > 0) {
            const { error: rewardError } = await supabase.rpc('set_reward_points_redemption', {
              p_wallet_id: currentWalletId,
              p_source_type: 'print_order',
              p_source_id: orderResult.id,
              p_requested_points: pointsUsedCount,
              p_order_value: total,
            });
            if (rewardError) throw rewardError;
          }

          // خصم رصيد الباقات (يُسجّل كـ package_redeem)
          if (packageDiscountValue > 0) {
            await supabase.from('wallet_transactions').insert({
              wallet_id: currentWalletId, order_id: orderResult.id,
              type: 'package_redeem', points: 0, amount_value: packageDiscountValue
            });
            // لا نغيّر points_balance عند خصم الباقات
          }
        }
      }

      // تحديث المخزون
      const updates = [];
      if (cleanData.a4_qty > 0) {
        const item = inventory.find(i => i.item_name === 'ورق A4');
        if (item) updates.push(supabase.from('inventory').update({ quantity: item.quantity - cleanData.a4_qty }).eq('id', item.id));
      }
      if (cleanData.photo_4x6_qty > 0) {
        const item = inventory.find(i => i.item_name === 'ورق 4x6');
        if (item) updates.push(supabase.from('inventory').update({ quantity: item.quantity - cleanData.photo_4x6_qty }).eq('id', item.id));
      }
      if (updates.length > 0) await Promise.all(updates);

      toast.success(`تم إنشاء الطلب بنجاح ✅`);
      navigate('/app/orders');
    } catch (error) {
      const message = String(error?.message || '');
      const friendshipMessages = {
        invalid_friendship_code: 'كود الصداقة يجب أن يتكون من 4 أرقام.',
        friendship_code_not_found: 'كود الصداقة غير موجود.',
        friendship_self_referral_not_allowed: 'لا يمكن للعميل استخدام كود الصداقة الخاص به.',
        friendship_customer_not_new: 'كود الصداقة متاح للعملاء الجدد فقط.',
        friendship_program_disabled: 'برنامج كود الصداقة متوقف حالياً.',
      };
      const code = Object.keys(friendshipMessages).find((key) => message.includes(key));
      toast.error(code ? friendshipMessages[code] : `خطأ: ${message}`);
    }
  };

  if (loadingSettings) return <div className="p-10 text-center flex justify-center gap-2"><Loader2 className="animate-spin" /> جاري التحميل...</div>;

  return (
    <div className="w-full max-w-none space-y-6" onClick={() => setShowSuggestions(null)}>

      {lowStockItems.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 animate-pulse">
          <AlertTriangle className="text-amber-600 shrink-0" />
          <div>
            <h4 className="font-bold text-amber-800">تنبيه مخزون منخفض!</h4>
            <ul className="text-sm text-amber-700 mt-1 list-disc list-inside">
              {lowStockItems.map(item => (
                <li key={item.id}>مخزون <b>{item.item_name}</b> متبقي منها <b>{item.quantity}</b> فقط</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">طلب جديد</h1>
          <p className="text-sm text-slate-500 mt-1 flex flex-wrap items-center gap-2">
            الأسعار: <span className="bg-slate-100 px-2 rounded">A4 = {settings.a4_price}</span>
            <span className="bg-slate-100 px-2 rounded">A5 = {Number(settings.a5_price) > 0 ? settings.a5_price : 'غير محدد'}</span>
            {isDynamicApplied ?
              <span className="bg-[#E8B4BC]/15 text-[#262626] px-2 rounded font-bold flex items-center gap-1"><Sparkles size={12} /> 4×6 = {active4x6Price}</span> :
              <span className="bg-slate-100 px-2 rounded">4×6 = {settings.photo_4x6_price}</span>
            }
          </p>
        </div>
        <button type="button" onClick={() => navigate('/app/orders')} className="px-4 py-2 bg-white border rounded-xl hover:bg-slate-50">إلغاء</button>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5 lg:gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8 space-y-6 min-w-0">

          {/* بيانات العميل */}
          <div className="bg-white rounded-2xl border p-6 shadow-sm">
            <div className="flex justify-between items-start mb-6">
              <h3 className="font-bold text-slate-800">بيانات العميل</h3>
              {/* بادجات الأرصدة - تظهر حتى للعميل الجديد إذا كان له رصيد */}
              {wallet && (packageBalance > 0 || (walletRewardPoints > 0 && !wallet.isNew)) && (
                <div className="flex items-center gap-2 flex-wrap">
                  {!wallet.isNew && walletRewardPoints > 0 && (
                    <div className="bg-gradient-to-r from-violet-500 to-violet-400 text-white px-3 py-1.5 rounded-xl shadow-md flex items-center gap-2 animate-in zoom-in">
                      <Coins size={14} className="text-white/80" />
                      <div>
                        <div className="text-[9px] text-white/70 font-bold uppercase leading-none">النقاط</div>
                        <div className="text-sm font-black leading-none mt-0.5">{walletRewardPoints.toLocaleString()}</div>
                        <div className="text-[8px] text-white/70 mt-1">{pointsToRewardValue(walletRewardPoints, rewardRules).toFixed(2)} ريال</div>
                      </div>
                    </div>
                  )}
                  {packageBalance > 0 && (
                    <div className="bg-gradient-to-r from-amber-500 to-amber-400 text-white px-3 py-1.5 rounded-xl shadow-md flex items-center gap-2 animate-in zoom-in">
                      <Package size={14} className="text-white/80" />
                      <div>
                        <div className="text-[9px] text-white/70 font-bold uppercase leading-none">الباقات</div>
                        <div className="text-sm font-black leading-none mt-0.5">{packageBalance.toFixed(2)}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className={`grid gap-4 ${friendshipEligibility?.eligible ? 'md:grid-cols-4' : 'md:grid-cols-3'}`} ref={suggestionsRef}>
              {/* ── اسم العميل ── */}
              <div className="relative">
                <div className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-[#E8B4BC]/15 rounded-xl flex items-center justify-center pointer-events-none">
                  <User size={16} className="text-[#E8B4BC]" />
                </div>
                <input
                  {...register('customerName', { required: 'مطلوب' })}
                  className="w-full pr-14 pl-4 py-3.5 bg-[#FAF9F7] border-2 border-transparent rounded-2xl text-sm font-bold placeholder-slate-300 outline-none focus:border-[#E8B4BC] focus:bg-white transition-all"
                  placeholder="اسم العميل *"
                  autoComplete="off"
                  onFocus={() => setShowSuggestions('name')}
                  onClick={(e) => { e.stopPropagation(); setShowSuggestions('name'); }}
                />
                {errors.customerName && (
                  <p className="text-xs text-red-500 mt-1 pr-1">{errors.customerName.message}</p>
                )}
                {showSuggestions === 'name' && filteredSuggestions.length > 0 && (
                  <div className="absolute z-50 w-full bg-white border border-slate-200 rounded-xl shadow-lg mt-1 max-h-48 overflow-y-auto animate-in fade-in slide-in-from-top-2">
                    {filteredSuggestions.map((c, idx) => (
                      <button key={idx} type="button" onClick={() => selectCustomer(c)}
                        className="w-full text-right px-4 py-3 hover:bg-[#E8B4BC]/10 transition-colors border-b border-slate-50 last:border-0 flex justify-between items-center group">
                        <span className="min-w-0"><span className="block truncate font-bold text-sm">{c.name}</span>{c.nickname && <span className="block truncate text-[11px] text-[#C6A56B]">{c.nickname}</span>}</span>
                        <span className="text-xs text-slate-400 group-hover:text-[#E8B4BC] dir-ltr">{c.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* ── الاسم التعريفي الداخلي ── */}
              <div className="relative">
                <div className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-[#C6A56B]/12 rounded-xl flex items-center justify-center pointer-events-none">
                  <Tag size={16} className="text-[#C6A56B]" />
                </div>
                <input
                  {...register('customerNickname', { maxLength: { value: 80, message: 'الحد الأقصى 80 حرفًا' } })}
                  className="w-full pr-14 pl-4 py-3.5 bg-[#FAF9F7] border-2 border-transparent rounded-2xl text-sm font-bold placeholder-slate-300 outline-none focus:border-[#C6A56B] focus:bg-white transition-all"
                  placeholder="الاسم التعريفي (اختياري)"
                  autoComplete="off"
                />
                {errors.customerNickname && (
                  <p className="text-xs text-red-500 mt-1 pr-1">{errors.customerNickname.message}</p>
                )}
              </div>

              {/* ── رقم الجوال ── */}
              <div className="relative">
                <div className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-slate-100 rounded-xl flex items-center justify-center pointer-events-none">
                  {checkingLoyalty
                    ? <Loader2 size={16} className="animate-spin text-slate-400" />
                    : <Phone size={16} className="text-slate-400" />}
                </div>
                <input
                  {...register('phone')}
                  className="w-full pr-14 pl-4 py-3.5 bg-[#FAF9F7] border-2 border-transparent rounded-2xl text-sm font-mono dir-ltr text-right placeholder-slate-300 outline-none focus:border-[#E8B4BC] focus:bg-white transition-all"
                  placeholder="05xxxxxxxx"
                  autoComplete="off"
                  onFocus={() => setShowSuggestions('phone')}
                  onClick={(e) => { e.stopPropagation(); setShowSuggestions('phone'); }}
                />
                {showSuggestions === 'phone' && filteredSuggestions.length > 0 && (
                  <div className="absolute z-50 w-full bg-white border border-slate-200 rounded-xl shadow-lg mt-1 max-h-48 overflow-y-auto animate-in fade-in slide-in-from-top-2">
                    {filteredSuggestions.map((c, idx) => (
                      <button key={idx} type="button" onClick={() => selectCustomer(c)}
                        className="w-full text-right px-4 py-3 hover:bg-[#E8B4BC]/10 transition-colors border-b border-slate-50 last:border-0 flex justify-between items-center group">
                        <span className="font-bold text-sm dir-ltr">{c.phone}</span>
                        <span className="text-xs text-slate-400 group-hover:text-[#E8B4BC]">{c.nickname ? `${c.name} · ${c.nickname}` : c.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {friendshipEligibility?.eligible && (
                <div className="relative animate-in fade-in slide-in-from-bottom-2">
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-[#C6A56B]/15 rounded-xl flex items-center justify-center pointer-events-none">
                    <Gift size={16} className="text-[#C6A56B]" />
                  </div>
                  <input
                    {...register('friendshipCode', {
                      pattern: {
                        value: /^\d{4}$/,
                        message: 'الكود يتكون من 4 أرقام',
                      },
                    })}
                    inputMode="numeric"
                    maxLength={4}
                    className="w-full pr-14 pl-4 py-3.5 bg-[#C6A56B]/5 border-2 border-[#C6A56B]/20 rounded-2xl text-sm font-black tracking-widest placeholder-[#C6A56B]/45 outline-none focus:border-[#C6A56B] focus:bg-white transition-all"
                    placeholder="كود الصداقة (اختياري)"
                    autoComplete="off"
                    onFocus={() => setShowSuggestions('friendship')}
                    onClick={(event) => {
                      event.stopPropagation();
                      setShowSuggestions('friendship');
                    }}
                  />
                  {showSuggestions === 'friendship' && friendshipCodeQuery && (
                    <div className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-[#C6A56B]/20 bg-white shadow-xl animate-in fade-in slide-in-from-top-2">
                      {matchingFriendshipOwners.length > 0 ? matchingFriendshipOwners.map((owner) => (
                        <button
                          key={owner.code}
                          type="button"
                          onClick={() => {
                            setValue('friendshipCode', owner.code, { shouldValidate: true });
                            setShowSuggestions(null);
                            toast.success(`تم اختيار كود ${owner.name}`);
                          }}
                          className="flex w-full items-center justify-between gap-3 border-b border-[#C6A56B]/10 px-4 py-3 text-right transition-colors last:border-0 hover:bg-[#C6A56B]/10"
                        >
                          <span className="min-w-0 truncate text-xs font-black text-[#262626]">
                            {owner.name}
                          </span>
                          <span className="shrink-0 rounded-lg bg-[#C6A56B]/10 px-2.5 py-1 font-mono text-sm font-black tracking-wider text-[#9E7D35]" dir="ltr">
                            {owner.code}
                          </span>
                        </button>
                      )) : (
                        <p className="px-4 py-3 text-xs font-bold text-red-500">
                          لا يوجد رقم اشتراك يبدأ بهذه الأرقام.
                        </p>
                      )}
                    </div>
                  )}
                  {errors.friendshipCode ? (
                    <p className="text-xs text-red-500 mt-1 pr-1">{errors.friendshipCode.message}</p>
                  ) : selectedFriendshipOwner ? (
                    <p className="mt-1 flex items-center gap-1 pr-1 text-[10px] font-black text-emerald-600">
                      <Gift size={11} /> صاحبة الكود: {selectedFriendshipOwner.name}
                    </p>
                  ) : (
                    <p className="mt-1 pr-1 text-[10px] font-bold text-[#C6A56B]">
                      عميل جديد مؤهل. استخدمي كوبون WELCOME لخصم 5%.
                    </p>
                  )}
                </div>
              )}
            </div>
            {checkingFriendship && /^05\d{8}$/.test(normalizePhone(phoneWatcher)) && (
              <p className="mt-3 flex items-center gap-2 text-[11px] text-[#666666]">
                <Loader2 size={12} className="animate-spin" /> جارٍ التحقق من أهلية كود الصداقة...
              </p>
            )}
            {!checkingFriendship && friendshipEligibility?.reason === 'existing_customer' && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#C6A56B]/20 bg-[#C6A56B]/5 px-3 py-2.5 text-[11px] font-bold text-[#666666]">
                <Info size={14} className="mt-0.5 shrink-0 text-[#C6A56B]" />
                <span>
                  هذا الرقم مسجل سابقاً في بيانات العملاء، لذلك لا يظهر حقل كود الصداقة. المكافأة متاحة للعميل الجديد فقط.
                </span>
              </div>
            )}
            {!checkingFriendship && friendshipEligibility && !friendshipEligibility.eligible
              && friendshipEligibility.reason !== 'existing_customer' && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-[#FAF9F7] px-3 py-2.5 text-[11px] font-bold text-[#666666]">
                <Info size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <span>كود الصداقة غير متاح لهذا الرقم وفق شروط البرنامج.</span>
              </div>
            )}
            {friendshipCheckError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] font-bold text-red-700">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>{friendshipCheckError}</span>
              </div>
            )}
          </div>

          {/* تفاصيل الصور */}
          <div className="bg-white rounded-2xl border p-6 shadow-sm">
            <h3 className="font-bold text-slate-800 mb-6 flex items-center gap-2"><Tag className="text-[#E8B4BC]" /> تفاصيل الصور</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-6">
              <div className="space-y-2">
                <label className="text-sm font-bold text-[#262626] block text-center flex items-center justify-center gap-2">
                  عدد 4×6 {isDynamicApplied && <Sparkles size={14} className="text-amber-400 animate-pulse" />}
                </label>
                <input type="number" min="0" step="1" {...register('photo4x6Qty', {
                  validate: value => !value || (Number.isInteger(Number(value)) && Number(value) >= 0) || 'أدخل عدداً صحيحاً غير سالب',
                })}
                  className={`w-full bg-white border-2 rounded-2xl px-2 py-4 text-center font-black text-3xl shadow-sm outline-none focus:ring-4 placeholder-[#E8B4BC]/30 ${isDynamicApplied ? 'border-[#C6A56B] text-[#C6A56B] focus:ring-[#C6A56B]/20' : 'border-[#E8B4BC] text-[#262626] focus:ring-[#E8B4BC]/20'}`}
                  placeholder="0" />
                <div className="text-center text-[10px] text-slate-400 font-medium mt-1">مخزون: {inventory.find(i => i.item_name === 'ورق 4x6')?.quantity || '-'}</div>
              </div>
              <div className="space-y-2">
                <label htmlFor="a5Qty" className="text-sm font-bold text-[#262626] block text-center">عدد A5</label>
                <input id="a5Qty" type="number" min="0" step="1" {...register('a5Qty', {
                  validate: value => !value || (Number.isInteger(Number(value)) && Number(value) >= 0) || 'أدخل عدداً صحيحاً غير سالب',
                })}
                  className="w-full bg-white border-2 border-[#262626]/25 rounded-2xl px-2 py-4 text-center font-black text-3xl text-[#262626] shadow-sm outline-none focus:ring-4 focus:ring-[#C6A56B]/20"
                  placeholder="0" />
                {errors.a5Qty && <p className="text-xs text-red-600">{errors.a5Qty.message}</p>}
                <div className="text-center text-[10px] text-slate-400 font-medium mt-1">مخزون: {inventory.find(i => i.item_name === 'ورق A5')?.quantity ?? '-'}</div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-bold text-[#262626] block text-center">عدد A4</label>
                <input type="number" min="0" step="1" {...register('a4Qty', {
                  validate: value => !value || (Number.isInteger(Number(value)) && Number(value) >= 0) || 'أدخل عدداً صحيحاً غير سالب',
                })}
                  className="w-full bg-white border-2 border-[#C6A56B] rounded-2xl px-2 py-4 text-center font-black text-3xl text-[#C6A56B] shadow-sm outline-none focus:ring-4 focus:ring-[#C6A56B]/20 placeholder-[#C6A56B]/40"
                  placeholder="0" />
                <div className="text-center text-[10px] text-slate-400 font-medium mt-1">مخزون: {inventory.find(i => i.item_name === 'ورق A4')?.quantity || '-'}</div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-bold text-[#C6A56B]">ملاحظات إضافية</label>
              <textarea {...register('notes')} rows="4"
                className="w-full bg-[#FAF9F7] border-2 border-[#C6A56B]/30 rounded-2xl px-4 py-3 text-sm text-[#262626] placeholder-[#262626]/40 focus:bg-white focus:border-[#C6A56B] focus:ring-4 focus:ring-[#C6A56B]/20 outline-none resize-none transition-all"
                placeholder="اكتب ملاحظاتك هنا..." />
            </div>
          </div>
        </div>

        {/* ملخص الدفع */}
        <div className="xl:col-span-4 space-y-4 min-w-0">
          <div className="bg-white text-[#262626] rounded-2xl p-6 shadow-lg border border-[#E8B4BC]/20 sticky top-6">
            <h3 className="text-lg font-bold mb-4">ملخص الدفع</h3>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-[#666666]">
                <span>صور (A4 + A5 + 4x6)</span>
                <span>{subtotal.toFixed(2)}</span>
              </div>

              <div className="flex justify-between items-center text-[#666666] pt-2">
                <span>تكاليف إضافية</span>
                <input type="number" min="0" {...register('deliveryFee')} className="w-20 bg-white border border-[#E8B4BC]/30 rounded-lg px-2 py-1 text-right text-[#262626] focus:border-[#E8B4BC] outline-none" />
              </div>

              <div className="flex justify-between items-center text-red-600 pt-2">
                <span className="flex items-center gap-1"><MinusCircle size={14} /> خصم إضافي</span>
                <input type="number" min="0" {...register('manualDiscount')} className="w-20 bg-[#FAF9F7] border border-red-200 rounded-lg px-2 py-1 text-right text-red-600 focus:border-red-400 outline-none placeholder-red-300" placeholder="0" />
              </div>

              {/* كوبون */}
              <div className="py-2 border-y border-[#E8B4BC]/20 my-2">
                <div className="flex gap-2 items-center mb-2">
                  <Tag size={14} className="text-[#E8B4BC]" /> <span className="text-xs text-[#666666]">كود خصم</span>
                </div>
                <div className="flex gap-2">
                  <select
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/30 rounded-lg px-3 py-1.5 text-[#262626] text-sm outline-none focus:border-[#E8B4BC] appearance-none"
                  >
                    <option value="">اختر كود الخصم...</option>
                    {activeCoupons.map((coupon) => (
                      <option key={coupon.id} value={coupon.code}>
                        {coupon.code} - (خصم: {coupon.discount_amount}{coupon.discount_type === 'percent' ? '%' : ' ر.س'})
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={checkCoupon} className="bg-[#E8B4BC] hover:bg-[#C6A56B] text-white px-3 py-1 rounded-lg text-sm">تحقق</button>
                </div>
              </div>

              {/* خيار رصيد الباقات */}
              {packageBalance > 0 && (
                <div className={`rounded-xl border transition-all overflow-hidden ${usePackage ? 'border-amber-300' : 'border-[#E8B4BC]/20'}`}>
                  {/* رأس الخيار */}
                  <button type="button" onClick={toggleUsePackage}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-right transition-colors ${usePackage ? 'bg-amber-50' : 'bg-[#FAF9F7] hover:bg-amber-50/50'}`}>
                    <div className="flex items-center gap-2">
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${usePackage ? 'bg-amber-500 border-amber-500' : 'border-amber-300'}`}>
                        {usePackage && <div className="w-2 h-2 bg-white rounded-full" />}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-amber-800 flex items-center gap-1">
                          <Package size={11} /> خصم من رصيد الباقات
                        </span>
                        <span className="text-[10px] text-amber-600/70 block">المتاح: {packageBalance.toFixed(2)} <RiyalSign /></span>
                      </div>
                    </div>
                    {usePackage && (
                      <span className="text-amber-700 font-black text-sm bg-amber-100 px-2 py-0.5 rounded-lg">
                        -{packageDiscountValue.toFixed(2)} <RiyalSign />
                      </span>
                    )}
                  </button>
                  {/* حقل المبلغ الجزئي */}
                  {usePackage && (
                    <div className="bg-amber-50/50 border-t border-amber-200/50 px-3 py-2 flex items-center gap-3">
                      <span className="text-[11px] text-amber-700 shrink-0">المبلغ:</span>
                      <input
                        type="number" min="0.01" max={packageBalance} step="0.01"
                        value={packageAmountInput}
                        onChange={e => setPackageAmountInput(e.target.value)}
                        className="flex-1 text-center border border-amber-300 rounded-lg px-2 py-1.5 text-sm font-bold text-amber-700 bg-white outline-none focus:ring-2 ring-amber-300/40"
                      />
                      <button type="button" onClick={() => setPackageAmountInput(Math.min(packageBalance, Math.max(0, baseAfterCoupon)).toFixed(2))}
                        className="text-[10px] text-amber-600 bg-amber-100 hover:bg-amber-200 px-2 py-1 rounded-lg shrink-0 transition-colors">
                        الكل
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* الدفع من رصيد النقاط */}
              {wallet && !wallet.isNew && walletRewardPoints > 0 && (
                <div className={`rounded-xl border transition-all overflow-hidden ${usePoints ? 'border-violet-300' : 'border-[#E8B4BC]/20'}`}>
                  <button type="button" onClick={toggleUsePoints} disabled={!rewardRedemptionLimit.canRedeem}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-right transition-colors ${!rewardRedemptionLimit.canRedeem ? 'cursor-not-allowed opacity-60' : ''} ${usePoints ? 'bg-violet-50' : 'bg-[#FAF9F7] hover:bg-violet-50/50'}`}>
                    <div className="flex items-center gap-2">
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${usePoints ? 'bg-violet-500 border-violet-500' : 'border-violet-300'}`}>
                        {usePoints && <div className="w-2 h-2 bg-white rounded-full" />}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-violet-800 flex items-center gap-1">
                          <Coins size={11} /> الدفع من رصيد النقاط
                        </span>
                        <span className="text-[10px] text-violet-600/70 block">
                          المتاح: {walletRewardPoints.toLocaleString()} نقطة = {pointsToRewardValue(walletRewardPoints, rewardRules).toFixed(2)} <RiyalSign />
                        </span>
                        {!rewardRedemptionLimit.canRedeem && (
                          <span className="text-[9px] text-violet-500/70 block">يبدأ الاستخدام من {rewardRules.minimumRedemptionPoints.toLocaleString()} نقطة</span>
                        )}
                      </div>
                    </div>
                    {usePoints && (
                      <span className="text-violet-700 font-black text-sm bg-violet-100 px-2 py-0.5 rounded-lg">
                        -{pointsUsedCount.toLocaleString()} نقطة
                      </span>
                    )}
                  </button>
                  {usePoints && (
                    <div className="bg-violet-50/50 border-t border-violet-200/50 px-3 py-2 flex items-center gap-3">
                      <span className="text-[11px] text-violet-700 shrink-0">النقاط:</span>
                      <input
                        type="number" min={rewardRules.minimumRedemptionPoints} max={rewardRedemptionLimit.maximumPoints} step="1"
                        value={pointsAmountInput}
                        onChange={e => setPointsAmountInput(e.target.value.replace(/\D/g, ''))}
                        className="flex-1 text-center border border-violet-300 rounded-lg px-2 py-1.5 text-sm font-bold text-violet-700 bg-white outline-none focus:ring-2 ring-violet-300/40"
                      />
                      <button type="button" onClick={() => setPointsAmountInput(String(rewardRedemptionLimit.maximumPoints))}
                        className="text-[10px] text-violet-600 bg-violet-100 hover:bg-violet-200 px-2 py-1 rounded-lg shrink-0 transition-colors">
                        الكل
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* خصم الكوبون */}
              {couponDiscountValue > 0 && (
                <div className="flex justify-between text-[#E8B4BC] font-bold animate-pulse">
                  <span className="flex items-center gap-1">{couponData?.discount_type === 'percent' && <Percent size={12} />} خصم الكوبون</span>
                  <span>- {couponDiscountValue.toFixed(2)}</span>
                </div>
              )}

              <div className="pt-2 border-t border-[#E8B4BC]/20 flex justify-between text-lg font-bold text-[#262626]">
                <span>قيمة الطلب بعد الخصومات</span><span>{total.toFixed(2)} <RiyalSign /></span>
              </div>
              {pointsDiscountValue > 0 && (
                <div className="flex justify-between text-violet-700 font-bold">
                  <span>مدفوع بالنقاط ({pointsUsedCount.toLocaleString()} نقطة)</span>
                  <span>- {pointsDiscountValue.toFixed(2)} <RiyalSign /></span>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-[#E8B4BC]/20">
              <label className="block text-xs text-[#666666] mb-1">العربون المدفوع</label>
              <input type="number" min="0" {...register('deposit')}
                className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/30 rounded-xl px-4 py-2.5 text-[#262626] focus:border-[#E8B4BC] font-bold text-lg outline-none" />
            </div>

            <div className="mt-4 flex justify-between items-center bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl p-3">
              <span className="text-sm text-[#666666]">المتبقي</span>
              <span className={`text-xl font-bold ${remaining > 0 ? 'text-red-500' : 'text-[#C6A56B]'}`}>{remaining.toFixed(2)}</span>
            </div>

            <button type="submit" disabled={isSubmitting}
              className="mt-6 w-full py-3 rounded-xl bg-gradient-to-r from-[#E8B4BC] to-[#C6A56B] text-white font-bold transition-all hover:opacity-95 disabled:opacity-50">
              {isSubmitting ? 'جاري الحفظ...' : 'حفظ'}
            </button>
          </div>
        </div>
      </form>

      <style>{`.input-field { @apply w-full rounded-xl border border-[#E8B4BC]/30 px-4 py-2.5 text-sm text-[#262626] bg-[#FAF9F7] focus:ring-2 focus:ring-[#E8B4BC]/40 outline-none; }`}</style>
    </div>
  );
}
