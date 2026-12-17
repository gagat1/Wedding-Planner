import {
  ArrowRight,
  Briefcase,
  CalendarHeart,
  Circle,
  Clock,
  Image as ImageIcon,
  Plus,
  Receipt,
  Scale,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatTaskDeadline,
  getEffectiveTaskStatus,
} from '../lib/formatters.ts';
import type { DashboardSummary } from '../types/wedding.ts';
import type { MainTab, PlanningSubModule } from '../components/layout/AppShell.tsx';

interface HomePageProps {
  summary: DashboardSummary | null;
  loading: boolean;
  onNavigateTab: (tab: MainTab) => void;
  onNavigatePlanning: (sub: PlanningSubModule) => void;
  onQuickAction: (action: 'task' | 'expense' | 'inspiration' | 'vendor' | 'compare' | 'guest') => void;
  onToggleTaskQuick: (taskId: string, currentStatus: string) => void;
}

export function HomePage({
  summary,
  loading,
  onNavigateTab,
  onNavigatePlanning,
  onQuickAction,
  onToggleTaskQuick,
}: HomePageProps) {
  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-52 rounded-3xl bg-[#EAE3D8]/60 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-40 rounded-2xl bg-[#FFFFFF] animate-pulse" />
          <div className="h-40 rounded-2xl bg-[#FFFFFF] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!summary) return null;

  const {
    wedding,
    engagementDaysRemaining,
    weddingDaysRemaining,
    tasks,
    budget,
    upcomingVendorPayments = [],
    counts,
    recentActivities,
  } = summary;

  const nearDeadlineIds = new Set((tasks.nearDeadline || []).map((t) => t.id));

  const combinedBudgetCap =
    (budget.estimatedEngagementBudget || 0) + (budget.estimatedTotalBudget || 0) || budget.totalPlanned || 0;
  const utilClamped = Math.min(100, Math.max(0, budget.utilizationPercent));

  return (
    <div className="space-y-6">
      {/* Couple Profile Header & Two Separate Countdowns */}
      <section className="space-y-3">
        <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#89847D]">Perjalanan Kita</p>
            <h2 className="font-editorial text-2xl sm:text-3xl text-[#393737] mt-0.5">
              {wedding.brideName} &amp; {wedding.groomName}
            </h2>
            <p className="text-xs text-[#89847D] mt-1">
              {wedding.weddingTheme || 'Rencana Lamaran & Pernikahan'}
              {` · Lamaran ${
                wedding.engagementDate
                  ? formatDateID(wedding.engagementDate)
                  : wedding.engagementTargetMonth || 'Januari 2027'
              }`}
              {` · Nikah ${
                wedding.weddingDate
                  ? formatDateID(wedding.weddingDate)
                  : wedding.weddingTargetMonth || 'Mei 2027'
              }`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePlanning('journey')}
            className="min-h-[42px] px-4 rounded-full bg-[#EEF1EC] text-[#5C6D57] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <CalendarHeart className="w-4 h-4" />
            <span>Lini Masa Perjalanan</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Two Separate Event Countdown Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onNavigatePlanning('engagement')}
            className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 text-left hover:bg-[#EAE3D8]/20 transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.03)]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#89847D]">
                {wedding.engagementName || 'Lamaran Kami'} · {wedding.engagementStatus || 'Persiapan'}
              </p>
              <ArrowRight className="w-4 h-4 text-[#5C6D57] shrink-0" />
            </div>
            {engagementDaysRemaining !== null ? (
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-editorial text-3xl text-[#393737] tabular-nums">
                  {engagementDaysRemaining}
                </span>
                <span className="text-xs text-[#5C6D57] font-medium">hari lagi</span>
              </div>
            ) : (
              <div className="mt-2">
                <p className="font-editorial text-2xl text-[#393737]">
                  {wedding.engagementTargetMonth || 'Januari 2027'}
                </p>
                <p className="text-xs text-[#89847D] mt-0.5">Menunggu tanggal ditentukan</p>
              </div>
            )}
            <p className="text-xs text-[#89847D] mt-1.5 truncate">
              {[wedding.engagementDate ? formatDateID(wedding.engagementDate) : '', wedding.engagementVenue]
                .filter(Boolean)
                .join(' · ') || 'Atur tanggal & lokasi di Rencana Lamaran'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePlanning('wedding')}
            className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 text-left hover:bg-[#EAE3D8]/20 transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.03)]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#89847D]">
                {wedding.weddingName || 'Hari Pernikahan Kami'} · {wedding.weddingStatus || 'Persiapan'}
              </p>
              <ArrowRight className="w-4 h-4 text-[#5C6D57] shrink-0" />
            </div>
            {weddingDaysRemaining !== null ? (
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-editorial text-3xl text-[#393737] tabular-nums">
                  {weddingDaysRemaining}
                </span>
                <span className="text-xs text-[#5C6D57] font-medium">hari lagi</span>
              </div>
            ) : (
              <div className="mt-2">
                <p className="font-editorial text-2xl text-[#393737]">
                  {wedding.weddingTargetMonth || 'Mei 2027'}
                </p>
                <p className="text-xs text-[#89847D] mt-0.5">Menunggu tanggal ditentukan</p>
              </div>
            )}
            <p className="text-xs text-[#89847D] mt-1.5 truncate">
              {[
                wedding.weddingDate ? formatDateID(wedding.weddingDate) : '',
                wedding.receptionLocation || wedding.akadLocation,
              ]
                .filter(Boolean)
                .join(' · ') || 'Atur tanggal & lokasi di Rencana Pernikahan'}
            </p>
          </button>
        </div>

      </section>

      {/* Quick Actions Horizontal Touch Strip */}
      <section aria-label="Aksi cepat">
        <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => onQuickAction('task')}
            className="min-h-[44px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:opacity-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Tugas</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction('expense')}
            className="min-h-[44px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-[#393737] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#EAE3D8]/40"
          >
            <Wallet className="w-3.5 h-3.5 text-[#5C6D57]" />
            <span>Catat Pengeluaran</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction('inspiration')}
            className="min-h-[44px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-[#393737] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#EAE3D8]/40"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#5C6D57]" />
            <span>Simpan Inspirasi</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction('vendor')}
            className="min-h-[44px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-[#393737] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#EAE3D8]/40"
          >
            <Briefcase className="w-3.5 h-3.5 text-[#5C6D57]" />
            <span>Tambah Vendor</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction('compare')}
            className="min-h-[44px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-[#393737] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#EAE3D8]/40"
          >
            <Scale className="w-3.5 h-3.5 text-[#5C6D57]" />
            <span>Bandingkan Vendor</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction('guest')}
            className="min-h-[44px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-[#393737] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#EAE3D8]/40"
          >
            <Users className="w-3.5 h-3.5 text-[#5C6D57]" />
            <span>Tambah Tamu</span>
          </button>
        </div>
      </section>

      {/* Upcoming Tasks & Recent Activities */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-[#393737]/6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-editorial text-xl text-[#393737] flex items-center gap-2">
              <span>Tugas Mendatang</span>
              {tasks.overdue > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#FDF4F2] text-[#8F4A42] text-[11px] font-sans font-medium tabular-nums">
                  {tasks.overdue} terlambat
                </span>
              )}
            </h3>
            <button
              type="button"
              onClick={() => onNavigatePlanning('checklist')}
              className="text-xs font-medium text-[#5C6D57] hover:underline"
            >
              Lihat semua
            </button>
          </div>

          {tasks.upcoming.length === 0 ? (
            <p className="text-sm text-[#89847D] py-6 text-center">Semua tugas persiapan sudah selesai.</p>
          ) : (
            <div className="divide-y divide-[#393737]/8">
              {tasks.upcoming.map((task) => {
                const eff = getEffectiveTaskStatus(task);
                return (
                  <div key={task.id} className="py-3 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleTaskQuick(task.id, task.status)}
                      aria-label={`Tandai selesai ${task.title}`}
                      className="min-w-[44px] min-h-[44px] -ml-2 -my-2 flex items-center justify-center text-[#89847D] hover:text-[#5C6D57]"
                    >
                      <Circle className="w-5 h-5" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#393737] truncate">{task.title}</p>
                      <div className="flex items-center gap-2 text-xs text-[#89847D] mt-0.5 flex-wrap">
                        <span className="font-medium text-[#5C6D57]">
                          {task.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTaskDeadline(task)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            eff === 'Terlambat' || task.priority === 'Tinggi'
                              ? 'text-[#8F4A42] font-medium'
                              : ''
                          }
                        >
                          {eff === 'Terlambat' ? 'Terlambat' : `Prioritas ${task.priority.toLowerCase()}`}
                        </span>
                        {eff !== 'Terlambat' && nearDeadlineIds.has(task.id) && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#FAF5EB] text-[#8E6F3A] text-[10px] font-medium">
                            Segera
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-[#FFFFFF] rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-[#393737]/6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-editorial text-xl text-[#393737]">Aktivitas Terbaru</h3>
            <Clock className="w-4 h-4 text-[#89847D]" />
          </div>

          {recentActivities.length === 0 ? (
            <p className="text-sm text-[#89847D] py-6 text-center">Belum ada aktivitas tercatat.</p>
          ) : (
            <div className="divide-y divide-[#393737]/8">
              {recentActivities.slice(0, 6).map((act) => (
                <div key={act.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#393737] truncate">{act.title}</p>
                    <span className="text-[11px] text-[#89847D] shrink-0">{formatDateID(act.timestamp)}</span>
                  </div>
                  <p className="text-xs text-[#89847D] mt-0.5">{act.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Overall Progress & Financial Overview Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Overall & Split Checklist Progress Card */}
        <div className="bg-[#FFFFFF] rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-[#393737]/6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#89847D]">Progres Keseluruhan</p>
              <h3 className="font-editorial text-2xl text-[#393737] mt-0.5 tabular-nums">
                {tasks.progressPercent}% Selesai
              </h3>
              <p className="text-xs text-[#89847D] mt-0.5 tabular-nums">
                {tasks.completed} dari {tasks.total} tugas · {tasks.overdue > 0 ? `${tasks.overdue} terlewat` : `${tasks.pending} tersisa`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigatePlanning('checklist')}
              className="min-h-[40px] px-3 rounded-full text-xs font-medium text-[#5C6D57] hover:bg-[#EEF1EC] flex items-center gap-1 whitespace-nowrap"
            >
              <span>Checklist</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-4 h-2 w-full rounded-full bg-[#EAE3D8] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#5C6D57] transition-all duration-300"
              style={{ width: `${tasks.progressPercent}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 pt-3 border-t border-[#393737]/8">
            <button
              type="button"
              onClick={() => onNavigatePlanning('engagement')}
              className="text-left p-2.5 rounded-xl bg-[#F8F6F1] hover:bg-[#EAE3D8]/50 transition-colors"
            >
              <p className="text-[11px] text-[#89847D]">Lamaran</p>
              <p className="text-base font-semibold text-[#393737] tabular-nums mt-0.5">
                {tasks.engagementProgressPercent}%
              </p>
              <p className="text-[11px] text-[#5C6D57] tabular-nums">
                {tasks.engagementCompleted}/{tasks.engagementTotal} tugas
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigatePlanning('wedding')}
              className="text-left p-2.5 rounded-xl bg-[#F8F6F1] hover:bg-[#EAE3D8]/50 transition-colors"
            >
              <p className="text-[11px] text-[#89847D]">Pernikahan</p>
              <p className="text-base font-semibold text-[#393737] tabular-nums mt-0.5">
                {tasks.weddingProgressPercent}%
              </p>
              <p className="text-[11px] text-[#5C6D57] tabular-nums">
                {tasks.weddingCompleted}/{tasks.weddingTotal} tugas
              </p>
            </button>
          </div>
        </div>

        {/* Financial Overview Card (Engagement + Wedding + Combined) */}
        <div className="bg-[#FFFFFF] rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-[#393737]/6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#89847D]">Ringkasan Keuangan Gabungan</p>
              <h3 className="font-editorial text-2xl text-[#393737] mt-0.5 tabular-nums">
                {formatCompactIDR(budget.totalActual)}
              </h3>
              <p className="text-xs text-[#89847D] mt-0.5 tabular-nums">
                {combinedBudgetCap > 0
                  ? `dari estimasi ${formatIDR(combinedBudgetCap)} (${budget.utilizationPercent}%)`
                  : 'Atur estimasi anggaran tiap pos di menu Anggaran'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigatePlanning('budget')}
              className="min-h-[40px] px-3 rounded-full text-xs font-medium text-[#5C6D57] hover:bg-[#EEF1EC] flex items-center gap-1 whitespace-nowrap"
            >
              <span>Anggaran</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-4 h-2 w-full rounded-full bg-[#EAE3D8] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                budget.utilizationPercent > 100 ? 'bg-[#8F4A42]' : 'bg-[#9AA895]'
              }`}
              style={{ width: `${utilClamped}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 pt-3 border-t border-[#393737]/8 text-xs tabular-nums">
            <div className="p-2.5 rounded-xl bg-[#F8F6F1]">
              <p className="text-[11px] text-[#89847D]">Lamaran</p>
              <p className="text-sm font-semibold text-[#393737] mt-0.5">
                {formatCompactIDR(budget.engagementActual)}
              </p>
              <p className="text-[11px] text-[#89847D]">
                rencana {formatCompactIDR(budget.engagementPlanned || budget.estimatedEngagementBudget)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F8F6F1]">
              <p className="text-[11px] text-[#89847D]">Pernikahan</p>
              <p className="text-sm font-semibold text-[#393737] mt-0.5">
                {formatCompactIDR(budget.weddingActual)}
              </p>
              <p className="text-[11px] text-[#89847D]">
                rencana {formatCompactIDR(budget.weddingPlanned || budget.estimatedTotalBudget)}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs tabular-nums text-[#89847D]">
            <span>
              Sisa Dana:{' '}
              {budget.totalPlanned + budget.estimatedEngagementBudget + budget.estimatedTotalBudget > 0 ? (
                <strong className={budget.remaining < 0 ? 'text-[#8F4A42]' : 'text-[#5C6D57]'}>
                  {formatCompactIDR(budget.remaining)}
                </strong>
              ) : (
                <strong className="text-[#89847D]">anggaran belum diatur</strong>
              )}
            </span>
            <span>
              {budget.unpaidExpensesCount} tagihan
              {budget.unpaidVendorRemaining > 0 ? ` · ${formatCompactIDR(budget.unpaidVendorRemaining)} sisa vendor booked` : ''}
            </span>
          </div>
        </div>
      </section>

      {/* Jadwal pembayaran vendor booked (tugas mendesak sudah ada di "Tugas Mendatang") */}
      {upcomingVendorPayments.length > 0 && (
        <section>
            <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-lg text-[#393737] flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#5C6D57]" />
                  <span>Jadwal Pembayaran</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigatePlanning('budget')}
                  className="text-xs font-medium text-[#5C6D57]"
                >
                  Anggaran →
                </button>
              </div>
              <div className="space-y-2">
                {upcomingVendorPayments.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-xl bg-[#F8F6F1] flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#393737] truncate">{p.title}</p>
                      <p className="text-[11px] text-[#89847D] truncate">{p.subtitle}</p>
                    </div>
                    <span className="font-semibold text-[#393737] shrink-0">{formatCompactIDR(p.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
        </section>
      )}

      {/* Secondary Snapshot Row */}
      <section className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('vendors')}
          className="bg-[#FFFFFF] rounded-2xl p-4 text-left border border-[#393737]/6 hover:bg-[#EAE3D8]/25 transition-colors"
        >
          <p className="text-xs text-[#89847D]">Vendor</p>
          <p className="text-xl font-semibold text-[#393737] mt-1 tabular-nums">
            {counts.bookedVendors}/{counts.vendors}
          </p>
          <p className="text-[11px] text-[#5C6D57] mt-0.5">Sudah Booked</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigatePlanning('guests')}
          className="bg-[#FFFFFF] rounded-2xl p-4 text-left border border-[#393737]/6 hover:bg-[#EAE3D8]/25 transition-colors"
        >
          <p className="text-xs text-[#89847D]">Tamu RSVP</p>
          <p className="text-xl font-semibold text-[#393737] mt-1 tabular-nums">{counts.guestsAttending}</p>
          <p className="text-[11px] text-[#89847D] mt-0.5">dari {counts.guestsInvited} undangan</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('inspiration')}
          className="bg-[#FFFFFF] rounded-2xl p-4 text-left border border-[#393737]/6 hover:bg-[#EAE3D8]/25 transition-colors"
        >
          <p className="text-xs text-[#89847D]">Inspirasi</p>
          <p className="text-xl font-semibold text-[#393737] mt-1 tabular-nums">{counts.inspirations}</p>
          <p className="text-[11px] text-[#89847D] mt-0.5">Tersimpan</p>
        </button>
      </section>

    </div>
  );
}
