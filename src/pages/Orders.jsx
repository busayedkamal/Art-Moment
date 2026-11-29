// src/pages/Orders.jsx
import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  Plus, Search, Filter, ChevronRight, ChevronDown, Loader2, FileText,
  ArrowUpDown, ArrowUp, ArrowDown, Calendar, Banknote, X, MessageCircle
} from 'lucide-react';
import { format } from 'date-fns';
import { arSA } from 'date-fns/locale';
import toast from 'react-hot-toast';
import RiyalSign from '../components/RiyalSign';
import { buildPaymentReminderWhatsAppUrl, normalizePhoneKey } from '../utils/paymentReminderWhatsApp';

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedCustomers, setExpandedCustomers] = useState(() => new Set());
  
  const [sortConfig, setSortConfig] = useState({ key: 'created_at', direction: 'desc' });


  useEffect(() => {
    fetchOrders();
  }, []);

  async function fetchOrders() {
    try {
      setLoading(true);
      const [ordersResult, walletsResult] = await Promise.all([
        supabase.from('orders').select('*').order('created_at', { ascending: false }),
        supabase.from('wallets').select('phone, subscription_code').order('id', { ascending: true }),
      ]);

      const { data, error } = ordersResult;

      if (error) throw error;
      if (walletsResult.error) throw walletsResult.error;

      const subscriptionsByPhone = new Map();
      (walletsResult.data || []).forEach((wallet) => {
        const phoneKey = normalizePhoneKey(wallet.phone);
        if (phoneKey && wallet.subscription_code) subscriptionsByPhone.set(phoneKey, wallet.subscription_code);
      });

      setOrders((data || []).map((order) => ({
        ...order,
        subscription_code: subscriptionsByPhone.get(normalizePhoneKey(order.phone)) || '',
      })));
    } catch (error) {
      console.error('Error fetching orders:', error);
    } finally {
      setLoading(false);
    }
  }

   const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const term = searchTerm.toLowerCase();
      return (
        order.customer_name?.toLowerCase().includes(term) ||
        order.phone?.includes(term) ||
        order.id?.slice(0, 8).includes(term)
      );
    });
  }, [orders, searchTerm]);

  const sortedOrders = useMemo(() => {
    let sortableItems = [...filteredOrders];
    if (sortConfig.key !== null) {
      sortableItems.sort((a, b) => {
        let aValue, bValue;
        if (sortConfig.key === 'remaining') {
          aValue = (a.total_amount || 0) - (a.deposit || 0) - Number(a.wallet_used || 0);
          bValue = (b.total_amount || 0) - (b.deposit || 0) - Number(b.wallet_used || 0);
        } else {
          aValue = a[sortConfig.key];
          bValue = b[sortConfig.key];
        }
        if (typeof aValue === 'string') aValue = aValue.toLowerCase();
        if (typeof bValue === 'string') bValue = bValue.toLowerCase();

        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortableItems;
  }, [filteredOrders, sortConfig]);

  const customerGroups = useMemo(() => {
    const groups = new Map();

    sortedOrders.forEach((order) => {
      const normalizedPhone = String(order.phone || '').replace(/\D/g, '');
      const customerName = String(order.customer_name || 'عميل بدون اسم').trim();
      const key = normalizedPhone ? `phone:${normalizedPhone}` : `name:${customerName.toLowerCase()}`;
      const remaining = Math.max(0, Number(order.total_amount || 0) - Number(order.deposit || 0) - Number(order.wallet_used || 0));
      const group = groups.get(key) || {
        key,
        name: customerName,
        phone: order.phone || '',
        orders: [],
        totalRemaining: 0,
      };

      group.orders.push(order);
      group.totalRemaining += remaining;
      groups.set(key, group);
    });

    return Array.from(groups.values());
  }, [sortedOrders]);

  const toggleCustomer = (key) => {
    setExpandedCustomers((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc';
    setSortConfig({ key, direction });
  };

  const mobileSortValue = `${sortConfig.key}:${sortConfig.direction}`;

  const handleMobileSort = (value) => {
    const [key, direction] = value.split(':');
    setSortConfig({ key, direction });
  };

  const SortableHeader = ({ label, sortKey }) => {
    const isActive = sortConfig.key === sortKey;
    return (
      <th className="px-6 py-4 cursor-pointer hover:bg-[#FAF9F7] transition-colors select-none group text-xs font-bold text-[#171717]/70 uppercase tracking-wider" onClick={() => requestSort(sortKey)}>
        <div className="flex items-center gap-1">
          {label}
          <span className="text-[#171717]/55 group-hover:text-[#E8B4BC] transition-colors">
            {isActive ? (sortConfig.direction === 'asc' ? <ArrowUp size={14}/> : <ArrowDown size={14}/>) : (<ArrowUpDown size={14} className="opacity-0 group-hover:opacity-50"/>)}
          </span>
        </div>
      </th>
    );
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'new':
        return 'bg-[#FDECEC] text-[#C0392B] border border-[#F5B7B1]';
      case 'printing':
        return 'bg-[#EAF2FF] text-[#1F5FBF] border border-[#BBD4FF]';
      case 'done':
        return 'bg-purple-50 text-purple-700 border border-purple-200';
      case 'delivered':
        return 'bg-[#E9F7EF] text-[#1E7F4D] border border-[#BFE8D0]';
      default:
        return 'bg-slate-100 text-slate-700 border border-slate-200';
    }
  };

  const getStatusText = (status) => {
    const map = { 'new': 'جديد', 'printing': 'قيد الطباعة', 'done': 'جاهز', 'delivered': 'تم التسليم' };
    return map[status] || status;
  };


  return (
    <div className="w-full space-y-6 pb-12 text-[#171717]">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div>
          <h1 className="text-2xl font-black text-[#171717] tracking-tight">الطلبات</h1>
          <p className="text-sm text-[#171717]/50 mt-0.5">إدارة ومتابعة طلبات الطباعة</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="bg-white border border-slate-200 text-[#171717]/80 px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm flex items-center gap-2">
            <FileText size={16} className="text-[#171717]/55"/>
            <span>{filteredOrders.length} طلب</span>
          </div>
          <Link to="/app/orders/new" className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#E8B4BC] to-[#C6A56B] text-white px-4 py-2.5 rounded-xl text-sm font-bold hover:shadow-lg hover:shadow-[#E8B4BC]/25 transition-all">
            <Plus size={17} /> طلب جديد
          </Link>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row gap-3">
        <div className="flex flex-1 gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-[#171717]/40" size={17} />
            <input
              type="text"
              placeholder="بحث باسم العميل، الجوال، أو رقم الطلب..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#E8B4BC]/40 text-sm placeholder:text-[#171717]/40 bg-[#FAF9F7]/50"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded-full text-[#171717]/45 hover:text-[#E8B4BC] hover:bg-white transition-colors"
                aria-label="مسح البحث"
                title="مسح البحث"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <label
            className="md:hidden relative w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-[#FAF9F7]/50 text-[#171717]/70"
            title="فرز الطلبات"
          >
            <ArrowUpDown size={18} />
            <span className="sr-only">فرز الطلبات</span>
            <select
              value={mobileSortValue}
              onChange={(event) => handleMobileSort(event.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              aria-label="فرز الطلبات"
            >
              <option value="created_at:desc">الأحدث أولاً</option>
              <option value="created_at:asc">الأقدم أولاً</option>
              <option value="id:asc">رقم الطلب</option>
              <option value="customer_name:asc">اسم العميل</option>
              <option value="status:asc">حالة الطلب</option>
              <option value="total_amount:desc">المبلغ: الأعلى</option>
              <option value="total_amount:asc">المبلغ: الأقل</option>
              <option value="remaining:desc">المديونية: الأعلى</option>
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setSortConfig({ key: 'remaining', direction: 'desc' })}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all text-xs font-bold ${sortConfig.key === 'remaining' ? 'bg-red-50 text-red-600 border-red-200 ring-2 ring-red-100' : 'text-[#171717]/70 hover:bg-[#FAF9F7] border-slate-200'}`}
          >
            <Filter size={15} /> المديونيات
          </button>
          {sortConfig.key === 'remaining' && (
            <button
              onClick={() => setSortConfig({ key: 'created_at', direction: 'desc' })}
              className="flex items-center gap-1 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#171717]/60 hover:bg-[#FAF9F7] transition-all"
            >
              ✕ إلغاء
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24">
          <Loader2 className="animate-spin text-[#E8B4BC] mb-3" size={36} />
          <p className="text-sm text-[#171717]/50">جاري تحميل الطلبات...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="text-center py-24 bg-white rounded-3xl border border-dashed border-slate-300 shadow-sm">
          <div className="text-4xl mb-3">📋</div>
          <p className="text-[#171717]/60 font-medium mb-3">لا توجد طلبات مطابقة</p>
          <Link to="/app/orders/new" className="inline-flex items-center gap-2 bg-gradient-to-r from-[#E8B4BC] to-[#C6A56B] text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow hover:shadow-lg transition-all">
            <Plus size={16} /> إضافة طلب جديد
          </Link>
        </div>
      ) : (
        <>
          {/* ══ بطاقات الجوال (أقل من md) ══ */}
          <div className="md:hidden space-y-3">
            {customerGroups.map((group) => {
              const isExpanded = expandedCustomers.has(group.key);
              return (
                <section key={group.key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <button type="button" onClick={() => toggleCustomer(group.key)} className="flex w-full items-center gap-3 p-4 text-right active:bg-[#FAF9F7]" aria-expanded={isExpanded}>
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#E8B4BC]/20 to-[#C6A56B]/20 flex items-center justify-center text-[#C6A56B] font-black text-base shrink-0 border border-white shadow-sm">
                      {group.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-black text-[#171717]">{group.name}</span>
                        {group.totalRemaining < 0.005 ? (
                          <span className="shrink-0 text-xs font-black text-emerald-600">مدفوع</span>
                        ) : (
                          <span className="shrink-0 text-xs font-black text-red-500">متبقي {group.totalRemaining.toFixed(2)} <RiyalSign /></span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-[#171717]/45">
                        <span dir="ltr">{group.phone || 'بدون جوال'}</span>
                        <span>{group.orders.length} {group.orders.length === 1 ? 'طلب' : 'طلبات'}</span>
                      </div>
                    </div>
                    <ChevronDown size={17} className={`shrink-0 text-[#C6A56B] transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                  </button>

                  {isExpanded && (
                    <div className="space-y-2 border-t border-slate-100 bg-[#FAF9F7]/60 p-3">
                      {group.orders.map((order) => {
                        const remaining = Math.max(0, Number(order.total_amount || 0) - Number(order.deposit || 0) - Number(order.wallet_used || 0));
                        const isPaid = remaining < 0.005;
                        const whatsappUrl = !isPaid ? buildPaymentReminderWhatsAppUrl(order, remaining) : '';
                        return (
                          <article key={order.id} className="rounded-xl border border-slate-100 bg-white p-3">
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-mono text-[11px] font-bold text-[#171717]/55">#{order.id.slice(0, 6)}</span>
                              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${getStatusColor(order.status)}`}>{getStatusText(order.status)}</span>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                              <div><span className="block text-[10px] text-[#171717]/40">التاريخ</span><strong>{order.created_at && format(new Date(order.created_at), 'dd MMM yyyy', { locale: arSA })}</strong></div>
                              <div><span className="block text-[10px] text-[#171717]/40">المبلغ</span><strong>{Number(order.total_amount || 0).toFixed(2)} <RiyalSign /></strong></div>
                            </div>
                            <div className={`mt-2 text-[10px] font-bold ${isPaid ? 'text-emerald-600' : 'text-red-500'}`}>{isPaid ? 'مدفوع' : `متبقي: ${remaining.toFixed(2)} ر.س`}</div>
                            <div className="mt-3 flex gap-2 border-t border-slate-100 pt-3">
                              <Link to={`/app/orders/${order.id}`} className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 text-xs font-bold text-[#171717]/65 active:bg-[#FAF9F7]">
                                عرض الطلب <ChevronRight size={15} className="rotate-180" />
                              </Link>
                              {whatsappUrl && (
                                <a href={whatsappUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-700" aria-label={`إرسال تذكير واتساب للطلب ${order.id.slice(0, 6)}`}>
                                  <MessageCircle size={15} /> واتساب
                                </a>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* ══ جدول الديسكتوب (md فأعلى) ══ */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right">
                <thead className="bg-[#FAF9F7] border-b border-slate-100">
                  <tr>
                    <SortableHeader label="رقم الطلب" sortKey="id" />
                    <SortableHeader label="العميل" sortKey="customer_name" />
                    <SortableHeader label="التاريخ" sortKey="created_at" />
                    <SortableHeader label="الحالة" sortKey="status" />
                    <SortableHeader label="المبلغ" sortKey="total_amount" />
                    <th className="px-6 py-4 text-xs font-bold text-[#171717]/50 uppercase tracking-wider">عرض</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {customerGroups.map((group) => {
                    const isExpanded = expandedCustomers.has(group.key);
                    return (
                      <React.Fragment key={group.key}>
                        <tr className="bg-[#FAF9F7]/75">
                          <td colSpan="6" className="p-0">
                            <button type="button" onClick={() => toggleCustomer(group.key)} className="flex w-full items-center justify-between gap-5 px-6 py-4 text-right hover:bg-[#FAF9F7]" aria-expanded={isExpanded}>
                              <span className="flex min-w-0 items-center gap-3">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#E8B4BC]/20 to-[#C6A56B]/20 font-black text-[#C6A56B]">{group.name.charAt(0)}</span>
                                <span className="min-w-0">
                                  <strong className="block truncate text-sm text-[#171717]">{group.name}</strong>
                                  <span className="mt-0.5 block text-[11px] text-[#171717]/45" dir="ltr">{group.phone || 'بدون رقم جوال'}</span>
                                </span>
                              </span>
                              <span className="flex items-center gap-8">
                                <span className="text-xs font-bold text-[#171717]/55">{group.orders.length} {group.orders.length === 1 ? 'طلب' : 'طلبات'}</span>
                                <span className="min-w-32 text-left">
                                  <span className="block text-[10px] text-[#171717]/40">حالة السداد</span>
                                  {group.totalRemaining < 0.005 ? (
                                    <strong className="text-emerald-600">مدفوع</strong>
                                  ) : (
                                    <strong className="text-red-600">متبقي {group.totalRemaining.toFixed(2)} <RiyalSign /></strong>
                                  )}
                                </span>
                                <ChevronDown size={18} className={`text-[#C6A56B] transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                              </span>
                            </button>
                          </td>
                        </tr>
                        {isExpanded && group.orders.map((order, orderIndex) => {
                          const remaining = Math.max(0, Number(order.total_amount || 0) - Number(order.deposit || 0) - Number(order.wallet_used || 0));
                          const isPaid = remaining < 0.005;
                          const whatsappUrl = !isPaid ? buildPaymentReminderWhatsAppUrl(order, remaining) : '';
                          return (
                            <tr key={order.id} className="group bg-white transition-colors hover:bg-[#FAF9F7]/60">
                              <td className="px-6 py-4"><span className="rounded-lg border border-slate-200 bg-[#FAF9F7] px-2 py-1 font-mono text-xs font-bold text-[#171717]/60">#{order.id.slice(0, 6)}</span></td>
                              <td className="px-6 py-4 text-xs font-bold text-[#171717]/45">الطلب {orderIndex + 1} من {group.orders.length}</td>
                              <td className="px-6 py-4 text-sm font-medium text-[#171717]/60">{order.created_at && format(new Date(order.created_at), 'dd MMM yyyy', { locale: arSA })}</td>
                              <td className="px-6 py-4"><span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${getStatusColor(order.status)}`}>{getStatusText(order.status)}</span></td>
                              <td className="px-6 py-4"><strong className="text-sm">{Number(order.total_amount || 0).toFixed(2)} <RiyalSign /></strong><span className={`mt-0.5 block text-[11px] font-bold ${isPaid ? 'text-emerald-600' : 'text-red-500'}`}>{isPaid ? 'مدفوع' : `متبقي: ${remaining.toFixed(2)} ر.س`}</span></td>
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-2">
                                  <Link to={`/app/orders/${order.id}`} className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#171717]/40 shadow-sm transition-all hover:border-[#E8B4BC]/40 hover:bg-[#E8B4BC]/5 hover:text-[#E8B4BC]" aria-label={`عرض الطلب ${order.id.slice(0, 6)}`} title="عرض الطلب"><ChevronRight size={17} className="rotate-180" /></Link>
                                  {whatsappUrl && (
                                    <a href={whatsappUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 shadow-sm transition-colors hover:bg-emerald-100" aria-label={`إرسال تذكير واتساب للطلب ${order.id.slice(0, 6)}`} title="إرسال تذكير السداد عبر واتساب"><MessageCircle size={17} /></a>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
