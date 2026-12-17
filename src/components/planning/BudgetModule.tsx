import { Paperclip, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiRequest, uploadFile } from '../../lib/api.ts';
import { formatCompactIDR, formatDateID, formatIDR, todayJakartaISO } from '../../lib/formatters.ts';
import type {
  BudgetCategory,
  BudgetItem,
  EngagementBudgetCategory,
  EventScope,
  ExpenseItem,
  PaymentStatus,
  Vendor,
  WeddingBudgetCategory,
} from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { useToast } from '../ui/Toast.tsx';

export const ENGAGEMENT_BUDGET_CATEGORIES: EngagementBudgetCategory[] = [
  'Venue/tempat',
  'Dekorasi',
  'Catering/konsumsi',
  'Pakaian',
  'Cincin atau perlengkapan simbolis',
  'Seserahan',
  'Dokumentasi',
  'Transportasi',
  'Lain-lain',
];

export const WEDDING_BUDGET_CATEGORIES: WeddingBudgetCategory[] = [
  'Venue',
  'Catering',
  'Dekorasi',
  'MUA',
  'Busana pengantin',
  'Dokumentasi',
  'Cincin',
  'Undangan',
  'Administrasi',
  'Hiburan',
  'Transportasi dan akomodasi',
  'Souvenir',
  'Kebutuhan keluarga',
  'Dana cadangan',
  'Lain-lain',
];

function categoriesForScope(scope: EventScope): BudgetCategory[] {
  return scope === 'engagement' ? ENGAGEMENT_BUDGET_CATEGORIES : WEDDING_BUDGET_CATEGORIES;
}

interface BudgetModuleProps {
  budgets: BudgetItem[];
  expenses: ExpenseItem[];
  vendors: Vendor[];
  estimatedTotalBudget: number;
  estimatedEngagementBudget?: number;
  lockedEventType?: EventScope;
  onRefresh: () => Promise<void>;
}

export function BudgetModule({
  budgets,
  expenses,
  vendors,
  estimatedTotalBudget,
  estimatedEngagementBudget = 0,
  lockedEventType,
  onRefresh,
}: BudgetModuleProps) {
  const { showToast } = useToast();
  const [eventScope, setEventScope] = useState<'all' | EventScope>(lockedEventType || 'all');
  const [view, setView] = useState<'budgets' | 'expenses' | 'unpaid'>('budgets');
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'budget' | 'expense'; id: string; name: string } | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const activeScope = lockedEventType || eventScope;

  const [bForm, setBForm] = useState({
    eventType: (lockedEventType || 'engagement') as EventScope,
    name: '',
    category: (lockedEventType === 'wedding' ? 'Venue' : 'Venue/tempat') as BudgetCategory,
    plannedAmount: 0,
    actualAmount: 0,
    paymentStatus: 'Unpaid' as PaymentStatus,
    vendorId: '',
    notes: '',
  });

  const [eForm, setEForm] = useState({
    eventType: (lockedEventType || 'engagement') as EventScope,
    name: '',
    category: (lockedEventType === 'wedding' ? 'Venue' : 'Venue/tempat') as BudgetCategory,
    budgetId: '',
    amount: 0,
    date: todayJakartaISO(),
    paymentMethod: 'Bank Transfer' as ExpenseItem['paymentMethod'],
    vendorId: '',
    isPaid: true,
    receiptImage: '',
    notes: '',
  });

  const scopedBudgets = useMemo(
    () => (activeScope === 'all' ? budgets : budgets.filter((b) => (b.eventType || 'wedding') === activeScope)),
    [budgets, activeScope],
  );

  const scopedExpenses = useMemo(
    () => (activeScope === 'all' ? expenses : expenses.filter((e) => (e.eventType || 'wedding') === activeScope)),
    [expenses, activeScope],
  );

  const scopedVendors = useMemo(
    () =>
      activeScope === 'all'
        ? vendors
        : vendors.filter((v) => v.eventAssociation === activeScope || v.eventAssociation === 'both'),
    [vendors, activeScope],
  );

  const totals = useMemo(() => {
    const planned = scopedBudgets.reduce((s, b) => s + (b.plannedAmount || 0), 0);
    const paidExpTotal = scopedExpenses.filter((e) => e.isPaid).reduce((s, e) => s + (e.amount || 0), 0);
    const actualItemsTotal = scopedBudgets.reduce((s, b) => s + (b.actualAmount || 0), 0);
    const paidActual = Math.max(paidExpTotal, actualItemsTotal);

    const capEstimate =
      activeScope === 'engagement'
        ? estimatedEngagementBudget
        : activeScope === 'wedding'
          ? estimatedTotalBudget
          : estimatedEngagementBudget + estimatedTotalBudget;
    const budgetBase = capEstimate > 0 ? capEstimate : planned;
    const remaining = budgetBase - paidActual;
    const utilizationPercent = budgetBase > 0 ? Math.round((paidActual / budgetBase) * 100) : 0;

    const unpaidList = scopedExpenses.filter((e) => !e.isPaid);
    const unpaidExpensesTotal = unpaidList.reduce((s, e) => s + (e.amount || 0), 0);
    const unpaidVendorRemaining = scopedVendors.filter((v) => v.status === 'Booked').reduce((sum, v) => {
      const agreed = v.negotiatedPrice || v.quotationPrice || 0;
      return sum + Math.max(0, agreed - (v.dpAmount || 0));
    }, 0);

    return {
      hasBudget: budgetBase > 0,
      planned,
      paidActual,
      budgetBase,
      remaining,
      utilizationPercent,
      unpaidList,
      unpaidExpensesTotal,
      unpaidVendorRemaining,
    };
  }, [scopedBudgets, scopedExpenses, scopedVendors, activeScope, estimatedEngagementBudget, estimatedTotalBudget]);

  const chartData = useMemo(() => {
    const byCat = new Map<string, { category: string; planned: number; actual: number }>();
    for (const b of scopedBudgets) {
      if ((b.plannedAmount || 0) === 0 && (b.actualAmount || 0) === 0) continue;
      const existing = byCat.get(b.category) || { category: b.category, planned: 0, actual: 0 };
      existing.planned += b.plannedAmount || 0;
      existing.actual += b.actualAmount || 0;
      byCat.set(b.category, existing);
    }
    return Array.from(byCat.values()).slice(0, 8);
  }, [scopedBudgets]);

  function openNewBudget() {
    const defScope: EventScope = lockedEventType || (eventScope === 'wedding' ? 'wedding' : 'engagement');
    const cats = categoriesForScope(defScope);
    setEditingBudget(null);
    setBForm({
      eventType: defScope,
      name: '',
      category: cats[0],
      plannedAmount: 0,
      actualAmount: 0,
      paymentStatus: 'Unpaid',
      vendorId: '',
      notes: '',
    });
    setBudgetModalOpen(true);
  }

  function openEditBudget(item: BudgetItem) {
    setEditingBudget(item);
    setBForm({
      eventType: item.eventType || 'wedding',
      name: item.name,
      category: item.category,
      plannedAmount: item.plannedAmount || 0,
      actualAmount: item.actualAmount || 0,
      paymentStatus: item.paymentStatus,
      vendorId: item.vendorId || '',
      notes: item.notes,
    });
    setBudgetModalOpen(true);
  }

  function openNewExpense() {
    const defScope: EventScope = lockedEventType || (eventScope === 'wedding' ? 'wedding' : 'engagement');
    const cats = categoriesForScope(defScope);
    setEForm({
      eventType: defScope,
      name: '',
      category: cats[0],
      budgetId: scopedBudgets[0]?.id || '',
      amount: 0,
      date: todayJakartaISO(),
      paymentMethod: 'Bank Transfer',
      vendorId: '',
      isPaid: true,
      receiptImage: '',
      notes: '',
    });
    setExpenseModalOpen(true);
  }

  async function handleReceiptUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setEForm((prev) => ({ ...prev, receiptImage: res.url }));
      showToast('Bukti transaksi diunggah');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah bukti', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveBudget(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...bForm, eventType: lockedEventType || bForm.eventType };
      if (editingBudget) {
        await apiRequest(`/api/budgets/${editingBudget.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Pos anggaran diperbarui');
      } else {
        await apiRequest('/api/budgets', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Pos anggaran ditambahkan');
      }
      setBudgetModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan anggaran', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveExpense(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...eForm, eventType: lockedEventType || eForm.eventType }),
      });
      setExpenseModalOpen(false);
      showToast(eForm.isPaid ? 'Pembayaran dicatat' : 'Tagihan terjadwal disimpan');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat pengeluaran', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkExpensePaid(exp: ExpenseItem) {
    try {
      await apiRequest(`/api/expenses/${exp.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isPaid: true }),
      });
      showToast(`${exp.name} ditandai lunas`);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status', 'error');
    }
  }

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const endpoint = target.kind === 'budget' ? `/api/budgets/${target.id}` : `/api/expenses/${target.id}`;
    // Close right away: the item disappears optimistically and is put back
    // (with an error toast) if the delete fails.
    showToast('Data dihapus');
    setDeleteTarget(null);
    apiRequest(endpoint, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
      });
  }

  const budgetModalCategories = categoriesForScope(lockedEventType || bForm.eventType);
  const expenseModalCategories = categoriesForScope(lockedEventType || eForm.eventType);

  return (
    <div className="space-y-5">
      {/* Event Switcher */}
      {!lockedEventType && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Semua Acara' },
              { id: 'engagement', label: 'Anggaran Lamaran' },
              { id: 'wedding', label: 'Anggaran Pernikahan' },
            ] as const
          ).map((scope) => (
            <button
              key={scope.id}
              type="button"
              onClick={() => setEventScope(scope.id)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-medium whitespace-nowrap ${
                eventScope === scope.id
                  ? 'bg-[#5C6D57] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
              }`}
            >
              {scope.label}
            </button>
          ))}
        </div>
      )}

      {/* Financial KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Total Anggaran</p>
          <p className="text-lg sm:text-xl font-semibold text-[#393737] mt-1 tabular-nums truncate">
            {totals.hasBudget ? formatCompactIDR(totals.budgetBase) : 'Belum diatur'}
          </p>
          <p className="text-[11px] text-[#89847D] mt-0.5 tabular-nums">
            {totals.hasBudget ? `${formatIDR(totals.planned)} teralokasi` : 'Isi estimasi di tiap pos'}
          </p>
        </div>
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Total Pengeluaran</p>
          <p className="text-lg sm:text-xl font-semibold text-[#393737] mt-1 tabular-nums truncate">
            {formatCompactIDR(totals.paidActual)}
          </p>
          <p className="text-[11px] text-[#5C6D57] mt-0.5 tabular-nums">
            {totals.hasBudget ? `${totals.utilizationPercent}% dari anggaran` : 'sudah dibayar'}
          </p>
        </div>
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Sisa Anggaran</p>
          <p
            className={`text-lg sm:text-xl font-semibold mt-1 tabular-nums truncate ${
              !totals.hasBudget ? 'text-[#89847D]' : totals.remaining < 0 ? 'text-[#8F4A42]' : 'text-[#5C6D57]'
            }`}
          >
            {totals.hasBudget ? formatCompactIDR(totals.remaining) : '—'}
          </p>
          <p className="text-[11px] text-[#89847D] mt-0.5">
            {!totals.hasBudget ? 'muncul setelah anggaran diisi' : totals.remaining < 0 ? 'melebihi anggaran' : 'dari total anggaran'}
          </p>
        </div>
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Belum Lunas</p>
          <p className="text-lg sm:text-xl font-semibold text-[#393737] mt-1 tabular-nums truncate">
            {formatCompactIDR(totals.unpaidExpensesTotal + totals.unpaidVendorRemaining)}
          </p>
          <p className="text-[11px] text-[#89847D] mt-0.5 tabular-nums">
            {totals.unpaidList.length} tagihan
            {totals.unpaidVendorRemaining > 0 ? ` + ${formatCompactIDR(totals.unpaidVendorRemaining)} sisa vendor booked` : ''}
          </p>
        </div>
      </div>

      {/* Utilization Bar */}
      <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#89847D]">Persentase Penggunaan Anggaran</span>
          <span className="font-semibold text-[#393737] tabular-nums">
            {totals.hasBudget ? `${totals.utilizationPercent}%` : 'Anggaran belum diatur'}
          </span>
        </div>
        <div className="h-2 rounded-full bg-[#EAE3D8] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              totals.utilizationPercent > 100 ? 'bg-[#8F4A42]' : 'bg-[#5C6D57]'
            }`}
            style={{ width: `${Math.min(100, totals.utilizationPercent)}%` }}
          />
        </div>
      </div>

      {/* Spending Chart */}
      {chartData.length > 0 && (
        <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-editorial text-lg text-[#393737]">Alokasi vs Realisasi per Kategori</h3>
            <span className="text-xs text-[#89847D]">dalam IDR</span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#89847D' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v: number) => `${Math.round(v / 1_000_000)}jt`}
                  tick={{ fontSize: 11, fill: '#89847D' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => formatIDR(Number(value))}
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(57,55,55,0.1)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="planned" name="Estimasi" fill="#EAE3D8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="actual" name="Realisasi" radius={[6, 6, 0, 0]}>
                  {chartData.map((_, i) => (
                    <Cell key={i} fill="#5C6D57" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Segmented Switch + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] rounded-full border border-[#393737]/10">
          <button
            type="button"
            onClick={() => setView('budgets')}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap ${
              view === 'budgets' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
            }`}
          >
            Pos Anggaran
          </button>
          <button
            type="button"
            onClick={() => setView('expenses')}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap ${
              view === 'expenses' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
            }`}
          >
            Riwayat Bayar
          </button>
          <button
            type="button"
            onClick={() => setView('unpaid')}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap ${
              view === 'unpaid' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
            }`}
          >
            Tagihan Tertunda ({totals.unpaidList.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewBudget}
            className="min-h-[40px] px-4 rounded-full border border-[#393737]/15 bg-[#FFFFFF] text-xs font-medium text-[#393737] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Pos Budget</span>
          </button>
          <button
            type="button"
            onClick={openNewExpense}
            className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Catat Bayar</span>
          </button>
        </div>
      </div>

      {/* Views */}
      {view === 'budgets' && (
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 divide-y divide-[#393737]/8">
          {scopedBudgets.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#89847D]">Belum ada pos anggaran.</p>
          ) : (
            scopedBudgets.map((b) => {
              const pct = b.plannedAmount > 0 ? Math.min(100, Math.round((b.actualAmount / b.plannedAmount) * 100)) : 0;
              return (
                <div key={b.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#393737]">{b.name}</p>
                      <p className="text-xs text-[#89847D] mt-0.5">
                        {!lockedEventType && (
                          <span className="font-medium text-[#5C6D57]">
                            {b.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} ·{' '}
                          </span>
                        )}
                        {b.category}
                        {b.vendorName && ` · ${b.vendorName}`}
                        <span>
                          {' '}
                          · {b.paymentStatus === 'Paid' ? 'Lunas' : b.paymentStatus === 'Partial' ? 'DP / Cicilan' : 'Belum Bayar'}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center shrink-0 -mr-2">
                      <button
                        type="button"
                        onClick={() => openEditBudget(b)}
                        aria-label="Edit anggaran"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#393737]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'budget', id: b.id, name: b.name })}
                        aria-label="Hapus anggaran"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#EAE3D8] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        b.plannedAmount > 0 && b.actualAmount > b.plannedAmount ? 'bg-[#8F4A42]' : 'bg-[#5C6D57]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[#393737] font-medium">Realisasi: {formatIDR(b.actualAmount)}</span>
                    <span className="text-[#89847D]">Estimasi: {formatIDR(b.plannedAmount)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {view !== 'budgets' && (
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 divide-y divide-[#393737]/8">
          {(view === 'unpaid' ? totals.unpaidList : scopedExpenses).length === 0 ? (
            <p className="p-8 text-center text-sm text-[#89847D]">
              {view === 'unpaid' ? 'Tidak ada tagihan tertunda.' : 'Belum ada riwayat transaksi.'}
            </p>
          ) : (
            (view === 'unpaid' ? totals.unpaidList : scopedExpenses).map((exp) => (
              <div key={exp.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-[#393737] truncate">{exp.name}</p>
                    {exp.receiptImage && (
                      <button
                        type="button"
                        onClick={() => setPreviewReceipt(exp.receiptImage!)}
                        className="text-xs text-[#5C6D57] flex items-center gap-0.5 shrink-0"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>Bukti</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#89847D] mt-0.5">
                    {!lockedEventType && (
                      <span className="font-medium text-[#5C6D57]">
                        {exp.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} ·{' '}
                      </span>
                    )}
                    {exp.category} · {formatDateID(exp.date)} · {exp.paymentMethod}
                    {exp.vendorName && ` · ${exp.vendorName}`}
                  </p>
                  {!exp.isPaid && (
                    <button
                      type="button"
                      onClick={() => handleMarkExpensePaid(exp)}
                      className="mt-2 min-h-[36px] px-3.5 rounded-full bg-[#EEF1EC] text-[#5C6D57] text-xs font-medium"
                    >
                      Tandai Sudah Dibayar
                    </button>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-[#393737] tabular-nums">{formatIDR(exp.amount)}</p>
                  <p className={`text-[11px] mt-0.5 ${exp.isPaid ? 'text-[#5C6D57]' : 'text-[#8F4A42]'}`}>
                    {exp.isPaid ? 'Lunas' : 'Belum Bayar'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: 'expense', id: exp.id, name: exp.name })}
                    aria-label="Hapus transaksi"
                    className="mt-1 inline-flex items-center justify-center w-8 h-8 text-[#89847D] hover:text-[#8F4A42]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Budget Modal */}
      <BottomSheet
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title={editingBudget ? 'Edit Pos Anggaran' : 'Tambah Pos Anggaran'}
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setBudgetModalOpen(false)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="budget-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="budget-form" onSubmit={handleSaveBudget} className="space-y-4">
          {!lockedEventType && (
            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Acara</label>
              <select
                value={bForm.eventType}
                onChange={(e) => {
                  const nextType = e.target.value as EventScope;
                  const cats = categoriesForScope(nextType);
                  setBForm({
                    ...bForm,
                    eventType: nextType,
                    category: cats.includes(bForm.category) ? bForm.category : cats[0],
                  });
                }}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                <option value="engagement">Lamaran</option>
                <option value="wedding">Pernikahan</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Pos Anggaran</label>
            <input
              type="text"
              required
              value={bForm.name}
              onChange={(e) => setBForm({ ...bForm, name: e.target.value })}
              placeholder="Contoh: Dekorasi backdrop lamaran"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori</label>
            <select
              value={bForm.category}
              onChange={(e) => setBForm({ ...bForm, category: e.target.value as BudgetCategory })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {budgetModalCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">
              Estimasi Anggaran ({formatIDR(bForm.plannedAmount)})
            </label>
            <input
              type="number"
              min={0}
              step={100000}
              value={bForm.plannedAmount}
              onChange={(e) => setBForm({ ...bForm, plannedAmount: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">
              Realisasi Biaya ({formatIDR(bForm.actualAmount)})
            </label>
            <input
              type="number"
              min={0}
              step={50000}
              value={bForm.actualAmount}
              onChange={(e) => setBForm({ ...bForm, actualAmount: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Status Pembayaran</label>
            <select
              value={bForm.paymentStatus}
              onChange={(e) => setBForm({ ...bForm, paymentStatus: e.target.value as PaymentStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Unpaid">Belum Bayar</option>
              <option value="Partial">DP / Cicilan</option>
              <option value="Paid">Lunas</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Vendor Terkait (Opsional)</label>
            <select
              value={bForm.vendorId}
              onChange={(e) => setBForm({ ...bForm, vendorId: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="">— Tanpa Vendor —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.category})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Catatan</label>
            <textarea
              rows={2}
              value={bForm.notes}
              onChange={(e) => setBForm({ ...bForm, notes: e.target.value })}
              className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
        </form>
      </BottomSheet>

      {/* Expense Modal */}
      <BottomSheet
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Catat Pengeluaran / Pembayaran"
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="expense-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="expense-form" onSubmit={handleSaveExpense} className="space-y-4">
          {!lockedEventType && (
            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Acara</label>
              <select
                value={eForm.eventType}
                onChange={(e) => {
                  const nextType = e.target.value as EventScope;
                  const cats = categoriesForScope(nextType);
                  setEForm({
                    ...eForm,
                    eventType: nextType,
                    category: cats.includes(eForm.category) ? eForm.category : cats[0],
                  });
                }}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                <option value="engagement">Lamaran</option>
                <option value="wedding">Pernikahan</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Transaksi</label>
            <input
              type="text"
              required
              value={eForm.name}
              onChange={(e) => setEForm({ ...eForm, name: e.target.value })}
              placeholder="Contoh: Termin 1 Dekorasi"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori</label>
            <select
              value={eForm.category}
              onChange={(e) => setEForm({ ...eForm, category: e.target.value as BudgetCategory })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {expenseModalCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">
              Nominal ({formatIDR(eForm.amount)})
            </label>
            <input
              type="number"
              required
              min={1}
              step={50000}
              value={eForm.amount}
              onChange={(e) => setEForm({ ...eForm, amount: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Tanggal</label>
            <input
              type="date"
              value={eForm.date}
              onChange={(e) => setEForm({ ...eForm, date: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Metode Pembayaran</label>
            <select
              value={eForm.paymentMethod}
              onChange={(e) =>
                setEForm({ ...eForm, paymentMethod: e.target.value as ExpenseItem['paymentMethod'] })
              }
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Virtual Account">Virtual Account</option>
              <option value="QRIS">QRIS</option>
              <option value="Cash">Tunai</option>
              <option value="Credit Card">Kartu Kredit</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Vendor (Opsional)</label>
            <select
              value={eForm.vendorId}
              onChange={(e) => setEForm({ ...eForm, vendorId: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="">— Tanpa Vendor —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F8F6F1] cursor-pointer">
            <span className="text-sm text-[#393737]">Sudah dibayarkan (Lunas)</span>
            <input
              type="checkbox"
              checked={eForm.isPaid}
              onChange={(e) => setEForm({ ...eForm, isPaid: e.target.checked })}
              className="w-4 h-4 accent-[#5C6D57]"
            />
          </label>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Bukti Pembayaran / Struk</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs font-medium text-[#393737] cursor-pointer">
              <Paperclip className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : eForm.receiptImage ? 'Ganti Bukti Foto' : 'Unggah Foto Bukti'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleReceiptUpload} />
            </label>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(previewReceipt)}
        onClose={() => setPreviewReceipt(null)}
        title="Bukti Pembayaran"
      >
        {previewReceipt && (
          <SafeImage src={previewReceipt} alt="Bukti pembayaran" className="w-full rounded-2xl object-contain max-h-[65dvh]" />
        )}
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Hapus Data Keuangan"
        description={`Yakin ingin menghapus "${deleteTarget?.name}"?`}
      />
    </div>
  );
}
