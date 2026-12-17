import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Filter,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api.ts';
import {
  formatDateID,
  formatTaskDeadline,
  getEffectiveTaskStatus,
  isTaskOverdue,
  todayJakartaISO,
} from '../../lib/formatters.ts';
import type { EventScope, TaskCategory, TaskItem, TaskPriority, TaskStatus } from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/Toast.tsx';

export const TASK_CATEGORIES: TaskCategory[] = [
  'Perencanaan',
  'Konsep & Dekorasi',
  'Anggaran',
  'Venue',
  'Dekorasi',
  'Catering',
  'Busana',
  'MUA',
  'Dokumentasi',
  'Cincin & Seserahan',
  'Undangan',
  'Tamu',
  'Administrasi',
  'Hiburan',
  'Transportasi',
  'Perlengkapan',
  'Vendor',
  'Rundown',
  'Hari Acara',
  'Lain-lain',
];

const TASK_STATUSES: TaskStatus[] = ['Belum dimulai', 'Sedang dikerjakan', 'Selesai', 'Terlambat'];
const TASK_PRIORITIES: TaskPriority[] = ['Tinggi', 'Sedang', 'Rendah'];
const ASSIGNEE_PRESETS = ['Saya', 'Pasangan', 'Bersama'];

interface ChecklistModuleProps {
  tasks: TaskItem[];
  onRefresh: () => Promise<void>;
  lockedEventType?: EventScope;
  engagementDate?: string;
}

const WEEKDAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function ChecklistModule({
  tasks,
  onRefresh,
  lockedEventType,
  engagementDate,
}: ChecklistModuleProps) {
  const { showToast } = useToast();
  const [eventFilter, setEventFilter] = useState<'all' | EventScope>(lockedEventType || 'all');
  const [groupBy, setGroupBy] = useState<'month' | 'category' | 'calendar'>('month');
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [showOverdueOnly, setShowOverdueOnly] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Calendar month navigation state (YYYY-MM), defaults to 2026-12 or current month
  const todayISO = todayJakartaISO();
  const [calMonth, setCalMonth] = useState<string>(() => todayISO.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string>(todayISO);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  const [form, setForm] = useState({
    eventType: (lockedEventType || 'wedding') as EventScope,
    title: '',
    category: 'Perencanaan' as TaskCategory,
    description: '',
    deadline: todayISO,
    isDateTbd: false,
    deadlineDisplay: '',
    priority: 'Sedang' as TaskPriority,
    status: 'Belum dimulai' as TaskStatus,
    assignedPerson: 'Bersama',
    reminderEnabled: false,
    reminderDate: '',
    notes: '',
  });

  const activeScope = lockedEventType || eventFilter;

  const scopedTasks = useMemo(() => {
    if (activeScope === 'all') return tasks;
    return tasks.filter((t) => (t.eventType || 'wedding') === activeScope);
  }, [tasks, activeScope]);

  // Detect engagement tasks whose deadline falls after engagementDate
  const conflictingEngagementTasks = useMemo(() => {
    if (!engagementDate || !/^\d{4}-\d{2}-\d{2}$/.test(engagementDate)) return [];
    if (activeScope === 'wedding') return [];
    return tasks.filter(
      (t) =>
        t.eventType === 'engagement' &&
        t.title !== 'Melaksanakan acara lamaran' &&
        !t.isDateTbd &&
        t.status !== 'Selesai' &&
        Boolean(t.deadline) &&
        t.deadline > engagementDate,
    );
  }, [tasks, engagementDate, activeScope]);

  const stats = useMemo(() => {
    const total = scopedTasks.length;
    const completed = scopedTasks.filter((t) => t.status === 'Selesai').length;
    const overdue = scopedTasks.filter((t) => isTaskOverdue(t, todayISO)).length;
    const inProgress = scopedTasks.filter((t) => getEffectiveTaskStatus(t, todayISO) === 'Sedang dikerjakan').length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, overdue, inProgress, percent };
  }, [scopedTasks, todayISO]);

  const filteredTasks = useMemo(() => {
    return scopedTasks
      .filter((t) => {
        const effStatus = getEffectiveTaskStatus(t, todayISO);
        if (filterCategory !== 'All' && t.category !== filterCategory) return false;
        if (filterStatus !== 'All' && effStatus !== filterStatus) return false;
        if (showOverdueOnly && !isTaskOverdue(t, todayISO)) return false;
        return true;
      })
      .sort((a, b) => {
        const tbdDiff = (a.isDateTbd ? 1 : 0) - (b.isDateTbd ? 1 : 0);
        if (tbdDiff !== 0) return tbdDiff;
        return (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99');
      });
  }, [scopedTasks, filterCategory, filterStatus, showOverdueOnly, todayISO]);

  const grouped = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of filteredTasks) {
      let key = task.category as string;
      if (groupBy === 'month') {
        if (task.phaseLabel) {
          key = task.phaseLabel;
        } else if (task.deadline) {
          key = formatDateID(task.deadline, { month: 'long', year: 'numeric' });
        } else {
          key = 'Tanpa Tenggat';
        }
      }
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(task);
    }
    return Array.from(map.entries());
  }, [filteredTasks, groupBy]);

  // Calendar grid generation
  const calendarDays = useMemo(() => {
    const [yearStr, monthStr] = calMonth.split('-');
    const year = Number(yearStr) || 2026;
    const month = Number(monthStr) || 12;
    const firstDay = new Date(year, month - 1, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month, 0).getDate();

    const byDate = new Map<string, TaskItem[]>();
    for (const t of filteredTasks) {
      if (!t.deadline || t.isDateTbd) continue;
      if (!byDate.has(t.deadline)) byDate.set(t.deadline, []);
      byDate.get(t.deadline)!.push(t);
    }

    const cells: { iso: string | null; dayNum: number | null; items: TaskItem[] }[] = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null, items: [] });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d, items: byDate.get(iso) || [] });
    }
    return {
      monthLabel: new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(firstDay),
      cells,
      tbdTasks: filteredTasks.filter((t) => t.isDateTbd),
    };
  }, [calMonth, filteredTasks]);

  const selectedDayTasks = useMemo(() => {
    return filteredTasks.filter((t) => !t.isDateTbd && t.deadline === selectedDay);
  }, [filteredTasks, selectedDay]);

  function shiftCalendarMonth(delta: number) {
    const [yearStr, monthStr] = calMonth.split('-');
    const d = new Date(Number(yearStr), Number(monthStr) - 1 + delta, 1);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setCalMonth(next);
  }

  function openCreate() {
    setEditingTask(null);
    setForm({
      eventType: lockedEventType || (eventFilter === 'engagement' ? 'engagement' : 'wedding'),
      title: '',
      category: 'Perencanaan',
      description: '',
      deadline: groupBy === 'calendar' && selectedDay ? selectedDay : todayISO,
      isDateTbd: false,
      deadlineDisplay: '',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      reminderDate: '',
      notes: '',
    });
    setFormOpen(true);
  }

  function openEdit(task: TaskItem) {
    setEditingTask(task);
    setForm({
      eventType: task.eventType || 'wedding',
      title: task.title,
      category: task.category,
      description: task.description,
      deadline: task.deadline || todayISO,
      isDateTbd: Boolean(task.isDateTbd),
      deadlineDisplay: task.deadlineDisplay || '',
      priority: task.priority,
      status: task.status === 'Terlambat' ? 'Belum dimulai' : task.status,
      assignedPerson: task.assignedPerson || 'Bersama',
      reminderEnabled: Boolean(task.reminderEnabled),
      reminderDate: task.reminderDate || '',
      notes: task.notes,
    });
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        eventType: lockedEventType || form.eventType,
        deadlineDisplay: form.isDateTbd
          ? form.deadlineDisplay.trim() || 'Tanggal belum ditentukan'
          : undefined,
      };
      if (editingTask) {
        await apiRequest(`/api/tasks/${editingTask.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Tugas diperbarui');
      } else {
        await apiRequest('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Tugas ditambahkan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan tugas', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleToggleComplete(task: TaskItem) {
    // The optimistic layer updates the checkbox instantly; the save and the
    // rollback-on-error happen in the background.
    const nextStatus: TaskStatus = task.status === 'Selesai' ? 'Belum dimulai' : 'Selesai';
    apiRequest(`/api/tasks/${task.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    }).catch((err: unknown) => {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status', 'error');
    });
  }

  async function handleAutoRescheduleEngagement() {
    if (!engagementDate) return;
    setRescheduling(true);
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/tasks/reschedule-engagement', {
        method: 'POST',
        body: JSON.stringify({ engagementDate }),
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

  async function handleApplyTemplates() {
    setSaving(true);
    try {
      const targetScope = lockedEventType || (eventFilter === 'all' ? 'both' : eventFilter);
      const res = await apiRequest<{ addedCount: number }>('/api/tasks/apply-template', {
        method: 'POST',
        body: JSON.stringify({ eventType: targetScope }),
      });
      await onRefresh();
      showToast(
        res.addedCount > 0
          ? `${res.addedCount} tugas persiapan ditambahkan`
          : 'Semua tugas persiapan sudah ada di checklist Anda',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat template', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Close right away: the item disappears optimistically and is put back
    // (with an error toast) if the delete fails.
    showToast('Tugas dihapus');
    setDeleteTarget(null);
    apiRequest(`/api/tasks/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus tugas', 'error');
      });
  }

  function renderTaskRow(task: TaskItem) {
    const effStatus = getEffectiveTaskStatus(task, todayISO);
    const isDone = effStatus === 'Selesai';
    const overdue = effStatus === 'Terlambat';

    return (
      <div key={task.id} className="p-4 flex items-start gap-3">
        <button
          type="button"
          onClick={() => handleToggleComplete(task)}
          aria-label={isDone ? 'Batalkan selesai' : 'Tandai selesai'}
          className="min-w-[44px] min-h-[44px] -ml-2 -my-1 flex items-center justify-center shrink-0 text-[#5C6D57]"
        >
          {isDone ? (
            <CheckCircle2 className="w-5 h-5 fill-[#EEF1EC]" />
          ) : (
            <Circle className="w-5 h-5 text-[#89847D]" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <p className={`text-sm font-medium ${isDone ? 'line-through text-[#89847D]' : 'text-[#393737]'}`}>
            {task.title}
          </p>
          {task.description && (
            <p className="text-xs text-[#89847D] mt-0.5 line-clamp-2">{task.description}</p>
          )}
          <div className="mt-1.5 flex items-center gap-2 text-xs text-[#89847D] flex-wrap">
            {!lockedEventType && (
              <>
                <span className="font-medium text-[#5C6D57]">
                  {task.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{task.category}</span>
            <span aria-hidden="true">·</span>
            <span className={overdue ? 'text-[#8F4A42] font-medium' : task.isDateTbd ? 'text-[#89847D] italic' : ''}>
              {formatTaskDeadline(task)}
              {overdue && ' (Terlambat)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={task.priority === 'Tinggi' ? 'text-[#393737] font-medium' : ''}>
              Prioritas {task.priority}
            </span>
            <span aria-hidden="true">·</span>
            <span>{task.assignedPerson}</span>
            {effStatus === 'Sedang dikerjakan' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#5C6D57] font-medium">Sedang dikerjakan</span>
              </>
            )}
            {task.reminderEnabled && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#5C6D57]">
                  <Bell className="w-3 h-3" />
                  {task.reminderDate ? formatDateID(task.reminderDate) : 'Pengingat aktif'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center shrink-0 -mr-2">
          <button
            type="button"
            onClick={() => openEdit(task)}
            aria-label="Edit tugas"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#393737]"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(task)}
            aria-label="Hapus tugas"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Event Scope Filter */}
      {!lockedEventType && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Semua Acara' },
              { id: 'engagement', label: 'Lamaran' },
              { id: 'wedding', label: 'Pernikahan' },
            ] as const
          ).map((scope) => (
            <button
              key={scope.id}
              type="button"
              onClick={() => setEventFilter(scope.id)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-medium whitespace-nowrap ${
                eventFilter === scope.id
                  ? 'bg-[#5C6D57] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
              }`}
            >
              {scope.label}
            </button>
          ))}
        </div>
      )}

      {/* Engagement Date Conflict Warning */}
      {conflictingEngagementTasks.length > 0 && engagementDate && (
        <div className="bg-[#FDF4F2] border border-[#8F4A42]/25 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#8F4A42] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#8F4A42]">
                {conflictingEngagementTasks.length} tugas lamaran melewati tanggal acara ({formatDateID(engagementDate)})
              </p>
              <p className="text-xs text-[#393737]/80 mt-0.5">
                Tanggal lamaran ditetapkan lebih awal daripada beberapa jadwal tugas. Anda dapat memajukan deadline tugas secara otomatis agar selesai sebelum hari acara.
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

      {/* Progress Summary */}
      <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#89847D]">
              Kemajuan Checklist {activeScope === 'engagement' ? 'Lamaran' : activeScope === 'wedding' ? 'Pernikahan' : 'Gabungan'}
            </p>
            <div className="flex items-baseline gap-3 mt-0.5">
              <span className="font-editorial text-2xl sm:text-3xl text-[#393737] tabular-nums">
                {stats.percent}%
              </span>
              <span className="text-xs text-[#89847D] tabular-nums">
                {stats.completed} dari {stats.total} tugas selesai
                {stats.inProgress > 0 && ` · ${stats.inProgress} berjalan`}
                {stats.overdue > 0 && ` · ${stats.overdue} terlambat`}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApplyTemplates}
              disabled={saving}
              className="min-h-[40px] px-3.5 rounded-full border border-[#393737]/15 text-xs font-medium text-[#393737] flex items-center gap-1.5 hover:bg-[#F8F6F1] whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#5C6D57]" />
              <span>Template</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tugas</span>
            </button>
          </div>
        </div>
        <div className="mt-3.5 h-2 rounded-full bg-[#EAE3D8] overflow-hidden">
          <div className="h-full bg-[#5C6D57] rounded-full transition-all" style={{ width: `${stats.percent}%` }} />
        </div>
      </div>

      {/* Group & View Mode Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] rounded-full border border-[#393737]/10">
          <button
            type="button"
            onClick={() => setGroupBy('month')}
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
              groupBy === 'month' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
            }`}
          >
            Per Bulan
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('category')}
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
              groupBy === 'category' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
            }`}
          >
            Per Kategori
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('calendar')}
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              groupBy === 'calendar' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Kalender</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          className="min-h-[40px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-xs font-medium text-[#393737] flex items-center gap-1.5 whitespace-nowrap"
        >
          <Filter className="w-3.5 h-3.5" />
          <span>
            Filter
            {(filterCategory !== 'All' || filterStatus !== 'All' || showOverdueOnly) && ' (Aktif)'}
          </span>
        </button>
      </div>

      {/* Calendar View */}
      {groupBy === 'calendar' ? (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] rounded-2xl p-4 sm:p-5 border border-[#393737]/8 space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftCalendarMonth(-1)}
                aria-label="Bulan sebelumnya"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[#393737]/10 flex items-center justify-center text-[#393737]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className="font-editorial text-lg text-[#393737] capitalize">{calendarDays.monthLabel}</h3>
              <button
                type="button"
                onClick={() => shiftCalendarMonth(1)}
                aria-label="Bulan berikutnya"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[#393737]/10 flex items-center justify-center text-[#393737]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#89847D]">
              {WEEKDAY_LABELS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarDays.cells.map((cell, idx) => {
                if (!cell.iso || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="min-h-[46px]" />;
                }
                const isSelected = selectedDay === cell.iso;
                const isToday = cell.iso === todayISO;
                const hasOverdue = cell.items.some((t) => isTaskOverdue(t, todayISO));
                const allDone = cell.items.length > 0 && cell.items.every((t) => t.status === 'Selesai');
                const hasTasks = cell.items.length > 0;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDay(cell.iso!)}
                    className={`min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[#5C6D57] text-white font-semibold'
                        : isToday
                          ? 'bg-[#EEF1EC] text-[#393737] font-semibold'
                          : 'hover:bg-[#F8F6F1] text-[#393737]'
                    }`}
                  >
                    <span>{cell.dayNum}</span>
                    {hasTasks && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected
                            ? 'bg-white'
                            : hasOverdue
                              ? 'bg-[#8F4A42]'
                              : allDone
                                ? 'bg-[#5C6D57]'
                                : 'bg-[#D09446]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tasks for Selected Day */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h4 className="font-editorial text-base text-[#393737]">
                Jadwal {formatDateID(selectedDay, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </h4>
              <span className="text-xs text-[#89847D] tabular-nums">{selectedDayTasks.length} tugas</span>
            </div>
            <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 divide-y divide-[#393737]/8 overflow-hidden">
              {selectedDayTasks.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#89847D]">
                  Tidak ada target tugas pada tanggal ini. Ketuk + Tugas untuk menambah jadwal.
                </p>
              ) : (
                selectedDayTasks.map(renderTaskRow)
              )}
            </div>
          </div>

          {/* Tasks whose execution date is TBD */}
          {calendarDays.tbdTasks.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h4 className="font-editorial text-base text-[#393737]">Menunggu Tanggal Acara Ditentukan</h4>
                <span className="text-xs text-[#89847D] tabular-nums">{calendarDays.tbdTasks.length} tugas</span>
              </div>
              <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 divide-y divide-[#393737]/8 overflow-hidden">
                {calendarDays.tbdTasks.map(renderTaskRow)}
              </div>
            </div>
          )}
        </div>
      ) : grouped.length === 0 ? (
        <div className="bg-[#FFFFFF] rounded-2xl p-8 text-center border border-[#393737]/8">
          <p className="font-editorial text-lg text-[#393737]">Belum ada tugas ditemukan</p>
          <p className="text-xs text-[#89847D] mt-1">
            Tambahkan tugas baru atau ubah filter untuk melihat checklist persiapan Anda.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(([groupLabel, groupTasks]) => (
            <div key={groupLabel} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-editorial text-lg text-[#393737]">{groupLabel}</h3>
                <span className="text-xs text-[#89847D] tabular-nums">{groupTasks.length} tugas</span>
              </div>
              <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 divide-y divide-[#393737]/8 overflow-hidden">
                {groupTasks.map(renderTaskRow)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bottom Sheet */}
      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter Checklist"
        footer={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setFilterCategory('All');
                setFilterStatus('All');
                setShowOverdueOnly(false);
              }}
              className="min-h-[44px] px-4 rounded-full text-xs font-medium text-[#89847D]"
            >
              Reset Filter
            </button>
            <button
              type="button"
              onClick={() => setFilterSheetOpen(false)}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Terapkan
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <label className="flex items-center justify-between p-3 rounded-2xl bg-[#F8F6F1] cursor-pointer">
            <span className="text-sm text-[#393737]">Hanya tampilkan tugas terlambat</span>
            <input
              type="checkbox"
              checked={showOverdueOnly}
              onChange={(e) => setShowOverdueOnly(e.target.checked)}
              className="w-4 h-4 accent-[#5C6D57]"
            />
          </label>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori</label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="All">Semua Kategori</option>
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="All">Semua Status</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </BottomSheet>

      {/* Add / Edit Task Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingTask ? 'Edit Tugas' : 'Tambah Tugas Baru'}
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="task-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="task-form" onSubmit={handleSave} className="space-y-4">
          {!lockedEventType && (
            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Event Terkait</label>
              <select
                value={form.eventType}
                onChange={(e) => setForm({ ...form, eventType: e.target.value as EventScope })}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                <option value="engagement">Lamaran</option>
                <option value="wedding">Pernikahan</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Tugas</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Contoh: Food tasting menu resepsi"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as TaskCategory })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Deadline</label>
            <input
              type="date"
              value={form.deadline}
              disabled={form.isDateTbd}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm disabled:opacity-50"
            />
            <label className="mt-2 flex items-center gap-2 text-xs text-[#393737] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isDateTbd}
                onChange={(e) => setForm({ ...form, isDateTbd: e.target.checked })}
                className="w-4 h-4 accent-[#5C6D57]"
              />
              <span>Tanggal belum ditentukan (tampilkan keterangan target)</span>
            </label>
            {form.isDateTbd && (
              <input
                type="text"
                value={form.deadlineDisplay}
                onChange={(e) => setForm({ ...form, deadlineDisplay: e.target.value })}
                placeholder="Contoh: Januari 2027, tanggal belum ditentukan"
                className="mt-2 w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Prioritas</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Belum dimulai">Belum dimulai</option>
              <option value="Sedang dikerjakan">Sedang dikerjakan</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Penanggung Jawab</label>
            <div className="flex items-center gap-2 mb-2">
              {ASSIGNEE_PRESETS.map((person) => (
                <button
                  key={person}
                  type="button"
                  onClick={() => setForm({ ...form, assignedPerson: person })}
                  className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium ${
                    form.assignedPerson === person
                      ? 'bg-[#5C6D57] text-white'
                      : 'bg-[#F8F6F1] text-[#393737] border border-[#393737]/12'
                  }`}
                >
                  {person}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={form.assignedPerson}
              onChange={(e) => setForm({ ...form, assignedPerson: e.target.value })}
              placeholder="Saya / Pasangan / Bersama"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8F6F1] space-y-2.5">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm text-[#393737] font-medium">Aktifkan Pengingat</span>
              <input
                type="checkbox"
                checked={form.reminderEnabled}
                onChange={(e) =>
                  setForm({
                    ...form,
                    reminderEnabled: e.target.checked,
                    reminderDate: e.target.checked && !form.reminderDate ? form.deadline : form.reminderDate,
                  })
                }
                className="w-4 h-4 accent-[#5C6D57]"
              />
            </label>
            {form.reminderEnabled && (
              <div>
                <label className="block text-xs text-[#89847D] mb-1">Tanggal Pengingat</label>
                <input
                  type="date"
                  value={form.reminderDate}
                  onChange={(e) => setForm({ ...form, reminderDate: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FFFFFF] border border-[#393737]/12 text-sm"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Catatan</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Detail langkah atau hal yang perlu diperhatikan..."
              className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Hapus Tugas"
        description={`Yakin ingin menghapus tugas "${deleteTarget?.title}"?`}
      />
    </div>
  );
}
