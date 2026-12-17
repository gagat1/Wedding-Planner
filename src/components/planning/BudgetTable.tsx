import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { formatIDR } from '../../lib/formatters.ts';
import { PAYMENT_STATUS_LABEL } from '../../lib/labels.ts';
import type { BudgetItem, PaymentStatus } from '../../types/wedding.ts';
import { useToast } from '../ui/Toast.tsx';

interface BudgetTableProps {
  budgets: BudgetItem[];
  showEvent: boolean;
  onEdit: (item: BudgetItem) => void;
  onDelete: (item: BudgetItem) => void;
  onRefresh: () => Promise<void>;
}

const STATUS_CLASS: Record<PaymentStatus, string> = {
  Paid: 'bg-[#EEF1EC] text-[#5C6D57]',
  Partial: 'bg-[#FAF5EB] text-[#8E6F3A]',
  Unpaid: 'bg-[#F8F6F1] text-[#89847D]',
};

const EVENT_LABEL: Record<string, string> = { engagement: 'Lamaran', wedding: 'Pernikahan' };

function parseRupiah(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

function formatPlain(n: number): string {
  return n > 0 ? new Intl.NumberFormat('id-ID').format(n) : '';
}

/** Kolom estimasi yang bisa langsung diketik; tersimpan saat Enter atau saat fokus pindah. */
function EstimateInput({ item, onSave }: { item: BudgetItem; onSave: (item: BudgetItem, value: number) => void }) {
  const [draft, setDraft] = useState(formatPlain(item.plannedAmount || 0));

  useEffect(() => {
    setDraft(formatPlain(item.plannedAmount || 0));
  }, [item.plannedAmount]);

  function commit() {
    const value = parseRupiah(draft);
    setDraft(formatPlain(value));
    if (value !== (item.plannedAmount || 0)) onSave(item, value);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setDraft(formatPlain(item.plannedAmount || 0));
      e.currentTarget.blur();
    }
  }

  return (
    <div className="flex items-center justify-end gap-1">
      <span className="text-[11px] text-[#89847D]">Rp</span>
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        placeholder="0"
        aria-label={`Estimasi ${item.name}`}
        onChange={(e) => setDraft(formatPlain(parseRupiah(e.target.value)))}
        onBlur={commit}
        onKeyDown={onKeyDown}
        className="w-[120px] min-h-[36px] px-2.5 rounded-lg bg-transparent border border-transparent hover:border-[#393737]/12 focus:border-[#5C6D57] focus:bg-[#FFFFFF] text-right text-sm tabular-nums outline-none"
      />
    </div>
  );
}

export function BudgetTable({ budgets, showEvent, onEdit, onDelete, onRefresh }: BudgetTableProps) {
  const { showToast } = useToast();

  // Kelompokkan per acara (Lamaran dulu), lalu urutkan per kategori agar pos sejenis berdekatan.
  const groups = useMemo(() => {
    const sorted = [...budgets].sort((a, b) => {
      const ev = (a.eventType || 'wedding').localeCompare(b.eventType || 'wedding');
      if (ev !== 0) return ev;
      return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
    });
    const map = new Map<string, BudgetItem[]>();
    for (const b of sorted) {
      const key = showEvent ? b.eventType || 'wedding' : 'all';
      map.set(key, [...(map.get(key) || []), b]);
    }
    return Array.from(map.entries());
  }, [budgets, showEvent]);

  const totals = useMemo(() => {
    const planned = budgets.reduce((s, b) => s + (b.plannedAmount || 0), 0);
    const actual = budgets.reduce((s, b) => s + (b.actualAmount || 0), 0);
    return { planned, actual, diff: planned - actual };
  }, [budgets]);

  function saveEstimate(item: BudgetItem, value: number) {
    apiRequest(`/api/budgets/${item.id}`, { method: 'PUT', body: JSON.stringify({ plannedAmount: value }) })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan estimasi', 'error');
      });
  }

  function subtitle(b: BudgetItem) {
    const parts: string[] = [];
    if (b.category && b.category.toLowerCase() !== b.name.toLowerCase()) parts.push(b.category);
    if (b.vendorName) parts.push(b.vendorName);
    return parts.join(' · ');
  }

  function diffCell(b: BudgetItem) {
    const planned = b.plannedAmount || 0;
    const actual = b.actualAmount || 0;
    if (planned === 0 && actual === 0) return <span className="text-[#89847D]">—</span>;
    const diff = planned - actual;
    const over = diff < 0;
    return (
      <span className={over ? 'text-[#8F4A42] font-medium' : 'text-[#5C6D57]'}>
        {over ? '−' : ''}
        {formatIDR(Math.abs(diff))}
      </span>
    );
  }

  if (budgets.length === 0) {
    return (
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8">
        <p className="p-8 text-center text-sm text-[#89847D]">Belum ada pos anggaran.</p>
      </div>
    );
  }

  return (
    <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 overflow-hidden">
      {/* Desktop / tablet: tabel */}
      <table className="hidden md:table w-full text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-wider text-[#89847D] bg-[#F8F6F1]">
            <th className="text-left font-semibold px-4 py-2.5">Pos</th>
            <th className="text-right font-semibold px-2 py-2.5 w-[170px]">Estimasi</th>
            <th className="text-right font-semibold px-3 py-2.5 w-[140px]">Realisasi</th>
            <th className="text-right font-semibold px-3 py-2.5 w-[140px]">Selisih</th>
            <th className="text-left font-semibold px-3 py-2.5 w-[110px]">Status</th>
            <th className="w-[48px]" aria-label="Aksi" />
          </tr>
        </thead>
        {groups.map(([key, items]) => (
          <tbody key={key} className="divide-y divide-[#393737]/8">
            {showEvent && (
              <tr className="bg-[#FFFFFF]">
                <td colSpan={6} className="px-4 pt-3 pb-1 text-xs font-semibold text-[#5C6D57]">
                  {EVENT_LABEL[key] ?? key}
                </td>
              </tr>
            )}
            {items.map((b) => (
              <tr key={b.id} className="hover:bg-[#F8F6F1]/60">
                <td className="px-4 py-2">
                  <button
                    type="button"
                    onClick={() => onEdit(b)}
                    className="text-left font-medium text-[#393737] hover:underline"
                  >
                    {b.name}
                  </button>
                  {subtitle(b) && <p className="text-[11px] text-[#89847D] mt-0.5">{subtitle(b)}</p>}
                </td>
                <td className="px-2 py-1">
                  <EstimateInput item={b} onSave={saveEstimate} />
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-[#393737]">
                  {b.actualAmount ? formatIDR(b.actualAmount) : <span className="text-[#89847D]">—</span>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{diffCell(b)}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${STATUS_CLASS[b.paymentStatus]}`}>
                    {PAYMENT_STATUS_LABEL[b.paymentStatus] ?? b.paymentStatus}
                  </span>
                </td>
                <td className="pr-2 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => onDelete(b)}
                    aria-label={`Hapus ${b.name}`}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-full text-[#89847D] hover:text-[#8F4A42] hover:bg-[#FDF4F2]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot>
          <tr className="bg-[#F8F6F1] font-semibold text-[#393737] tabular-nums">
            <td className="px-4 py-3">Total</td>
            <td className="px-4 py-3 text-right">{formatIDR(totals.planned)}</td>
            <td className="px-3 py-3 text-right">{formatIDR(totals.actual)}</td>
            <td className={`px-3 py-3 text-right ${totals.diff < 0 ? 'text-[#8F4A42]' : 'text-[#5C6D57]'}`}>
              {totals.diff < 0 ? '−' : ''}
              {formatIDR(Math.abs(totals.diff))}
            </td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>

      {/* Ponsel: baris ringkas, ketuk untuk edit */}
      <div className="md:hidden divide-y divide-[#393737]/8">
        {groups.map(([key, items]) => (
          <div key={key}>
            {showEvent && (
              <p className="px-4 pt-3 pb-1 text-xs font-semibold text-[#5C6D57] bg-[#FFFFFF]">{EVENT_LABEL[key] ?? key}</p>
            )}
            <div className="divide-y divide-[#393737]/8">
              {items.map((b) => {
                const planned = b.plannedAmount || 0;
                const actual = b.actualAmount || 0;
                const over = planned > 0 && actual > planned;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onEdit(b)}
                    className="w-full text-left px-4 py-3 flex items-start justify-between gap-3 hover:bg-[#F8F6F1]/60"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#393737] truncate">{b.name}</p>
                      <p className="text-[11px] text-[#89847D] mt-0.5 truncate">
                        <span className={`px-1.5 py-0.5 rounded-full font-medium ${STATUS_CLASS[b.paymentStatus]}`}>
                          {PAYMENT_STATUS_LABEL[b.paymentStatus] ?? b.paymentStatus}
                        </span>
                        {subtitle(b) && <span className="ml-1.5">{subtitle(b)}</span>}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className={`text-sm font-semibold ${over ? 'text-[#8F4A42]' : 'text-[#393737]'}`}>
                        {actual ? formatIDR(actual) : '—'}
                      </p>
                      <p className="text-[11px] text-[#89847D]">dari {planned ? formatIDR(planned) : 'Rp 0'}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="px-4 py-3 bg-[#F8F6F1] flex items-center justify-between text-sm font-semibold tabular-nums">
          <span>Total</span>
          <span>
            {formatIDR(totals.actual)} <span className="text-[11px] font-normal text-[#89847D]">dari {formatIDR(totals.planned)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
