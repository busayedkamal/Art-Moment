// src/pages/Expenses.jsx
import React, { useEffect, useState, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';
import {
  TrendingDown, Wallet, Plus, Trash2,
  FileText, Calendar, Edit2, Check, X, Filter, ArrowUpDown, PieChart
} from 'lucide-react';
import RiyalSign from '../components/RiyalSign';

const emptyExpense = () => ({
  title: '',
  amount: '',
  quantity: '',
  unitPrice: '',
  date: new Date().toISOString().split('T')[0],
});

const calculateExpenseTotal = (quantity, unitPrice) => {
  const quantityNumber = Number(quantity);
  const unitPriceNumber = Number(unitPrice);
  if (!(quantityNumber > 0) || !(unitPriceNumber > 0)) return '';
  return (quantityNumber * unitPriceNumber).toFixed(2);
};

const normalizeWholeNumberInput = (value) => value.split(/[.,]/)[0].replace(/\D/g, '');

export default function Expenses() {
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState([]);
  const [sortBy, setSortBy] = useState('date'); // 'date' | 'amount' | 'title'
  
  // حالة المصروف الجديد
  const [newExpense, setNewExpense] = useState(emptyExpense);

  // حالات التعديل
  const [editingId, setEditingId] = useState(null);
  const [editFormData, setEditFormData] = useState({ title: '', amount: '', quantity: '', unitPrice: '', date: '' });

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      // جلب المصروفات فقط (حذفنا جلب الطلبات لتسريع الصفحة)
      const { data: expensesData, error: expError } = await supabase
        .from('expenses')
        .select('*')
        .order('date', { ascending: false });
        
      if (expError) throw expError;
      setExpenses(expensesData || []);
    } catch (err) {
      toast.error('حدث خطأ في جلب البيانات');
    } finally {
      setLoading(false);
    }
  }

  // --- حساب إحصائيات المصروفات ديناميكياً ---
  const stats = useMemo(() => {
    let total = 0;
    let currentMonth = 0;
    const categoryMap = {};

    const currentMonthPrefix = new Date().toISOString().substring(0, 7); // يمثل "YYYY-MM"

    expenses.forEach(exp => {
      const amt = Number(exp.amount) || 0;
      total += amt;

      // حساب مصروفات الشهر الحالي
      const expDate = exp.date || exp.created_at;
      if (expDate && expDate.startsWith(currentMonthPrefix)) {
        currentMonth += amt;
      }

      // تجميع المصروفات لمعرفة أكثر بند مكلف
      const title = exp.title ? exp.title.trim() : 'غير مصنف';
      categoryMap[title] = (categoryMap[title] || 0) + amt;
    });

    // استخراج أعلى بند
    let highestTitle = 'لا يوجد';
    let highestAmount = 0;
    Object.entries(categoryMap).forEach(([title, amt]) => {
      if (amt > highestAmount) {
        highestAmount = amt;
        highestTitle = title;
      }
    });

    return { total, currentMonth, highestTitle, highestAmount };
  }, [expenses]);

  // --- استخراج الأصناف المحفوظة مسبقاً للاقتراحات ---
  const savedTitles = useMemo(() => {
    const titles = expenses.map(e => e.title?.trim()).filter(Boolean);
    return [...new Set(titles)]; 
  }, [expenses]);

  // --- دوال الإضافة ---
  const handleAddExpense = async (e) => {
    e.preventDefault();
    const hasQuantity = newExpense.quantity !== '';
    const hasUnitPrice = newExpense.unitPrice !== '';
    if (hasQuantity !== hasUnitPrice) {
      toast.error('أدخل العدد وسعر الحبة معًا، أو اتركهما فارغين.');
      return;
    }
    if (!newExpense.title.trim() || !newExpense.date || !(Number(newExpense.amount) > 0)) {
      toast.error('أدخل بيان المصروف ومبلغًا صحيحًا.');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('expenses')
        .insert([{ 
          title: newExpense.title, 
          amount: Number(newExpense.amount),
          quantity: hasQuantity ? Number(newExpense.quantity) : null,
          unit_price: hasUnitPrice ? Number(newExpense.unitPrice) : null,
          date: newExpense.date 
        }])
        .select()
        .single();

      if (error) throw error;

      toast.success('تم تسجيل المصروف');
      setExpenses([data, ...expenses]); 
      setNewExpense(emptyExpense());
    } catch (err) {
      toast.error('فشل الإضافة');
    }
  };

  // --- دوال التعديل ---
  const startEdit = (item) => {
    setEditingId(item.id);
    setEditFormData({ 
      title: item.title, 
      amount: item.amount, 
      quantity: item.quantity ?? '',
      unitPrice: item.unit_price ?? '',
      date: item.date || item.created_at.split('T')[0]
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditFormData({ title: '', amount: '', quantity: '', unitPrice: '', date: '' });
  };

  const saveEdit = async (id) => {
    const hasQuantity = editFormData.quantity !== '';
    const hasUnitPrice = editFormData.unitPrice !== '';
    if (hasQuantity !== hasUnitPrice) {
      toast.error('أدخل العدد وسعر الحبة معًا، أو اتركهما فارغين.');
      return;
    }
    if (!editFormData.title.trim() || !editFormData.date || !(Number(editFormData.amount) > 0)) {
      toast.error('أدخل بيان المصروف ومبلغًا صحيحًا.');
      return;
    }
    try {
      const { error } = await supabase
        .from('expenses')
        .update({
          title: editFormData.title,
          amount: Number(editFormData.amount),
          quantity: hasQuantity ? Number(editFormData.quantity) : null,
          unit_price: hasUnitPrice ? Number(editFormData.unitPrice) : null,
          date: editFormData.date
        })
        .eq('id', id);

      if (error) throw error;

      const updatedExpenses = expenses.map(item => 
        item.id === id ? {
          ...item,
          title: editFormData.title,
          amount: Number(editFormData.amount),
          quantity: hasQuantity ? Number(editFormData.quantity) : null,
          unit_price: hasUnitPrice ? Number(editFormData.unitPrice) : null,
          date: editFormData.date,
        } : item
      );
      setExpenses(updatedExpenses);
      setEditingId(null);
      toast.success('تم التعديل بنجاح');
    } catch (err) {
      toast.error('فشل حفظ التعديل');
    }
  };

  const handleDelete = async (id) => {
    if(!window.confirm('هل أنت متأكد من حذف هذا المصروف؟')) return;
    try {
      await supabase.from('expenses').delete().eq('id', id);
      setExpenses(expenses.filter(e => e.id !== id));
      toast.success('تم الحذف');
    } catch {
      toast.error('فشل الحذف');
    }
  };

  // --- ترتيب القائمة ---
  const sortedExpenses = useMemo(() => {
    let sorted = [...expenses];
    if (sortBy === 'date') {
      sorted.sort((a, b) => new Date(b.date || b.created_at) - new Date(a.date || a.created_at));
    } else if (sortBy === 'amount') {
      sorted.sort((a, b) => b.amount - a.amount); 
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    }
    return sorted;
  }, [expenses, sortBy]);

  if (loading) return (
    <div className="flex flex-col items-center justify-center py-32">
      <div className="w-9 h-9 border-4 border-[#E8B4BC]/20 border-t-[#E8B4BC] rounded-full animate-spin mb-4"></div>
      <p className="text-sm text-[#666666] font-medium">جاري تحميل سجل المصروفات...</p>
    </div>
  );

  return (
    <div className="w-full space-y-4 pb-10 text-[#262626] md:space-y-8">

      <div className="flex items-center gap-3 pt-1">
        <div className="p-3 bg-[#262626] text-white rounded-xl shadow-lg shadow-[#262626]/20">
          <Wallet size={22}/>
        </div>
        <div>
          <h1 className="text-2xl font-black text-[#262626] tracking-tight">سجل المصروفات</h1>
          <p className="text-sm text-[#666666]">إدارة وتتبع التكاليف التشغيلية للمشروع</p>
        </div>
      </div>

      {/* --- البطاقات التحليلية الجديدة --- */}
      <div className="grid grid-cols-3 gap-2 md:gap-6">
        
        {/* 1. إجمالي المصروفات (طوال الوقت) */}
        <div className="relative min-h-28 overflow-hidden rounded-lg border border-red-100 bg-red-50 p-2.5 shadow-sm md:min-h-0 md:p-6">
          <div className="absolute right-0 top-0 h-full w-1 bg-red-400 md:w-2"></div>
          <div className="mb-2 flex items-start justify-between md:mb-4">
            <div className="rounded-md bg-red-100 p-1.5 text-red-600 md:rounded-xl md:p-3"><TrendingDown size={15} className="md:hidden"/><TrendingDown size={24} className="hidden md:block"/></div>
            <span className="hidden rounded-lg bg-red-200 px-2 py-1 text-xs font-bold text-red-800 sm:inline">طوال الوقت</span>
          </div>
          <p className="mb-1 text-[9px] font-bold leading-4 text-red-900/70 md:text-sm">إجمالي المصروفات</p>
          <h3 className="break-words text-base font-black text-red-600 sm:text-xl md:text-3xl">{stats.total.toLocaleString()} <RiyalSign size="0.7em" /></h3>
        </div>

        {/* 2. مصروفات الشهر الحالي */}
        <div className="min-h-28 rounded-lg border border-[#E8B4BC]/20 bg-white p-2.5 shadow-sm md:min-h-0 md:p-6">
          <div className="mb-2 flex items-start justify-between md:mb-4">
            <div className="rounded-md bg-amber-50 p-1.5 text-amber-600 md:rounded-xl md:p-3"><Calendar size={15} className="md:hidden"/><Calendar size={24} className="hidden md:block"/></div>
            <span className="hidden rounded-lg bg-[#FAF9F7] px-2 py-1 text-xs font-bold text-[#262626] sm:inline">الشهر الحالي</span>
          </div>
          <p className="mb-1 text-[9px] font-bold leading-4 text-[#666666] md:text-sm">مصروفات الشهر</p>
          <h3 className="break-words text-base font-black text-[#262626] sm:text-xl md:text-3xl">{stats.currentMonth.toLocaleString()} <RiyalSign size="0.7em" /></h3>
        </div>

        {/* 3. أعلى بند مكلف */}
        <div className="relative min-h-28 overflow-hidden rounded-lg border border-[#262626] bg-[#262626] p-2.5 text-white shadow-sm md:min-h-0 md:p-6">
          <div className="absolute -bottom-6 -left-6 hidden opacity-10 md:block"><PieChart size={120}/></div>
          <div className="relative z-10 mb-2 flex items-start justify-between md:mb-4">
            <div className="rounded-md bg-white/10 p-1.5 text-[#C6A56B] md:rounded-xl md:p-3"><PieChart size={15} className="md:hidden"/><PieChart size={24} className="hidden md:block"/></div>
            <span className="hidden rounded-lg border border-[#C6A56B]/30 bg-[#C6A56B]/20 px-2 py-1 text-xs font-bold text-[#C6A56B] sm:inline">تنبيه تكاليف</span>
          </div>
          <p className="mb-1 text-[9px] font-bold leading-4 text-white/70 md:text-sm">أعلى بند</p>
          <h3 className="relative z-10 truncate text-xs font-black text-white md:text-xl" title={stats.highestTitle}>{stats.highestTitle}</h3>
          <p className="mt-1 text-xs font-bold text-[#E8B4BC] md:text-sm">{stats.highestAmount.toLocaleString()} <RiyalSign /></p>
        </div>
      </div>

      <div className="grid md:grid-cols-12 gap-6">
        
        {/* نموذج الإضافة */}
        <div className="order-2 h-fit md:order-1 md:col-span-4">
          <div className="bg-white p-6 rounded-2xl border border-[#E8B4BC]/20 shadow-sm sticky top-6">
            <h3 className="font-bold text-[#262626] mb-4 flex items-center gap-2">
              <Plus className="text-[#C6A56B]"/> تسجيل مصروف جديد
            </h3>
            <form onSubmit={handleAddExpense} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-[#666666] block mb-1">تاريخ المصروف</label>
                <input 
                  type="date" 
                  className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-4 py-3 outline-none focus:border-[#E8B4BC]"
                  value={newExpense.date}
                  onChange={(e) => setNewExpense({...newExpense, date: e.target.value})}
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#666666] block mb-1">بيان المصروف</label>
                <input 
                  type="text" 
                  list="expense-titles" 
                  placeholder="مثلاً: حبر طابعة، إيجار..." 
                  className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-4 py-3 outline-none focus:border-[#E8B4BC]"
                  value={newExpense.title}
                  onChange={(e) => setNewExpense({...newExpense, title: e.target.value})}
                />
                <datalist id="expense-titles">
                  {savedTitles.map((title, index) => (
                    <option key={index} value={title} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#666666]">العدد (اختياري)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="مثال: 10"
                    className="w-full rounded-xl border border-[#E8B4BC]/20 bg-[#FAF9F7] px-4 py-3 font-bold outline-none focus:border-[#E8B4BC]"
                    value={newExpense.quantity}
                    onChange={(e) => {
                      const quantity = normalizeWholeNumberInput(e.target.value);
                      setNewExpense((current) => ({
                        ...current,
                        quantity,
                        amount: calculateExpenseTotal(quantity, current.unitPrice),
                      }));
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#666666]">سعر الحبة (اختياري)</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    className="w-full rounded-xl border border-[#E8B4BC]/20 bg-[#FAF9F7] px-4 py-3 font-bold outline-none focus:border-[#E8B4BC]"
                    value={newExpense.unitPrice}
                    onChange={(e) => {
                      const unitPrice = e.target.value;
                      setNewExpense((current) => ({
                        ...current,
                        unitPrice,
                        amount: calculateExpenseTotal(current.quantity, unitPrice),
                      }));
                    }}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-[#666666] block mb-1">
                  {newExpense.quantity !== '' && newExpense.unitPrice !== '' ? 'الإجمالي المحسوب' : 'المبلغ'} (<RiyalSign />)
                </label>
                <input 
                  type="number" 
                  min="0.01"
                  step="0.01"
                  placeholder="0.00" 
                  readOnly={newExpense.quantity !== '' && newExpense.unitPrice !== ''}
                  className="w-full bg-[#FAF9F7] border border-[#E8B4BC]/20 rounded-xl px-4 py-3 outline-none focus:border-[#E8B4BC] font-bold text-[#262626] read-only:bg-emerald-50 read-only:text-emerald-700"
                  value={newExpense.amount}
                  onChange={(e) => setNewExpense({...newExpense, amount: e.target.value})}
                />
              </div>
              <button type="submit" className="w-full bg-[#262626] text-white py-3 rounded-xl font-bold hover:bg-[#3F3F3F] flex justify-center items-center gap-2">
                تسجيل المصروف
              </button>
            </form>
          </div>
        </div>

        {/* السجل والقائمة */}
        <div className="order-1 md:order-2 md:col-span-8">
          <div className="bg-white rounded-2xl border border-[#E8B4BC]/20 shadow-sm overflow-hidden">
            
            {/* شريط الأدوات والفرز */}
            <div className="p-4 border-b border-[#E8B4BC]/10 flex flex-col sm:flex-row justify-between items-center gap-4">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-[#262626] flex items-center gap-2"><FileText className="text-[#E8B4BC]" size={20}/> القائمة المفصلة</h3>
                <span className="text-xs text-[#666666] font-mono bg-[#FAF9F7] px-2 py-1 rounded">{expenses.length} عملية</span>
              </div>
              
              <div className="flex items-center gap-2 bg-[#FAF9F7] p-1 rounded-xl">
                <button 
                  onClick={() => setSortBy('date')} 
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${sortBy === 'date' ? 'bg-white shadow text-[#262626]' : 'text-[#666666] hover:text-[#404040]/80'}`}
                >
                  <Calendar size={12}/> التاريخ
                </button>
                <button 
                  onClick={() => setSortBy('amount')} 
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${sortBy === 'amount' ? 'bg-white shadow text-[#262626]' : 'text-[#666666] hover:text-[#404040]/80'}`}
                >
                  <ArrowUpDown size={12}/> المبلغ
                </button>
                <button 
                  onClick={() => setSortBy('title')} 
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${sortBy === 'title' ? 'bg-white shadow text-[#262626]' : 'text-[#666666] hover:text-[#404040]/80'}`}
                >
                  <Filter size={12}/> الاسم
                </button>
              </div>
            </div>
            
            <div className="divide-y divide-[#E8B4BC]/10 max-h-[600px] overflow-y-auto custom-scrollbar">
              {sortedExpenses.length === 0 ? (
                <div className="p-10 text-center text-[#666666]">لا توجد مصروفات مسجلة</div>
              ) : (
                sortedExpenses.map((item) => (
                  <div key={item.id} className="p-4 hover:bg-[#FAF9F7] transition-colors group">
                    
                    {/* وضع التعديل */}
                    {editingId === item.id ? (
                      <div className="flex flex-col sm:flex-row gap-3 items-center w-full animate-in fade-in">
                        <input 
                          type="date" 
                          value={editFormData.date} 
                          onChange={(e) => setEditFormData({...editFormData, date: e.target.value})}
                          className="w-full sm:w-32 bg-white border border-[#E8B4BC]/40 rounded-lg px-2 py-1.5 text-sm outline-none"
                        />
                        <input 
                          type="text" 
                          value={editFormData.title} 
                          list="expense-titles" 
                          onChange={(e) => setEditFormData({...editFormData, title: e.target.value})}
                          className="flex-1 w-full bg-white border border-[#E8B4BC]/40 rounded-lg px-2 py-1.5 text-sm outline-none text-[#262626]"
                          placeholder="البيان"
                        />
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={editFormData.quantity}
                          onChange={(e) => {
                            const quantity = normalizeWholeNumberInput(e.target.value);
                            setEditFormData((current) => ({
                              ...current,
                              quantity,
                              amount: calculateExpenseTotal(quantity, current.unitPrice),
                            }));
                          }}
                          className="w-full rounded-lg border border-[#E8B4BC]/40 bg-white px-2 py-1.5 text-sm outline-none sm:w-20"
                          placeholder="العدد"
                        />
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={editFormData.unitPrice}
                          onChange={(e) => {
                            const unitPrice = e.target.value;
                            setEditFormData((current) => ({
                              ...current,
                              unitPrice,
                              amount: calculateExpenseTotal(current.quantity, unitPrice),
                            }));
                          }}
                          className="w-full rounded-lg border border-[#E8B4BC]/40 bg-white px-2 py-1.5 text-sm outline-none sm:w-24"
                          placeholder="سعر الحبة"
                        />
                        <input 
                          type="number" 
                          min="0.01"
                          step="0.01"
                          value={editFormData.amount} 
                          onChange={(e) => setEditFormData({...editFormData, amount: e.target.value})}
                          readOnly={editFormData.quantity !== '' && editFormData.unitPrice !== ''}
                          className="w-full sm:w-24 bg-white border border-[#E8B4BC]/40 rounded-lg px-2 py-1.5 text-sm font-bold text-left outline-none text-[#262626] read-only:bg-emerald-50 read-only:text-emerald-700"
                          placeholder="المبلغ"
                        />
                        <div className="flex gap-1">
                          <button onClick={() => saveEdit(item.id)} className="p-2 bg-[#E8B4BC] text-white rounded-lg hover:bg-[#C6A56B]"><Check size={16}/></button>
                          <button onClick={cancelEdit} className="p-2 bg-[#FAF9F7] text-[#666666] rounded-lg hover:bg-white/80"><X size={16}/></button>
                        </div>
                      </div>
                    ) : (
                      /* وضع العرض العادي */
                      <div className="flex justify-between items-center w-full">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center text-red-500 shrink-0">
                            <TrendingDown size={18}/>
                          </div>
                          <div>
                            <p className="font-bold text-[#262626]">{item.title}</p>
                            <p className="text-xs text-[#666666] flex items-center gap-1 font-mono">
                              <Calendar size={10}/> {new Date(item.date || item.created_at).toLocaleDateString('en-GB')}
                            </p>
                            {item.quantity != null && item.unit_price != null && (
                              <p className="mt-1 text-[11px] font-bold text-[#666666]">
                                {Number(item.quantity).toLocaleString('en-US', { maximumFractionDigits: 3 })}
                                {' × '}
                                {Number(item.unit_price).toFixed(2)} <RiyalSign size="0.75em" />
                              </p>
                            )}
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-4">
                          <span className="font-bold text-lg text-red-500">-{Number(item.amount).toFixed(2)}</span>
                          
                          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => startEdit(item)}
                              className="p-2 text-[#666666] hover:text-[#E8B4BC] hover:bg-[#E8B4BC]/10 rounded-lg transition-colors"
                              title="تعديل"
                            >
                              <Edit2 size={16}/>
                            </button>
                            <button 
                              onClick={() => handleDelete(item.id)}
                              className="p-2 text-[#666666] hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="حذف"
                            >
                              <Trash2 size={16}/>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
