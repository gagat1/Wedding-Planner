import { Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api.ts';
import type { EventScope, Guest, GuestSide, InvitationStatus, RsvpStatus } from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/Toast.tsx';

interface GuestsModuleProps {
  guests: Guest[];
  lockedEventType?: EventScope;
  onRefresh: () => Promise<void>;
}

export function GuestsModule({ guests, lockedEventType, onRefresh }: GuestsModuleProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState<'all' | EventScope>(lockedEventType || 'all');
  const [sideFilter, setSideFilter] = useState<'All' | GuestSide>('All');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Guest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Guest | null>(null);
  const [saving, setSaving] = useState(false);

  const activeScope = lockedEventType || eventFilter;

  const [form, setForm] = useState({
    eventType: (lockedEventType || 'wedding') as EventScope,
    name: '',
    category: 'Close Friend' as Guest['category'],
    side: 'Both' as GuestSide,
    phone: '',
    address: '',
    invitationQty: 1,
    attendeesCount: 2,
    invitationStatus: 'Not Sent' as InvitationStatus,
    rsvpStatus: 'Pending' as RsvpStatus,
    tableNumber: '',
    notes: '',
  });

  const scopedGuests = useMemo(() => {
    if (activeScope === 'all') return guests;
    return guests.filter((g) => (g.eventType || 'wedding') === activeScope);
  }, [guests, activeScope]);

  const stats = useMemo(() => {
    const attending = scopedGuests
      .filter((g) => g.rsvpStatus === 'Attending')
      .reduce((s, g) => s + (g.attendeesCount || 1), 0);
    const pending = scopedGuests.filter((g) => g.rsvpStatus === 'Pending').length;
    const sent = scopedGuests.filter((g) => g.invitationStatus !== 'Not Sent').length;
    return { totalGuests: scopedGuests.length, attending, pending, sent };
  }, [scopedGuests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedGuests.filter((g) => {
      if (sideFilter !== 'All' && g.side !== sideFilter) return false;
      if (q && !`${g.name} ${g.tableNumber} ${g.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scopedGuests, sideFilter, search]);

  function openCreate() {
    setEditing(null);
    setForm({
      eventType: lockedEventType || (eventFilter === 'engagement' ? 'engagement' : 'wedding'),
      name: '',
      category: 'Close Friend',
      side: 'Both',
      phone: '',
      address: '',
      invitationQty: 1,
      attendeesCount: 2,
      invitationStatus: 'Not Sent',
      rsvpStatus: 'Pending',
      tableNumber: '',
      notes: '',
    });
    setFormOpen(true);
  }

  function openEdit(g: Guest) {
    setEditing(g);
    setForm({
      eventType: g.eventType || 'wedding',
      name: g.name,
      category: g.category,
      side: g.side,
      phone: g.phone,
      address: g.address,
      invitationQty: g.invitationQty,
      attendeesCount: g.attendeesCount,
      invitationStatus: g.invitationStatus,
      rsvpStatus: g.rsvpStatus,
      tableNumber: g.tableNumber,
      notes: g.notes,
    });
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, eventType: lockedEventType || form.eventType };
      if (editing) {
        await apiRequest(`/api/guests/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Data tamu diperbarui');
      } else {
        await apiRequest('/api/guests', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Tamu ditambahkan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan tamu', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleCsvImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 1) return;
    const startIdx = lines[0].toLowerCase().includes('name') || lines[0].toLowerCase().includes('nama') ? 1 : 0;
    const targetEvent = lockedEventType || (eventFilter === 'engagement' ? 'engagement' : 'wedding');
    const rows = lines.slice(startIdx).map((line) => {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      return {
        name: cols[0] || '',
        side: cols[1] === 'Bride' || cols[1] === 'Groom' ? cols[1] : 'Both',
        phone: cols[2] || '',
        attendeesCount: Number(cols[3]) || 2,
        tableNumber: cols[4] || '',
        eventType: targetEvent,
      };
    });
    try {
      const res = await apiRequest<{ importedCount: number }>('/api/guests/import-csv', {
        method: 'POST',
        body: JSON.stringify({ rows, eventType: targetEvent }),
      });
      showToast(`${res.importedCount} tamu diimpor dari CSV`);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal impor CSV', 'error');
    }
  }

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Close right away: the item disappears optimistically and is put back
    // (with an error toast) if the delete fails.
    setDeleteTarget(null);
    showToast('Tamu dihapus');
    apiRequest(`/api/guests/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus tamu', 'error');
      });
  }

  return (
    <div className="space-y-4">
      {!lockedEventType && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Semua Acara' },
              { id: 'engagement', label: 'Tamu Lamaran' },
              { id: 'wedding', label: 'Tamu Pernikahan' },
            ] as const
          ).map((scope) => (
            <button
              key={scope.id}
              type="button"
              onClick={() => setEventFilter(scope.id)}
              className={`min-h-[38px] px-4 rounded-full text-xs font-medium whitespace-nowrap ${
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

      <div className="grid grid-cols-3 gap-3">
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Hadir (RSVP)</p>
          <p className="text-xl font-semibold text-[#5C6D57] mt-1 tabular-nums">{stats.attending} org</p>
        </div>
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Menunggu</p>
          <p className="text-xl font-semibold text-[#393737] mt-1 tabular-nums">{stats.pending}</p>
        </div>
        <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
          <p className="text-xs text-[#89847D]">Undangan Terkirim</p>
          <p className="text-xl font-semibold text-[#393737] mt-1 tabular-nums">
            {stats.sent}/{stats.totalGuests}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#89847D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama tamu atau meja..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-sm"
          />
        </div>
        <label className="min-h-[42px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-xs font-medium flex items-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>Impor CSV</span>
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvImport} />
        </label>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Tamu</span>
        </button>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(['All', 'Bride', 'Groom', 'Both'] as const).map((side) => (
          <button
            key={side}
            type="button"
            onClick={() => setSideFilter(side)}
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap ${
              sideFilter === side ? 'bg-[#393737] text-white' : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
            }`}
          >
            {side === 'All' ? 'Semua Pihak' : side}
          </button>
        ))}
      </div>

      <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 divide-y divide-[#393737]/8">
        {filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#89847D]">Belum ada tamu tercatat.</p>
        ) : (
          filtered.map((g) => (
            <div key={g.id} className="p-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#393737]">{g.name}</p>
                <p className="text-xs text-[#89847D] mt-0.5 tabular-nums">
                  {!lockedEventType && (
                    <span className="font-medium text-[#5C6D57]">
                      {g.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} ·{' '}
                    </span>
                  )}
                  Pihak {g.side} · {g.category} · {g.attendeesCount} tamu
                  {g.tableNumber && ` · Meja ${g.tableNumber}`}
                </p>
                <p className="text-xs mt-1">
                  <span className={g.rsvpStatus === 'Attending' ? 'text-[#5C6D57] font-medium' : 'text-[#89847D]'}>
                    RSVP: {g.rsvpStatus}
                  </span>
                  <span className="text-[#89847D]"> · Undangan: {g.invitationStatus}</span>
                </p>
              </div>
              <div className="flex items-center shrink-0 -mr-2">
                <button
                  type="button"
                  onClick={() => openEdit(g)}
                  aria-label="Edit tamu"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D]"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(g)}
                  aria-label="Hapus tamu"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Tamu' : 'Tambah Tamu Baru'}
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
              form="guest-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="guest-form" onSubmit={handleSave} className="space-y-4">
          {!lockedEventType && (
            <div>
              <label className="block text-xs font-medium mb-1.5">Acara</label>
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
            <label className="block text-xs font-medium mb-1.5">Nama Tamu / Keluarga</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Pihak Mempelai</label>
            <select
              value={form.side}
              onChange={(e) => setForm({ ...form, side: e.target.value as GuestSide })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Bride">Bride</option>
              <option value="Groom">Groom</option>
              <option value="Both">Both</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Kategori Tamu</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as Guest['category'] })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Family">Family</option>
              <option value="Close Friend">Close Friend</option>
              <option value="Colleague">Colleague</option>
              <option value="VIP">VIP</option>
              <option value="Neighbor">Neighbor</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Nomor Telepon / WhatsApp</label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Jumlah Tamu Hadir</label>
            <input
              type="number"
              min={1}
              value={form.attendeesCount}
              onChange={(e) => setForm({ ...form, attendeesCount: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Status Pengiriman Undangan</label>
            <select
              value={form.invitationStatus}
              onChange={(e) => setForm({ ...form, invitationStatus: e.target.value as InvitationStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Not Sent">Not Sent</option>
              <option value="Sent">Sent</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Status RSVP</label>
            <select
              value={form.rsvpStatus}
              onChange={(e) => setForm({ ...form, rsvpStatus: e.target.value as RsvpStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Pending">Pending</option>
              <option value="Attending">Attending</option>
              <option value="Not Attending">Not Attending</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Nomor Meja</label>
            <input
              type="text"
              value={form.tableNumber}
              onChange={(e) => setForm({ ...form, tableNumber: e.target.value })}
              placeholder="Contoh: VIP 1 / Table 4"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Hapus Tamu"
        description={`Yakin ingin menghapus "${deleteTarget?.name}" dari daftar tamu?`}
      />
    </div>
  );
}
