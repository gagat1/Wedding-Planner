import { CheckCircle2, Circle, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api.ts';
import { formatDateID } from '../../lib/formatters.ts';
import { MILESTONE_STATUS_LABEL, labelOf } from '../../lib/labels.ts';
import type { EventScope, Milestone, TaskItem, Wedding } from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/Toast.tsx';

interface JourneyTimelinePageProps {
  wedding: Wedding;
  milestones: Milestone[];
  tasks: TaskItem[];
  onOpenEngagement: () => void;
  onOpenWedding: () => void;
  onRefresh: () => Promise<void>;
}

export function JourneyTimelinePage({
  wedding,
  milestones,
  tasks,
  onOpenEngagement,
  onOpenWedding,
  onRefresh,
}: JourneyTimelinePageProps) {
  const { showToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Milestone | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    description: '',
    date: '',
    eventType: 'wedding' as EventScope,
    status: 'Upcoming' as Milestone['status'],
  });

  const sorted = [...milestones].sort((a, b) => (a.orderIndex ?? 99) - (b.orderIndex ?? 99));

  const engTasks = tasks.filter((t) => t.eventType === 'engagement');
  const engDone = engTasks.filter((t) => t.status === 'Selesai').length;
  const wedTasks = tasks.filter((t) => t.eventType === 'wedding');
  const wedDone = wedTasks.filter((t) => t.status === 'Selesai').length;

  function openCreate() {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      date: '',
      eventType: 'wedding',
      status: 'Upcoming',
    });
    setFormOpen(true);
  }

  function openEdit(m: Milestone) {
    setEditing(m);
    setForm({
      title: m.title,
      description: m.description,
      date: m.date || '',
      eventType: m.eventType || 'wedding',
      status: m.status,
    });
    setFormOpen(true);
  }

  async function handleCycleStatus(m: Milestone) {
    const next: Milestone['status'] =
      m.status === 'Upcoming' ? 'In Progress' : m.status === 'In Progress' ? 'Completed' : 'Upcoming';
    try {
      await apiRequest(`/api/milestones/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: next }),
      });
      await onRefresh();
      showToast(`Status milestone: ${next}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui milestone', 'error');
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/milestones/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        showToast('Milestone diperbarui');
      } else {
        await apiRequest('/api/milestones', {
          method: 'POST',
          body: JSON.stringify({ ...form, phase: 'custom', isCustom: true }),
        });
        showToast('Milestone ditambahkan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan milestone', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Close right away: the item disappears optimistically and is put back
    // (with an error toast) if the delete fails.
    setDeleteTarget(null);
    showToast('Milestone dihapus');
    apiRequest(`/api/milestones/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus milestone', 'error');
      });
  }

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#89847D]">Perjalanan Kita</p>
          <h2 className="font-editorial text-2xl text-[#393737] mt-0.5">
            {wedding.brideName} &amp; {wedding.groomName}
          </h2>
          <p className="text-xs text-[#89847D] mt-1">
            Dari persiapan lamaran hingga hari pernikahan dalam satu lini masa kronologis.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Milestone</span>
        </button>
      </div>

      {/* Phase Quick Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenEngagement}
          className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8 text-left hover:bg-[#EAE3D8]/20 transition-colors"
        >
          <p className="text-xs text-[#89847D]">Fase Lamaran</p>
          <p className="font-editorial text-xl text-[#393737] mt-0.5">
            {wedding.engagementDate
              ? formatDateID(wedding.engagementDate)
              : `${wedding.engagementTargetMonth || 'Januari 2027'} · Menunggu tanggal ditentukan`}
          </p>
          <p className="text-xs text-[#5C6D57] mt-1 tabular-nums">
            {engDone}/{engTasks.length} tugas persiapan selesai →
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenWedding}
          className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8 text-left hover:bg-[#EAE3D8]/20 transition-colors"
        >
          <p className="text-xs text-[#89847D]">Fase Pernikahan</p>
          <p className="font-editorial text-xl text-[#393737] mt-0.5">
            {wedding.weddingDate
              ? formatDateID(wedding.weddingDate)
              : `${wedding.weddingTargetMonth || 'Mei 2027'} · Menunggu tanggal ditentukan`}
          </p>
          <p className="text-xs text-[#5C6D57] mt-1 tabular-nums">
            {wedDone}/{wedTasks.length} tugas persiapan selesai →
          </p>
        </button>
      </div>

      {/* Vertical Chronological Timeline */}
      <div className="bg-[#FFFFFF] rounded-2xl p-5 sm:p-6 border border-[#393737]/8">
        <div className="relative space-y-6">
          {sorted.map((ms, idx) => {
            const isCompleted = ms.status === 'Completed';
            const isInProgress = ms.status === 'In Progress';
            return (
              <div key={ms.id} className="relative pl-9">
                {idx < sorted.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="absolute left-[13px] top-8 bottom-[-24px] w-px bg-[#393737]/15"
                  />
                )}
                <button
                  type="button"
                  onClick={() => handleCycleStatus(ms)}
                  aria-label={`Ubah status ${ms.title}`}
                  className="absolute left-0 top-0.5 w-7 h-7 rounded-full flex items-center justify-center bg-[#F8F6F1]"
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-5 h-5 text-[#5C6D57] fill-[#EEF1EC]" />
                  ) : isInProgress ? (
                    <Clock className="w-5 h-5 text-[#B5945B]" />
                  ) : (
                    <Circle className="w-5 h-5 text-[#89847D]" />
                  )}
                </button>

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#89847D] flex-wrap">
                      <span className="font-medium text-[#5C6D57]">
                        {ms.eventType === 'engagement' ? 'Lamaran' : ms.eventType === 'wedding' ? 'Pernikahan' : 'Momen'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ms.date ? formatDateID(ms.date) : ms.targetLabel || 'Tanggal fleksibel'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{labelOf(MILESTONE_STATUS_LABEL, ms.status)}</span>
                    </div>
                    <h3 className="font-editorial text-xl text-[#393737] mt-0.5">{ms.title}</h3>
                    {ms.description && (
                      <p className="text-xs text-[#393737]/80 mt-1 leading-relaxed">{ms.description}</p>
                    )}
                  </div>

                  <div className="flex items-center shrink-0 -mr-2">
                    <button
                      type="button"
                      onClick={() => openEdit(ms)}
                      aria-label="Edit milestone"
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#89847D] hover:text-[#393737]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {ms.isCustom && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ms)}
                        aria-label="Hapus milestone"
                        className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Milestone Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Milestone' : 'Tambah Milestone Perjalanan'}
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
              form="milestone-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="milestone-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Judul Milestone</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Contoh: Pertemuan Keluarga Inti"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Terkait Acara</label>
            <select
              value={form.eventType}
              onChange={(e) => setForm({ ...form, eventType: e.target.value as EventScope })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="engagement">Lamaran</option>
              <option value="wedding">Pernikahan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Target Tanggal</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as Milestone['status'] })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Upcoming">Akan Datang</option>
              <option value="In Progress">Berjalan</option>
              <option value="Completed">Selesai</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Deskripsi</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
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
        title="Hapus Milestone"
        description={`Yakin ingin menghapus milestone "${deleteTarget?.title}"?`}
      />
    </div>
  );
}
