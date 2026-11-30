// src/pages/Dashboard.jsx
import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Link } from 'react-router-dom';
import { 
  ShoppingBag, Loader2, TrendingDown, Activity,
  TrendingUp, ChevronRight, Calendar, MessageCircle, Wallet
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend
} from 'recharts';
import RiyalSign from '../components/RiyalSign';
import { getTotalRewardPoints, getTotalRewardValue } from '../utils/walletBalances';
import { normalizeRewardRules } from '../utils/rewardPoints';
import { buildPaymentReminderWhatsAppUrl, normalizePhoneKey } from '../utils/paymentReminderWhatsApp';
import { calculateFinancialSummary } from '../utils/financialSummary';

export default function Dashboard() {
  const [stats, setStats] = useState({
    totalOrders: 0,
    totalRevenue: 0,
    totalCashReceived: 0,
    totalDebt: 0,
    totalExpenses: 0,
    deliveredDebt: 0,
    pendingOrders: 0,
    newOrders: 0,
    lateOrders: 0,
  });
  const [chartData, setChartData] = useState([]);
  const [recentNewOrders, setRecentNewOrders] = useState([]);
  
  // حالة جديدة للمديونيات المستحقة (تم التسليم)
  const [unpaidDelivered, setUnpaidDelivered] = useState([]); 
  
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchStats() {
      try {
        const today = new Date().toISOString().slice(0, 10);

        // 1. جلب الطلبات
        const { data: orders, error: ordersError } = await supabase
          .from('orders')
          .select('*')
          .order('created_at', { ascending: false });
        
        if (ordersError) throw ordersError;

        // 2. جلب المصروفات
        const { data: expenses, error: expensesError } = await supabase
          .from('expenses')
          .select('*');

        if (expensesError) throw expensesError;

        // 2b. جلب المدفوعات لحساب الإيرادات اليومية في الرسم البياني
        const { data: payments } = await supabase
          .from('order_payments')
          .select('payment_date, amount');

        // 3. جلب رصيد المحافظ
        const { data: wallets, error: walletsError } = await supabase
          .from('wallets')
          .select('id, phone, points_balance, reward_points_balance, subscription_code')
          .order('id', { ascending: true }); // الأحدث (id أعلى) يفوز عند التكرار

        const { data: rewardSettings } = await supabase
          .from('settings')
          .select('reward_program_enabled, reward_point_value')
          .eq('id', 1)
          .maybeSingle();

        // 3b. جلب طلبات المتجر لدمجها في الإجماليات
        const { data: storeOrders } = await supabase
          .from('store_orders')
          .select('total_amount, amount_paid, points_used_amount');

        let storeSalesAmount = 0, storePaidAmount = 0, storeDebtAmount = 0;
        (storeOrders || []).forEach(order => {
          const total = Number(order.total_amount || 0);
          const paid  = Number(order.amount_paid  || 0);
          const pointsPaid = Number(order.points_used_amount || 0);
          storeSalesAmount += total;
          storePaidAmount  += paid;
          storeDebtAmount  += Math.max(0, total - paid - pointsPaid);
        });

        // 4. جلب معاملات الباقات لحساب رصيد الباقات بشكل منفصل
        const { data: packageTransactions, error: transactionsError } = await supabase
          .from('wallet_transactions')
          .select('*')
          .in('type', ['package_charge', 'package_add', 'package_redeem']);

        if (walletsError) throw walletsError;
        if (transactionsError) throw transactionsError;

        // --- الحسابات العامة ---
        const totalOrders = orders.length;
        const totalRevenue = orders.reduce((acc, order) => acc + (order.total_amount || 0), 0);

        // ✅ النقد الفعلي = deposit مسقوف بـ (total - wallet_used)
        // يمنع احتساب مبالغ النقاط ضمن الإيرادات النقدية في حال سُجّل الدفع قبل تطبيق النقاط
        const totalCashReceived = orders.reduce((acc, order) => {
          const dep    = Number(order.deposit     || 0);
          const wallet = Number(order.wallet_used || 0);
          const total  = Number(order.total_amount|| 0);
          // أقصى نقد ممكن = total − wallet (ما تبقى بعد حسم النقاط)
          const realCash = Math.min(dep, Math.max(0, total - wallet));
          return acc + realCash;
        }, 0);
        // ✅ المديونيات الفعلية: المتبقي الإيجابي فقط (لا نطرح الحالات السالبة "الدفع الزائد")
        const totalDebt = orders
          .filter(o => ((o.total_amount || 0) - (o.deposit || 0) - Number(o.wallet_used || 0)) > 0.5)
          .reduce((sum, o) => sum + ((o.total_amount || 0) - (o.deposit || 0) - Number(o.wallet_used || 0)), 0);
        const totalExpenses = expenses.reduce((acc, exp) => acc + (exp.amount || 0), 0);

        // رصيد واحد لكل جوال، مع تجاهل المحافظ الإدارية والمحافظ القديمة المكررة.
        const rewardRules = normalizeRewardRules(rewardSettings || {});
        const totalPointsBalance = getTotalRewardPoints(wallets || [], rewardRules);
        const totalWalletBalance = getTotalRewardValue(wallets || [], rewardRules);
        const packagesCreditsAdded = (packageTransactions || [])
          .filter(pt => pt.type === 'package_charge' || pt.type === 'package_add')
          .reduce((acc, pt) => acc + Number(pt.points || 0), 0);
        const packagesRedeemed = (packageTransactions || [])
          .filter(pt => pt.type === 'package_redeem')
          .reduce((acc, pt) => acc + Number(pt.amount_value || 0), 0);
        const packagesTotal = Math.max(0, packagesCreditsAdded - packagesRedeemed);
        const totalPackageBalance = packagesTotal;
        
        const pendingOrders = orders.filter(o => o.status === 'printing' || o.status === 'new').length;
        const newOrdersCount = orders.filter(o => o.status === 'new').length;
        const lateOrders = orders.filter(o => 
          o.delivery_date && 
          o.delivery_date < today && 
          o.status !== 'delivered'
        ).length;

        const recentNew = orders.filter(o => o.status === 'new').slice(0, 5);

        // --- فلترة المديونيات المستحقة (تم التسليم + باقي مبلغ) ---
        const subscriptionsByPhone = new Map();
        (wallets || []).forEach((wallet) => {
          const phoneKey = normalizePhoneKey(wallet.phone);
          if (phoneKey && wallet.subscription_code) subscriptionsByPhone.set(phoneKey, wallet.subscription_code);
        });
        const debts = orders
          .filter(o =>
            o.status === 'delivered' &&
            (o.total_amount - (o.deposit || 0) - Number(o.wallet_used || 0)) > 0.5
          )
          .map((order) => ({
            ...order,
            subscription_code: subscriptionsByPhone.get(normalizePhoneKey(order.phone)) || '',
          }));

        const financialSummary = calculateFinancialSummary({
          payments,
          orders,
          storeOrders,
          expenses,
          packageTransactions,
        });

        setStats({
          totalOrders, totalExpenses,
          totalRevenue:      totalRevenue      + storeSalesAmount,
          totalCashReceived: financialSummary.collectedIncome,
          totalDebt:         financialSummary.totalDebt,
          deliveredDebt:     financialSummary.deliveredPrintDebt,
          totalWalletBalance, totalPointsBalance, totalPackageBalance, packagesTotal,
          pendingOrders, newOrders: newOrdersCount, lateOrders,
        });
        setRecentNewOrders(recentNew);
        setUnpaidDelivered(debts); // حفظ القائمة

        // --- تجهيز بيانات الرسم البياني ---
        const last7Days = [...Array(7)].map((_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - i);
          return d.toISOString().slice(0, 10);
        }).reverse();

        const combinedChartData = last7Days.map(date => {
          const dayRevenue = (payments || [])
            .filter(p => p.payment_date && p.payment_date.startsWith(date))
            .reduce((acc, p) => acc + Number(p.amount || 0), 0);

          const dayExpenses = (expenses || [])
            .filter(e => {
              const expDate = e.date || e.created_at;
              return expDate && expDate.startsWith(date);
            })
            .reduce((acc, e) => acc + Number(e.amount || 0), 0);

          return {
            name: date.slice(5),
            sales: dayRevenue,
            expenses: dayExpenses
          };
        });
        setChartData(combinedChartData);

      } catch (error) {
        console.error('Error loading stats:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchStats();
  }, []);

  if (loading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <Loader2 className="animate-spin text-[#E8B4BC] mx-auto mb-3" size={36}/>
        <p className="text-[#666666] text-sm">جاري تحميل البيانات...</p>
      </div>
    </div>
  );

  const collectedNet = stats.totalCashReceived - stats.totalExpenses;
  const expectedNet = collectedNet + stats.totalDebt;
  const formatMoney = (value) => Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <div className="w-full max-w-none space-y-5 lg:space-y-6 pb-12 text-[#262626]">

      {/* ── Header ── */}
      <div className="flex items-center justify-between pt-2">
        <div>
          <h1 className="text-2xl font-black text-[#262626] tracking-tight">لوحة القيادة</h1>
          <p className="text-sm text-[#666666] mt-0.5">{stats.totalOrders} طلب إجمالاً · {stats.newOrders} جديد</p>
        </div>
        <div className="text-3xl select-none">🚀</div>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 min-[430px]:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3 2xl:gap-4">
        {/* الدخل المحصل */}
        <div className="min-h-[104px] bg-white rounded-xl border border-emerald-100 shadow-sm p-3 sm:p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-700">الدخل المحصّل</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
              <TrendingUp size={14} className="text-emerald-600"/>
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-black leading-none text-[#262626] break-words">{formatMoney(stats.totalCashReceived)}</p>
            <span className="mt-1.5 block text-[10px] leading-tight text-[#666666]">دفعات + متجر + باقات</span>
          </div>
        </div>

        {/* المصروفات */}
        <div className="min-h-[104px] bg-white rounded-xl border border-red-100 shadow-sm p-3 sm:p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-red-500">المصروفات</span>
            <div className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
              <TrendingDown size={14} className="text-red-400"/>
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-black leading-none text-red-500 break-words">{formatMoney(stats.totalExpenses)}</p>
            <span className="mt-1.5 block text-[10px] leading-tight text-red-400/70">إجمالي الصرف المسجل</span>
          </div>
        </div>

        {/* الصافي المحصل */}
        <div className={`min-h-[104px] rounded-xl shadow-md p-3 sm:p-4 flex flex-col justify-between gap-2 ${collectedNet >= 0 ? 'bg-emerald-600 shadow-emerald-500/15' : 'bg-red-600 shadow-red-500/15'}`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-white/80">الصافي المحصّل</span>
            <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
              <Activity size={14} className="text-white"/>
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-black leading-none text-white break-words">{formatMoney(collectedNet)}</p>
            <span className="mt-1.5 block text-[10px] leading-tight text-white/70">الدخل − المصروفات</span>
          </div>
        </div>

        {/* المبالغ المتبقية */}
        <div className="min-h-[104px] bg-white rounded-xl border border-amber-200 shadow-sm p-3 sm:p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold leading-tight text-amber-700">المبالغ المتبقية</span>
            <div className="w-7 h-7 bg-amber-50 rounded-lg flex items-center justify-center shrink-0 text-amber-600"><Wallet size={14}/></div>
          </div>
          <p className="text-xl sm:text-2xl font-black leading-none text-amber-700">{formatMoney(stats.totalDebt)}</p>
          <span className="text-[10px] leading-tight text-[#666666]">منها مسلّم {formatMoney(stats.deliveredDebt)}</span>
        </div>

        {/* الصافي المتوقع */}
        <div className="min-h-[104px] bg-[#262626] rounded-xl shadow-md p-3 sm:p-4 flex flex-col justify-between gap-2 text-white">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold leading-tight text-white/80">الصافي المتوقع</span>
            <div className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center shrink-0"><TrendingUp size={14}/></div>
          </div>
          <p className="text-xl sm:text-2xl font-black leading-none">{formatMoney(expectedNet)}</p>
          <span className="text-[10px] leading-tight text-white/55">الصافي + المتبقي</span>
        </div>
      </div>

      {/* ── Chart + Debts ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6 2xl:gap-8">

        {/* رسم المبيعات */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-black text-[#262626]">حركة المبيعات والمصروفات</h3>
              <p className="text-xs text-[#666666] mt-0.5">آخر 7 أيام</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#666666]">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>مبيعات</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500 inline-block"></span>مصروفات</span>
            </div>
          </div>
          <div className="h-64 w-full dir-ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9"/>
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 11, fill: '#94a3b8'}}/>
                <YAxis axisLine={false} tickLine={false} tick={{fontSize: 11, fill: '#94a3b8'}} width={40}/>
                <RechartsTooltip cursor={{fill: '#f8fafc', radius: 8}} contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 8px 24px rgba(38,38,38,0.08)', padding: '10px 16px'}}/>
                <Bar dataKey="sales" name="المبيعات" fill="#10b981" radius={[6, 6, 0, 0]} barSize={22}/>
                <Bar dataKey="expenses" name="المصروفات" fill="#EF4444" radius={[6, 6, 0, 0]} barSize={22}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* مستحقات تم التسليم */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-red-50 rounded-xl flex items-center justify-center">
                <Wallet size={16} className="text-red-500"/>
              </div>
              <div>
                <h3 className="font-black text-[#262626] text-sm">مستحقات التسليم</h3>
                <p className="text-[10px] text-[#666666]">مُسلَّمة ولم تُدفع</p>
              </div>
            </div>
            {unpaidDelivered.length > 0 && (
              <span className="bg-red-100 text-red-600 text-xs font-black px-2 py-0.5 rounded-full">
                {unpaidDelivered.length}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2.5" style={{maxHeight: 280}}>
            {unpaidDelivered.length > 0 ? (
              unpaidDelivered.map((order) => {
                const remaining = order.total_amount - (order.deposit || 0) - Number(order.wallet_used || 0);
                const whatsappUrl = buildPaymentReminderWhatsAppUrl(order, remaining);
                return (
                  <div key={order.id} className="flex items-center justify-between p-3 bg-red-50/60 hover:bg-red-50 rounded-xl border border-red-100/80 transition-colors group">
                    <Link
                      to={`/app/orders/${order.id}`}
                      className="min-w-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C6A56B]"
                      aria-label={`فتح طلب ${order.customer_name}`}
                    >
                      <p className="truncate font-bold text-[#262626] text-sm leading-tight transition-colors hover:text-[#404040] hover:underline">{order.customer_name}</p>
                      <p className="text-[10px] text-[#666666] mt-0.5 font-mono">#{order.id.slice(0, 6)}</p>
                    </Link>
                    <div className="flex items-center gap-2">
                      <span className="text-red-600 font-black text-sm">{remaining.toFixed(0)} <RiyalSign /></span>
                      {whatsappUrl && (
                        <a href={whatsappUrl} target="_blank" rel="noreferrer"
                          className="w-7 h-7 bg-white rounded-lg border border-red-100 flex items-center justify-center text-[#E8B4BC] hover:text-emerald-600 hover:border-emerald-200 transition-colors opacity-0 group-hover:opacity-100"
                          title="مطالبة واتساب">
                          <MessageCircle size={13}/>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="h-full flex flex-col items-center justify-center py-10 text-center">
                <span className="text-4xl mb-2">🎉</span>
                <p className="text-sm text-[#666666] font-medium">لا توجد مديونيات</p>
              </div>
            )}
          </div>

          {unpaidDelivered.length > 0 && (
            <div className="px-5 py-3 bg-red-50/50 border-t border-red-100/60 flex justify-between items-center">
              <span className="text-xs text-[#666666] font-medium">المستحقات المسلّمة</span>
              <span className="font-black text-red-600 text-sm">
                {unpaidDelivered.reduce((sum, o) => sum + (o.total_amount - (o.deposit||0) - Number(o.wallet_used||0)), 0).toFixed(2)} <RiyalSign />
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Latest New Orders ── */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-50 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[#E8B4BC]/10 rounded-xl flex items-center justify-center">
              <ShoppingBag size={16} className="text-[#E8B4BC]"/>
            </div>
            <div>
              <h3 className="font-black text-[#262626] text-sm">أحدث الطلبات الجديدة</h3>
              <p className="text-[10px] text-[#666666]">بانتظار المعالجة</p>
            </div>
          </div>
          <Link to="/app/orders" className="text-xs text-[#E8B4BC] font-bold hover:text-[#C6A56B] transition-colors flex items-center gap-1">
            عرض الكل <ChevronRight size={14} className="rotate-180"/>
          </Link>
        </div>

        {recentNewOrders.length > 0 ? (
          <>
            {/* Desktop table */}
            <div className="overflow-x-auto hidden md:block">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="bg-slate-50/60 text-[#666666] text-xs font-bold uppercase tracking-wide">
                    <th className="px-6 py-3.5">رقم الطلب</th>
                    <th className="px-6 py-3.5">العميل</th>
                    <th className="px-6 py-3.5">موعد التسليم</th>
                    <th className="px-6 py-3.5">الإجمالي</th>
                    <th className="px-6 py-3.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {recentNewOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <span className="font-mono text-xs font-bold text-[#666666] bg-slate-100 px-2 py-1 rounded-md">#{order.id.slice(0, 6)}</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#E8B4BC]/20 to-[#C6A56B]/20 flex items-center justify-center text-[#C6A56B] font-black text-base shrink-0">
                            {order.customer_name?.charAt(0)}
                          </div>
                          <div>
                            <p className="font-bold text-[#262626] text-sm leading-tight">{order.customer_name}</p>
                            <p className="text-[11px] text-[#666666] font-mono mt-0.5 dir-ltr text-right">{order.phone}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#666666] bg-slate-100 px-3 py-1.5 rounded-lg font-medium">
                          <Calendar size={12}/> {order.delivery_date || '—'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-black text-[#262626]">{order.total_amount}</span>
                        <span className="text-[11px] text-[#666666] mr-1"><RiyalSign /></span>
                      </td>
                      <td className="px-6 py-4 text-left">
                        <Link to={`/app/orders/${order.id}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#E8B4BC] hover:bg-[#C6A56B] text-white rounded-xl text-xs font-bold transition-colors shadow-sm shadow-[#E8B4BC]/30">
                          معالجة <ChevronRight size={13} className="rotate-180"/>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-3 p-4 border-t border-[#E8B4BC]/10">
              {recentNewOrders.map((order) => (
                <div key={order.id} className="bg-[#FAF9F7]/50 p-4 rounded-2xl border border-[#E8B4BC]/20 flex flex-col gap-3">
                  {/* Top row: ID & Price */}
                  <div className="flex items-center justify-between">
                    <span className="font-black text-[#262626]">
                      {order.total_amount} <RiyalSign />
                    </span>
                    <span className="font-mono text-xs bg-white px-2 py-1 rounded-md text-[#666666] border border-[#E8B4BC]/20">
                      #{order.id.slice(0, 6)}
                    </span>
                  </div>

                  {/* Middle row: Customer */}
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#E8B4BC]/15 flex items-center justify-center text-[#C6A56B] font-black text-base shrink-0">
                      {order.customer_name?.charAt(0)}
                    </div>
                    <div>
                      <p className="font-bold text-[#262626] text-sm leading-tight">{order.customer_name}</p>
                      <p className="text-[11px] text-[#666666] font-mono mt-0.5 dir-ltr">{order.phone}</p>
                    </div>
                  </div>

                  {/* Bottom row: Date & Action */}
                  <div className="flex items-center justify-between border-t border-[#E8B4BC]/10 pt-3">
                    <Link to={`/app/orders/${order.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#E8B4BC] hover:bg-[#C6A56B] text-white rounded-xl text-xs font-bold transition-colors shadow-sm shadow-[#E8B4BC]/30">
                      معالجة <ChevronRight size={13} className="rotate-180"/>
                    </Link>
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#666666] bg-slate-100 px-3 py-1.5 rounded-lg font-medium">
                      <Calendar size={12}/> {order.delivery_date || '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="py-16 text-center">
            <p className="text-5xl mb-3">🎉</p>
            <p className="text-[#666666] font-medium">لا توجد طلبات جديدة حالياً</p>
          </div>
        )}
      </div>

    </div>
  );
}
