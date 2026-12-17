import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calendar,
  CheckSquare,
  Compass,
  FileText,
  Gift,
  Image as ImageIcon,
  MapPin,
  Pencil,
  Users,
  Wallet,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api.ts';
import {
  daysUntilJakartaNullable,
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatTaskDeadline,
} from '../../lib/formatters.ts';
import { VENDOR_STATUS_LABEL, labelOf } from '../../lib/labels.ts';
import type {
  BudgetItem,
  EngagementEventType,
  EventScope,
  ExpenseItem,
  Guest,
  Inspiration,
  MaharSeserahanItem,
  RundownEvent,
  TaskItem,
  Vendor,
  Wedding,
  WeddingDocument,
} from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { useToast } from '../ui/Toast.tsx';
import { BudgetModule } from './BudgetModule.tsx';
import { ChecklistModule } from './ChecklistModule.tsx';
import { GuestsModule } from './GuestsModule.tsx';
import { DocumentsModule, MaharSeserahanModule, RundownModule } from './SecondaryPlanningModules.tsx';

type EventSection =
  | 'overview'
  | 'checklist'
  | 'budget'
  | 'inspirations'
  | 'vendors'
  | 'guests'
  | 'rundown'
  | 'documents'
  | 'mahar';

const ENGAGEMENT_TYPES: EngagementEventType[] = [
  'Intimate Family Gathering',
  'Traditional Engagement',
  'Formal Engagement',
  'Engagement Party',
  'Engagement with Decoration',
];

interface EventPlannerViewProps {
  eventType: EventScope;
  wedding: Wedding;
  tasks: TaskItem[];
  budgets: BudgetItem[];
  expenses: ExpenseItem[];
  inspirations: Inspiration[];
  vendors: Vendor[];
  guests: Guest[];
  items: MaharSeserahanItem[];
  documents: WeddingDocument[];
  events: RundownEvent[];
  onRefresh: () => Promise<void>;
  onOpenInspirationTab: () => void;
  onOpenVendorTab: () => void;
}

export function EventPlannerView({
  eventType,
  wedding,
  tasks,
  budgets,
  expenses,
  inspirations,
  vendors,
  guests,
  items,
  documents,
  events,
  onRefresh,
  onOpenInspirationTab,
  onOpenVendorTab,
}: EventPlannerViewProps) {
  const { showToast } = useToast();
  const isEngagement = eventType === 'engagement';
  const [section, setSection] = useState<EventSection>('overview');
  const [profileOpen, setProfileOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [rescheduling, setRescheduling] = useState(false);

  const [engForm, setEngForm] = useState({
    engagementName: wedding.engagementName || 'Lamaran Kami',
    engagementTargetMonth: wedding.engagementTargetMonth || 'Januari 2027',
    engagementStatus: wedding.engagementStatus || 'Persiapan',
    engagementDate: wedding.engagementDate || '',
    engagementStartTime: wedding.engagementStartTime || '',
    engagementEndTime: wedding.engagementEndTime || '',
    engagementVenue: wedding.engagementVenue || '',
    engagementAddress: wedding.engagementAddress || '',
    engagementEventType: (wedding.engagementEventType || 'Intimate Family Gathering') as EngagementEventType,
    engagementTheme: wedding.engagementTheme || '',
    engagementDressCode: wedding.engagementDressCode || '',
    engagementExpectedGuests: wedding.engagementExpectedGuests ?? 0,
    engagementGroomGuests: wedding.engagementGroomGuests ?? 0,
    engagementBrideGuests: wedding.engagementBrideGuests ?? 0,
    estimatedEngagementBudget: wedding.estimatedEngagementBudget ?? 0,
    engagementNotes: wedding.engagementNotes || '',
  });

  const [wedForm, setWedForm] = useState({
    weddingName: wedding.weddingName || 'Hari Pernikahan Kami',
    weddingTargetMonth: wedding.weddingTargetMonth || 'Mei 2027',
    weddingStatus: wedding.weddingStatus || 'Persiapan',
    weddingDate: wedding.weddingDate || '',
    akadDate: wedding.akadDate || '',
    receptionDate: wedding.receptionDate || '',
    akadLocation: wedding.akadLocation || '',
    receptionLocation: wedding.receptionLocation || '',
    weddingTheme: wedding.weddingTheme || '',
    weddingDressCode: wedding.weddingDressCode || '',
    estimatedGuestCount: wedding.estimatedGuestCount ?? 0,
    estimatedTotalBudget: wedding.estimatedTotalBudget ?? 0,
    weddingNotes: wedding.weddingNotes || '',
  });

  function openEditProfile() {
    if (isEngagement) {
      setEngForm({
        engagementName: wedding.engagementName || 'Lamaran Kami',
        engagementTargetMonth: wedding.engagementTargetMonth || 'Januari 2027',
        engagementStatus: wedding.engagementStatus || 'Persiapan',
        engagementDate: wedding.engagementDate || '',
        engagementStartTime: wedding.engagementStartTime || '',
        engagementEndTime: wedding.engagementEndTime || '',
        engagementVenue: wedding.engagementVenue || '',
        engagementAddress: wedding.engagementAddress || '',
        engagementEventType: (wedding.engagementEventType || 'Intimate Family Gathering') as EngagementEventType,
        engagementTheme: wedding.engagementTheme || '',
        engagementDressCode: wedding.engagementDressCode || '',
        engagementExpectedGuests: wedding.engagementExpectedGuests ?? 0,
        engagementGroomGuests: wedding.engagementGroomGuests ?? 0,
        engagementBrideGuests: wedding.engagementBrideGuests ?? 0,
        estimatedEngagementBudget: wedding.estimatedEngagementBudget ?? 0,
        engagementNotes: wedding.engagementNotes || '',
      });
    } else {
      setWedForm({
        weddingName: wedding.weddingName || 'Hari Pernikahan Kami',
        weddingTargetMonth: wedding.weddingTargetMonth || 'Mei 2027',
        weddingStatus: wedding.weddingStatus || 'Persiapan',
        weddingDate: wedding.weddingDate || '',
        akadDate: wedding.akadDate || '',
        receptionDate: wedding.receptionDate || '',
        akadLocation: wedding.akadLocation || '',
        receptionLocation: wedding.receptionLocation || '',
        weddingTheme: wedding.weddingTheme || '',
        weddingDressCode: wedding.weddingDressCode || '',
        estimatedGuestCount: wedding.estimatedGuestCount ?? 0,
        estimatedTotalBudget: wedding.estimatedTotalBudget ?? 0,
        weddingNotes: wedding.weddingNotes || '',
      });
    }
    setProfileOpen(true);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/wedding', {
        method: 'PUT',
        body: JSON.stringify(isEngagement ? engForm : wedForm),
      });
      setProfileOpen(false);
      showToast(isEngagement ? 'Profil lamaran disimpan' : 'Profil pernikahan disimpan');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil acara', 'error');
    } finally {
      setSaving(false);
    }
  }

  const eventTasks = useMemo(() => tasks.filter((t) => t.eventType === eventType), [tasks, eventType]);
  const eventBudgets = useMemo(() => budgets.filter((b) => b.eventType === eventType), [budgets, eventType]);
  const eventExpenses = useMemo(() => expenses.filter((e) => e.eventType === eventType), [expenses, eventType]);
  const eventGuests = useMemo(() => guests.filter((g) => g.eventType === eventType), [guests, eventType]);
  const eventRundown = useMemo(() => events.filter((ev) => ev.eventType === eventType), [events, eventType]);
  const eventInspirations = useMemo(
    () =>
      inspirations.filter(
        (i) => i.eventScopes?.includes(eventType) || i.eventScopes?.includes('general'),
      ),
    [inspirations, eventType],
  );
  const eventVendors = useMemo(
    () => vendors.filter((v) => v.eventAssociation === eventType || v.eventAssociation === 'both'),
    [vendors, eventType],
  );

  const daysLeft = daysUntilJakartaNullable(isEngagement ? wedding.engagementDate : wedding.weddingDate);
  const activeTasks = eventTasks;
  const completedTasks = activeTasks.filter((t) => t.status === 'Selesai');
  const taskPercent = activeTasks.length > 0 ? Math.round((completedTasks.length / activeTasks.length) * 100) : 0;

  const conflictingEngagementTasks = useMemo(() => {
    if (!isEngagement || !wedding.engagementDate) return [];
    return eventTasks.filter(
      (t) =>
        t.status !== 'Selesai' &&
        !t.isDateTbd &&
        Boolean(t.deadline) &&
        t.deadline > wedding.engagementDate!,
    );
  }, [isEngagement, wedding.engagementDate, eventTasks]);

  async function handleAutoRescheduleEngagement() {
    if (!wedding.engagementDate) return;
    setRescheduling(true);
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/tasks/reschedule-engagement', {
        method: 'POST',
        body: JSON.stringify({ engagementDate: wedding.engagementDate }),
      });
      await onRefresh();
      showToast(
        res.updatedCount > 0
          ? `${res.updatedCount} deadline tugas lamaran berhasil dimajukan`
          : 'Jadwal tugas lamaran sudah sesuai',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjadwalkan ulang tugas', 'error');
    } finally {
      setRescheduling(false);
    }
  }

  const budgetPlannedSum = eventBudgets.reduce((s, b) => s + (b.plannedAmount || 0), 0);
  const estimatedBudget = (isEngagement ? wedding.estimatedEngagementBudget : wedding.estimatedTotalBudget) || budgetPlannedSum;
  const paidExpTotal = eventExpenses.filter((e) => e.isPaid).reduce((s, e) => s + e.amount, 0);
  const budgetActualSum = eventBudgets.reduce((s, b) => s + (b.actualAmount || 0), 0);
  const totalActual = Math.max(paidExpTotal, budgetActualSum);

  const sectionTabs: { id: EventSection; label: string; icon: typeof Compass }[] = [
    { id: 'overview', label: 'Ringkasan', icon: Compass },
    { id: 'checklist', label: `Checklist (${activeTasks.length})`, icon: CheckSquare },
    { id: 'budget', label: 'Anggaran', icon: Wallet },
    { id: 'inspirations', label: `Inspirasi (${eventInspirations.length})`, icon: ImageIcon },
    { id: 'vendors', label: `Vendor (${eventVendors.length})`, icon: Briefcase },
    { id: 'guests', label: `Tamu (${eventGuests.length})`, icon: Users },
    { id: 'rundown', label: `Rundown (${eventRundown.length})`, icon: Calendar },
    ...(isEngagement
      ? []
      : [
          { id: 'documents' as const, label: `Dokumen (${documents.length})`, icon: FileText },
          { id: 'mahar' as const, label: 'Mahar', icon: Gift },
        ]),
  ];

  return (
    <div className="space-y-5">
      {/* Event Hero Summary Card */}
      <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#5C6D57] font-medium">
              {isEngagement ? 'Lamaran' : 'Pernikahan'} ·{' '}
              {(isEngagement ? wedding.engagementStatus : wedding.weddingStatus) || 'Persiapan'}
            </p>
            <h2 className="font-editorial text-2xl text-[#393737] mt-0.5">
              {isEngagement
                ? wedding.engagementName || 'Lamaran Kami'
                : wedding.weddingName || 'Hari Pernikahan Kami'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#89847D] mt-1">
              <span>
                {isEngagement
                  ? wedding.engagementDate
                    ? formatDateID(wedding.engagementDate)
                    : `${wedding.engagementTargetMonth || 'Januari 2027'} · Menunggu tanggal ditentukan`
                  : wedding.weddingDate
                    ? formatDateID(wedding.weddingDate)
                    : `${wedding.weddingTargetMonth || 'Mei 2027'} · Menunggu tanggal ditentukan`}
              </span>
              {(isEngagement ? wedding.engagementVenue : wedding.receptionLocation || wedding.akadLocation) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {isEngagement ? wedding.engagementVenue : wedding.receptionLocation || wedding.akadLocation}
                  </span>
                </>
              )}
              {(isEngagement ? wedding.engagementTheme : wedding.weddingTheme) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{isEngagement ? wedding.engagementTheme : wedding.weddingTheme}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right pr-2">
              {daysLeft !== null ? (
                <p className="font-editorial text-2xl text-[#393737] tabular-nums">
                  {daysLeft} <span className="text-xs font-sans text-[#5C6D57]">hari lagi</span>
                </p>
              ) : (
                <p className="text-xs text-[#89847D]">
                  Target {isEngagement ? wedding.engagementTargetMonth || 'Januari 2027' : wedding.weddingTargetMonth || 'Mei 2027'}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={openEditProfile}
              className="min-h-[40px] px-4 rounded-full border border-[#393737]/15 text-xs font-medium text-[#393737] flex items-center gap-1.5 hover:bg-[#F8F6F1]"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Detail</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#393737]/8 text-xs tabular-nums">
          <div>
            <p className="text-[#89847D]">Progres Tugas</p>
            <p className="text-base font-semibold text-[#393737] mt-0.5">{taskPercent}%</p>
            <p className="text-[11px] text-[#89847D]">
              {completedTasks.length}/{activeTasks.length} selesai
            </p>
          </div>
          <div>
            <p className="text-[#89847D]">Dana Terpakai</p>
            <p className="text-base font-semibold text-[#393737] mt-0.5">{formatCompactIDR(totalActual)}</p>
            <p className="text-[11px] text-[#89847D]">batas {formatCompactIDR(estimatedBudget)}</p>
          </div>
          <div>
            <p className="text-[#89847D]">Target Tamu</p>
            <p className="text-base font-semibold text-[#393737] mt-0.5">
              {isEngagement ? wedding.engagementExpectedGuests || 0 : wedding.estimatedGuestCount || 0} org
            </p>
            <p className="text-[11px] text-[#5C6D57]">{eventVendors.length} vendor terkait</p>
          </div>
        </div>
      </div>

      {/* Inner Section Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {sectionTabs.map((t) => {
          const Icon = t.icon;
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                active ? 'bg-[#5C6D57] text-white' : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Section Content */}
      {section === 'overview' && (
        <div className="space-y-4">
          {conflictingEngagementTasks.length > 0 && wedding.engagementDate && (
            <div className="bg-[#FDF4F2] border border-[#8F4A42]/25 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#8F4A42] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#8F4A42]">
                    {conflictingEngagementTasks.length} tugas lamaran melewati tanggal acara ({formatDateID(wedding.engagementDate)})
                  </p>
                  <p className="text-xs text-[#393737]/80 mt-0.5">
                    Tanggal lamaran lebih awal daripada beberapa deadline tugas. Majukan deadline tugas otomatis agar persiapan selesai tepat waktu.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={rescheduling}
                onClick={handleAutoRescheduleEngagement}
                className="min-h-[44px] w-full sm:w-auto px-5 rounded-full bg-[#8F4A42] text-white text-xs font-semibold disabled:opacity-50"
              >
                {rescheduling ? 'Menjadwalkan Ulang...' : 'Majukan Deadline Tugas Otomatis'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Event Details Snapshot */}
            <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 space-y-3">
              <h3 className="font-editorial text-xl text-[#393737]">
                {isEngagement ? 'Rincian Acara Lamaran' : 'Rincian Acara Pernikahan'}
              </h3>
              {isEngagement ? (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Target &amp; Status</span>
                    <span className="font-medium text-[#393737]">
                      {wedding.engagementTargetMonth || 'Januari 2027'} · {wedding.engagementStatus || 'Persiapan'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Format Acara</span>
                    <span className="font-medium text-[#393737]">{wedding.engagementEventType || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Waktu</span>
                    <span className="font-medium text-[#393737] tabular-nums">
                      {wedding.engagementStartTime || '—'} – {wedding.engagementEndTime || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Dress Code</span>
                    <span className="font-medium text-[#393737]">{wedding.engagementDressCode || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Pembagian Tamu Keluarga</span>
                    <span className="font-medium text-[#393737] tabular-nums">
                      Pria {wedding.engagementGroomGuests || 0} · Wanita {wedding.engagementBrideGuests || 0}
                    </span>
                  </div>
                  {wedding.engagementNotes && (
                    <p className="text-[#89847D] pt-1">{wedding.engagementNotes}</p>
                  )}
                  {wedding.engagementAddress && (
                    <p className="text-[#89847D] pt-1">Alamat: {wedding.engagementAddress}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Target &amp; Status</span>
                    <span className="font-medium text-[#393737]">
                      {wedding.weddingTargetMonth || 'Mei 2027'} · {wedding.weddingStatus || 'Persiapan'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Akad Nikah</span>
                    <span className="font-medium text-[#393737]">
                      {wedding.akadDate ? formatDateID(wedding.akadDate) : 'Menunggu tanggal'} ·{' '}
                      {wedding.akadLocation || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Resepsi</span>
                    <span className="font-medium text-[#393737]">
                      {wedding.receptionDate ? formatDateID(wedding.receptionDate) : 'Menunggu tanggal'} ·{' '}
                      {wedding.receptionLocation || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Dress Code</span>
                    <span className="font-medium text-[#393737]">{wedding.weddingDressCode || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#393737]/6">
                    <span className="text-[#89847D]">Estimasi Anggaran</span>
                    <span className="font-medium text-[#393737] tabular-nums">
                      {formatIDR(estimatedBudget)}
                    </span>
                  </div>
                  {wedding.weddingNotes && <p className="text-[#89847D] pt-1">{wedding.weddingNotes}</p>}
                </div>
              )}
            </div>

            {/* Upcoming Event Tasks Snapshot */}
            <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-xl text-[#393737]">Tugas Prioritas</h3>
                <button
                  type="button"
                  onClick={() => setSection('checklist')}
                  className="text-xs font-medium text-[#5C6D57] flex items-center gap-1"
                >
                  <span>Semua Tugas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-[#393737]/8">
                {activeTasks
                  .filter((t) => t.status !== 'Selesai')
                  .slice(0, 4)
                  .map((task) => (
                    <div key={task.id} className="py-2.5">
                      <p className="text-sm font-medium text-[#393737] truncate">{task.title}</p>
                      <p className="text-xs text-[#89847D] mt-0.5">
                        {formatTaskDeadline(task)} · {task.priority} · {task.assignedPerson}
                      </p>
                    </div>
                  ))}
                {activeTasks.filter((t) => t.status !== 'Selesai').length === 0 && (
                  <p className="text-xs text-[#89847D] py-4">Semua tugas untuk acara ini telah selesai.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'checklist' && (
        <ChecklistModule
          tasks={eventTasks}
          lockedEventType={eventType}
          engagementDate={wedding.engagementDate}
          onRefresh={onRefresh}
        />
      )}

      {section === 'budget' && (
        <BudgetModule
          budgets={eventBudgets}
          expenses={eventExpenses}
          vendors={eventVendors}
          estimatedTotalBudget={estimatedBudget}
          estimatedEngagementBudget={wedding.estimatedEngagementBudget}
          lockedEventType={eventType}
          onRefresh={onRefresh}
        />
      )}

      {section === 'inspirations' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#89847D]">
              {eventInspirations.length} inspirasi terhubung dengan {isEngagement ? 'Lamaran' : 'Pernikahan'}
            </p>
            <button
              type="button"
              onClick={onOpenInspirationTab}
              className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <span>Kelola di Galeri Inspirasi</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {eventInspirations.map((insp) => (
              <div
                key={insp.id}
                onClick={onOpenInspirationTab}
                className="bg-[#FFFFFF] rounded-2xl overflow-hidden border border-[#393737]/8 cursor-pointer"
              >
                <SafeImage
                  src={insp.coverImage || insp.media[0]?.url}
                  alt={insp.title}
                  className="w-full h-36 object-cover bg-[#EAE3D8]"
                />
                <div className="p-3">
                  <p className="text-xs font-semibold text-[#393737] line-clamp-1">{insp.title}</p>
                  <p className="text-[11px] text-[#89847D] mt-0.5">{insp.category}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'vendors' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#89847D]">
              {eventVendors.length} vendor bertugas untuk {isEngagement ? 'Lamaran' : 'Pernikahan'}
            </p>
            <button
              type="button"
              onClick={onOpenVendorTab}
              className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <span>Kelola di Direktori Vendor</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {eventVendors.map((v) => (
              <div
                key={v.id}
                onClick={onOpenVendorTab}
                className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8 flex items-center gap-3 cursor-pointer"
              >
                <SafeImage
                  src={v.coverImage}
                  alt={v.name}
                  className="w-14 h-14 rounded-xl object-cover bg-[#EAE3D8] shrink-0"
                  fallbackLabel={v.name.slice(0, 2)}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#89847D]">
                    {v.category} · <span className="text-[#5C6D57] font-medium">{labelOf(VENDOR_STATUS_LABEL, v.status)}</span>
                  </p>
                  <p className="text-sm font-semibold text-[#393737] truncate">{v.name}</p>
                  <p className="text-xs text-[#89847D] tabular-nums">
                    {formatCompactIDR(v.negotiatedPrice || v.quotationPrice)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'guests' && (
        <GuestsModule guests={eventGuests} lockedEventType={eventType} onRefresh={onRefresh} />
      )}

      {section === 'rundown' && (
        <RundownModule
          events={eventRundown}
          vendors={eventVendors}
          defaultDate={isEngagement ? wedding.engagementDate || '' : wedding.weddingDate}
          lockedEventType={eventType}
          onRefresh={onRefresh}
        />
      )}

      {!isEngagement && section === 'documents' && (
        <DocumentsModule documents={documents} onRefresh={onRefresh} />
      )}

      {!isEngagement && section === 'mahar' && (
        <MaharSeserahanModule items={items} onRefresh={onRefresh} />
      )}

      {/* Edit Event Profile Bottom Sheet */}
      <BottomSheet
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={isEngagement ? 'Edit Profil Acara Lamaran' : 'Edit Profil Acara Pernikahan'}
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setProfileOpen(false)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="event-profile-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        {isEngagement ? (
          <form id="event-profile-form" onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Nama Acara Lamaran</label>
              <input
                type="text"
                value={engForm.engagementName}
                onChange={(e) => setEngForm({ ...engForm, engagementName: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Bulan Target</label>
                <input
                  type="text"
                  value={engForm.engagementTargetMonth}
                  onChange={(e) => setEngForm({ ...engForm, engagementTargetMonth: e.target.value })}
                  placeholder="Januari 2027"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Status Acara</label>
                <select
                  value={engForm.engagementStatus}
                  onChange={(e) => setEngForm({ ...engForm, engagementStatus: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                >
                  <option value="Persiapan">Persiapan</option>
                  <option value="Siap">Siap</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium">Tanggal Lamaran</label>
                {engForm.engagementDate && (
                  <button
                    type="button"
                    onClick={() => setEngForm({ ...engForm, engagementDate: '' })}
                    className="text-[11px] text-[#89847D] hover:text-[#393737]"
                  >
                    Kosongkan tanggal
                  </button>
                )}
              </div>
              <input
                type="date"
                value={engForm.engagementDate}
                onChange={(e) => setEngForm({ ...engForm, engagementDate: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Jam Mulai</label>
                <input
                  type="time"
                  value={engForm.engagementStartTime}
                  onChange={(e) => setEngForm({ ...engForm, engagementStartTime: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Jam Selesai</label>
                <input
                  type="time"
                  value={engForm.engagementEndTime}
                  onChange={(e) => setEngForm({ ...engForm, engagementEndTime: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Format Acara</label>
              <select
                value={engForm.engagementEventType}
                onChange={(e) =>
                  setEngForm({ ...engForm, engagementEventType: e.target.value as EngagementEventType })
                }
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                {ENGAGEMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Nama Lokasi / Venue</label>
              <input
                type="text"
                value={engForm.engagementVenue}
                onChange={(e) => setEngForm({ ...engForm, engagementVenue: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Alamat Lengkap</label>
              <input
                type="text"
                value={engForm.engagementAddress}
                onChange={(e) => setEngForm({ ...engForm, engagementAddress: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Tema &amp; Dress Code</label>
              <div className="space-y-2">
                <input
                  type="text"
                  value={engForm.engagementTheme}
                  onChange={(e) => setEngForm({ ...engForm, engagementTheme: e.target.value })}
                  placeholder="Tema (mis. Warm Linen)"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
                <input
                  type="text"
                  value={engForm.engagementDressCode}
                  onChange={(e) => setEngForm({ ...engForm, engagementDressCode: e.target.value })}
                  placeholder="Dress Code"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium mb-1">Total Tamu</label>
                <input
                  type="number"
                  min={0}
                  value={engForm.engagementExpectedGuests}
                  onChange={(e) => setEngForm({ ...engForm, engagementExpectedGuests: Number(e.target.value) })}
                  className="w-full min-h-[42px] px-3 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Klg. Pria</label>
                <input
                  type="number"
                  min={0}
                  value={engForm.engagementGroomGuests}
                  onChange={(e) => setEngForm({ ...engForm, engagementGroomGuests: Number(e.target.value) })}
                  className="w-full min-h-[42px] px-3 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Klg. Wanita</label>
                <input
                  type="number"
                  min={0}
                  value={engForm.engagementBrideGuests}
                  onChange={(e) => setEngForm({ ...engForm, engagementBrideGuests: Number(e.target.value) })}
                  className="w-full min-h-[42px] px-3 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Estimasi Anggaran Lamaran ({formatIDR(engForm.estimatedEngagementBudget)})
              </label>
              <input
                type="number"
                min={0}
                step={1000000}
                value={engForm.estimatedEngagementBudget}
                onChange={(e) => setEngForm({ ...engForm, estimatedEngagementBudget: Number(e.target.value) })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Catatan Acara Lamaran</label>
              <textarea
                rows={2}
                value={engForm.engagementNotes}
                onChange={(e) => setEngForm({ ...engForm, engagementNotes: e.target.value })}
                className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
          </form>
        ) : (
          <form id="event-profile-form" onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Nama Acara Pernikahan</label>
              <input
                type="text"
                value={wedForm.weddingName}
                onChange={(e) => setWedForm({ ...wedForm, weddingName: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Bulan Target</label>
                <input
                  type="text"
                  value={wedForm.weddingTargetMonth}
                  onChange={(e) => setWedForm({ ...wedForm, weddingTargetMonth: e.target.value })}
                  placeholder="Mei 2027"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Status Acara</label>
                <select
                  value={wedForm.weddingStatus}
                  onChange={(e) => setWedForm({ ...wedForm, weddingStatus: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                >
                  <option value="Persiapan">Persiapan</option>
                  <option value="Siap">Siap</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium">Tanggal Utama Pernikahan</label>
                {wedForm.weddingDate && (
                  <button
                    type="button"
                    onClick={() => setWedForm({ ...wedForm, weddingDate: '' })}
                    className="text-[11px] text-[#89847D] hover:text-[#393737]"
                  >
                    Kosongkan tanggal
                  </button>
                )}
              </div>
              <input
                type="date"
                value={wedForm.weddingDate}
                onChange={(e) => setWedForm({ ...wedForm, weddingDate: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium">Tanggal Akad</label>
                  {wedForm.akadDate && (
                    <button
                      type="button"
                      onClick={() => setWedForm({ ...wedForm, akadDate: '' })}
                      className="text-[11px] text-[#89847D] hover:text-[#393737]"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={wedForm.akadDate}
                  onChange={(e) => setWedForm({ ...wedForm, akadDate: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium">Tanggal Resepsi</label>
                  {wedForm.receptionDate && (
                    <button
                      type="button"
                      onClick={() => setWedForm({ ...wedForm, receptionDate: '' })}
                      className="text-[11px] text-[#89847D] hover:text-[#393737]"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={wedForm.receptionDate}
                  onChange={(e) => setWedForm({ ...wedForm, receptionDate: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Lokasi Akad Nikah</label>
              <input
                type="text"
                value={wedForm.akadLocation}
                onChange={(e) => setWedForm({ ...wedForm, akadLocation: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Lokasi Resepsi</label>
              <input
                type="text"
                value={wedForm.receptionLocation}
                onChange={(e) => setWedForm({ ...wedForm, receptionLocation: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Tema &amp; Dress Code</label>
              <div className="space-y-2">
                <input
                  type="text"
                  value={wedForm.weddingTheme}
                  onChange={(e) => setWedForm({ ...wedForm, weddingTheme: e.target.value })}
                  placeholder="Tema Pernikahan"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
                <input
                  type="text"
                  value={wedForm.weddingDressCode}
                  onChange={(e) => setWedForm({ ...wedForm, weddingDressCode: e.target.value })}
                  placeholder="Dress Code"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Estimasi Jumlah Tamu</label>
              <input
                type="number"
                min={0}
                value={wedForm.estimatedGuestCount}
                onChange={(e) => setWedForm({ ...wedForm, estimatedGuestCount: Number(e.target.value) })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Estimasi Anggaran Pernikahan ({formatIDR(wedForm.estimatedTotalBudget)})
              </label>
              <input
                type="number"
                min={0}
                step={5000000}
                value={wedForm.estimatedTotalBudget}
                onChange={(e) => setWedForm({ ...wedForm, estimatedTotalBudget: Number(e.target.value) })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Catatan Acara Pernikahan</label>
              <textarea
                rows={2}
                value={wedForm.weddingNotes}
                onChange={(e) => setWedForm({ ...wedForm, weddingNotes: e.target.value })}
                className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
