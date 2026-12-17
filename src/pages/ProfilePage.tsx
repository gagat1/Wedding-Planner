import { Camera, Clock, Plus, Sparkles, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, uploadFile } from '../lib/api.ts';
import { formatDateID, formatIDR } from '../lib/formatters.ts';
import type { ActivityEntry, UserProfile, Wedding, WeddingMember } from '../types/wedding.ts';
import { BottomSheet } from '../components/ui/BottomSheet.tsx';
import { SafeImage } from '../components/ui/SafeImage.tsx';
import { useToast } from '../components/ui/Toast.tsx';

interface ProfilePageProps {
  user: UserProfile;
  wedding: Wedding;
  members: WeddingMember[];
  recentActivities?: ActivityEntry[];
  onWeddingUpdated: (wedding: Wedding) => void;
  onUserUpdated: (user: UserProfile) => void;
  onRefresh: () => Promise<void>;
  onOpenSetupWizard: () => void;
}

const THEMES: { id: UserProfile['themePreference']; label: string; swatch: string }[] = [
  { id: 'sage', label: 'Muted Sage', swatch: '#5C6D57' },
  { id: 'champagne', label: 'Warm Champagne', swatch: '#7B6A58' },
  { id: 'olive', label: 'Javanese Olive', swatch: '#4F5D4A' },
];

export function ProfilePage({
  user,
  wedding,
  members,
  recentActivities = [],
  onWeddingUpdated,
  onUserUpdated,
  onRefresh,
  onOpenSetupWizard,
}: ProfilePageProps) {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);

  const [wForm, setWForm] = useState({
    brideName: wedding.brideName,
    groomName: wedding.groomName,
    couplePhoto: wedding.couplePhoto || '',
    engagementName: wedding.engagementName || '',
    engagementTargetMonth: wedding.engagementTargetMonth || 'Januari 2027',
    engagementStatus: wedding.engagementStatus || 'Persiapan',
    engagementDate: wedding.engagementDate || '',
    engagementVenue: wedding.engagementVenue || '',
    engagementTheme: wedding.engagementTheme || '',
    estimatedEngagementBudget: wedding.estimatedEngagementBudget || 0,
    weddingName: wedding.weddingName || '',
    weddingTargetMonth: wedding.weddingTargetMonth || 'Mei 2027',
    weddingStatus: wedding.weddingStatus || 'Persiapan',
    weddingDate: wedding.weddingDate || '',
    akadDate: wedding.akadDate || '',
    receptionDate: wedding.receptionDate || '',
    akadLocation: wedding.akadLocation || '',
    receptionLocation: wedding.receptionLocation || '',
    estimatedGuestCount: wedding.estimatedGuestCount || 0,
    weddingTheme: wedding.weddingTheme || '',
    estimatedTotalBudget: wedding.estimatedTotalBudget || 0,
  });

  useEffect(() => {
    setWForm({
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      couplePhoto: wedding.couplePhoto || '',
      engagementName: wedding.engagementName || '',
      engagementTargetMonth: wedding.engagementTargetMonth || 'Januari 2027',
      engagementStatus: wedding.engagementStatus || 'Persiapan',
      engagementDate: wedding.engagementDate || '',
      engagementVenue: wedding.engagementVenue || '',
      engagementTheme: wedding.engagementTheme || '',
      estimatedEngagementBudget: wedding.estimatedEngagementBudget || 0,
      weddingName: wedding.weddingName || '',
      weddingTargetMonth: wedding.weddingTargetMonth || 'Mei 2027',
      weddingStatus: wedding.weddingStatus || 'Persiapan',
      weddingDate: wedding.weddingDate || '',
      akadDate: wedding.akadDate || '',
      receptionDate: wedding.receptionDate || '',
      akadLocation: wedding.akadLocation || '',
      receptionLocation: wedding.receptionLocation || '',
      estimatedGuestCount: wedding.estimatedGuestCount || 0,
      weddingTheme: wedding.weddingTheme || '',
      estimatedTotalBudget: wedding.estimatedTotalBudget || 0,
    });
  }, [wedding]);

  const [mForm, setMForm] = useState({
    name: '',
    email: '',
    role: 'Partner' as WeddingMember['role'],
    relationLabel: '',
  });

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setWForm((prev) => ({ ...prev, couplePhoto: res.url }));
      const updated = await apiRequest<{ wedding: Wedding }>('/api/wedding', {
        method: 'PUT',
        body: JSON.stringify({ couplePhoto: res.url }),
      });
      onWeddingUpdated(updated.wedding);
      showToast('Foto pasangan diperbarui');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah foto', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveWedding(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ wedding: Wedding }>('/api/wedding', {
        method: 'PUT',
        body: JSON.stringify(wForm),
      });
      onWeddingUpdated(res.wedding);
      showToast('Profil pasangan & jadwal acara disimpan');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan perubahan', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleThemeChange(theme: UserProfile['themePreference']) {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ themePreference: theme }),
      });
      onUserUpdated(res.user);
      showToast('Tema tampilan diperbarui');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah tema', 'error');
    }
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/wedding/members', {
        method: 'POST',
        body: JSON.stringify(mForm),
      });
      setMemberModalOpen(false);
      setMForm({ name: '', email: '', role: 'Partner', relationLabel: '' });
      showToast('Kolaborator ditambahkan');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah kolaborator', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangeMemberRole(memberId: string, nextRole: WeddingMember['role']) {
    try {
      await apiRequest(`/api/wedding/members/${memberId}`, {
        method: 'PUT',
        body: JSON.stringify({ role: nextRole }),
      });
      showToast(`Peran kolaborator diubah ke ${nextRole}`);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah peran', 'error');
    }
  }

  async function handleRemoveMember(id: string) {
    try {
      await apiRequest(`/api/wedding/members/${id}`, { method: 'DELETE' });
      showToast('Kolaborator dihapus');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus kolaborator', 'error');
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Couple Header */}
      <section className="bg-[#FFFFFF] rounded-3xl p-5 sm:p-6 border border-[#393737]/8 flex items-center gap-4">
        <div className="relative w-20 h-20 rounded-full overflow-hidden bg-[#EAE3D8] shrink-0">
          <SafeImage
            src={wForm.couplePhoto}
            alt="Foto Pasangan"
            className="w-full h-full object-cover"
            fallbackLabel={wedding.brideName.slice(0, 1)}
          />
          <label className="absolute inset-0 bg-[#393737]/35 opacity-0 hover:opacity-100 flex items-center justify-center text-white cursor-pointer transition-opacity">
            <Camera className="w-5 h-5" />
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
          </label>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-editorial text-2xl text-[#393737] truncate">
            {wedding.brideName} &amp; {wedding.groomName}
          </h2>
          <p className="text-xs text-[#89847D] truncate">{user.email}</p>
          <label className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6D57] mt-1.5 cursor-pointer">
            <Camera className="w-3.5 h-3.5" />
            <span>{uploading ? 'Mengunggah...' : 'Ubah Foto Sampul'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
          </label>
        </div>
      </section>

      {/* Theme Selector */}
      <section className="bg-[#FFFFFF] rounded-3xl p-5 sm:p-6 border border-[#393737]/8 space-y-3">
        <h3 className="font-editorial text-xl text-[#393737]">Nuansa Warna Aplikasi</h3>
        <div className="grid grid-cols-3 gap-2.5">
          {THEMES.map((t) => {
            const active = user.themePreference === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleThemeChange(t.id)}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  active ? 'border-[#393737] bg-[#F8F6F1]' : 'border-[#393737]/10'
                }`}
              >
                <span className="block w-5 h-5 rounded-full mb-1.5" style={{ backgroundColor: t.swatch }} />
                <span className="text-xs font-medium text-[#393737]">{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Couple, Engagement & Wedding Info Form */}
      <section className="bg-[#FFFFFF] rounded-3xl p-5 sm:p-6 border border-[#393737]/8">
        <h3 className="font-editorial text-xl text-[#393737] mb-4">Profil Pasangan &amp; Rangkaian Acara</h3>
        <form onSubmit={handleSaveWedding} className="space-y-5">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#5C6D57] uppercase tracking-wider">Data Pasangan</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Nama Saya / Mempelai</label>
                <input
                  type="text"
                  required
                  value={wForm.brideName}
                  onChange={(e) => setWForm({ ...wForm, brideName: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Nama Pasangan</label>
                <input
                  type="text"
                  required
                  value={wForm.groomName}
                  onChange={(e) => setWForm({ ...wForm, groomName: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#393737]/8">
            <p className="text-xs font-semibold text-[#5C6D57] uppercase tracking-wider">Acara Lamaran</p>
            <div>
              <label className="block text-xs font-medium mb-1.5">Nama Acara Lamaran</label>
              <input
                type="text"
                value={wForm.engagementName}
                onChange={(e) => setWForm({ ...wForm, engagementName: e.target.value })}
                placeholder="Lamaran Kami"
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Bulan Target</label>
                <input
                  type="text"
                  value={wForm.engagementTargetMonth}
                  onChange={(e) => setWForm({ ...wForm, engagementTargetMonth: e.target.value })}
                  placeholder="Januari 2027"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Status</label>
                <select
                  value={wForm.engagementStatus}
                  onChange={(e) => setWForm({ ...wForm, engagementStatus: e.target.value })}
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
                {wForm.engagementDate && (
                  <button
                    type="button"
                    onClick={() => setWForm({ ...wForm, engagementDate: '' })}
                    className="text-[11px] text-[#89847D] hover:text-[#393737]"
                  >
                    Kosongkan tanggal
                  </button>
                )}
              </div>
              <input
                type="date"
                value={wForm.engagementDate}
                onChange={(e) => setWForm({ ...wForm, engagementDate: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Lokasi Lamaran</label>
              <input
                type="text"
                value={wForm.engagementVenue}
                onChange={(e) => setWForm({ ...wForm, engagementVenue: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Tema Lamaran</label>
              <input
                type="text"
                value={wForm.engagementTheme}
                onChange={(e) => setWForm({ ...wForm, engagementTheme: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Estimasi Anggaran Lamaran ({formatIDR(wForm.estimatedEngagementBudget)})
              </label>
              <input
                type="number"
                min={0}
                step={500000}
                value={wForm.estimatedEngagementBudget}
                onChange={(e) => setWForm({ ...wForm, estimatedEngagementBudget: Number(e.target.value) })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#393737]/8">
            <p className="text-xs font-semibold text-[#5C6D57] uppercase tracking-wider">Acara Pernikahan</p>
            <div>
              <label className="block text-xs font-medium mb-1.5">Nama Acara Pernikahan</label>
              <input
                type="text"
                value={wForm.weddingName}
                onChange={(e) => setWForm({ ...wForm, weddingName: e.target.value })}
                placeholder="Hari Pernikahan Kami"
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Bulan Target</label>
                <input
                  type="text"
                  value={wForm.weddingTargetMonth}
                  onChange={(e) => setWForm({ ...wForm, weddingTargetMonth: e.target.value })}
                  placeholder="Mei 2027"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Status</label>
                <select
                  value={wForm.weddingStatus}
                  onChange={(e) => setWForm({ ...wForm, weddingStatus: e.target.value })}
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
                {wForm.weddingDate && (
                  <button
                    type="button"
                    onClick={() => setWForm({ ...wForm, weddingDate: '' })}
                    className="text-[11px] text-[#89847D] hover:text-[#393737]"
                  >
                    Kosongkan tanggal
                  </button>
                )}
              </div>
              <input
                type="date"
                value={wForm.weddingDate}
                onChange={(e) => setWForm({ ...wForm, weddingDate: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium">Tanggal Akad</label>
                  {wForm.akadDate && (
                    <button
                      type="button"
                      onClick={() => setWForm({ ...wForm, akadDate: '' })}
                      className="text-[11px] text-[#89847D] hover:text-[#393737]"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={wForm.akadDate}
                  onChange={(e) => setWForm({ ...wForm, akadDate: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium">Tanggal Resepsi</label>
                  {wForm.receptionDate && (
                    <button
                      type="button"
                      onClick={() => setWForm({ ...wForm, receptionDate: '' })}
                      className="text-[11px] text-[#89847D] hover:text-[#393737]"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={wForm.receptionDate}
                  onChange={(e) => setWForm({ ...wForm, receptionDate: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Lokasi Akad</label>
              <input
                type="text"
                value={wForm.akadLocation}
                onChange={(e) => setWForm({ ...wForm, akadLocation: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Lokasi Resepsi</label>
              <input
                type="text"
                value={wForm.receptionLocation}
                onChange={(e) => setWForm({ ...wForm, receptionLocation: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Tema Pernikahan</label>
              <input
                type="text"
                value={wForm.weddingTheme}
                onChange={(e) => setWForm({ ...wForm, weddingTheme: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Estimasi Anggaran Pernikahan ({formatIDR(wForm.estimatedTotalBudget)})
              </label>
              <input
                type="number"
                min={0}
                step={1000000}
                value={wForm.estimatedTotalBudget}
                onChange={(e) => setWForm({ ...wForm, estimatedTotalBudget: Number(e.target.value) })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </form>
      </section>

      {/* Partner & Collaborators */}
      <section className="bg-[#FFFFFF] rounded-3xl p-5 sm:p-6 border border-[#393737]/8 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-xl text-[#393737]">Kolaborasi Pasangan &amp; Tim</h3>
            <p className="text-xs text-[#89847D]">Atur peran Owner, Partner, atau Viewer untuk bersama merencanakan acara</p>
          </div>
          <button
            type="button"
            onClick={() => setMemberModalOpen(true)}
            className="min-h-[40px] px-4 rounded-full bg-[#F8F6F1] border border-[#393737]/12 text-xs font-medium flex items-center gap-1.5 shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Undang</span>
          </button>
        </div>
        <div className="divide-y divide-[#393737]/8">
          {members.map((m) => {
            const isPrimaryOwner = m.userId === wedding.ownerId;
            return (
              <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#393737] truncate">
                    {m.name}
                    {m.relationLabel ? ` (${m.relationLabel})` : ''}
                  </p>
                  <p className="text-xs text-[#89847D] truncate">
                    {m.role} · {m.email} · {m.status}
                  </p>
                </div>
                {!isPrimaryOwner && (
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Ubah peran ${m.name}`}
                      value={m.role}
                      onChange={(e) => handleChangeMemberRole(m.id, e.target.value as WeddingMember['role'])}
                      className="min-h-[36px] px-3 rounded-full bg-[#F8F6F1] border border-[#393737]/12 text-xs"
                    >
                      <option value="Owner">Owner</option>
                      <option value="Partner">Partner</option>
                      <option value="Viewer">Viewer</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m.id)}
                      aria-label="Hapus anggota"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Activity History */}
      <section className="bg-[#FFFFFF] rounded-3xl p-5 sm:p-6 border border-[#393737]/8 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-editorial text-xl text-[#393737]">Riwayat Aktivitas Terbaru</h3>
          <Clock className="w-4 h-4 text-[#89847D]" />
        </div>
        {recentActivities.length === 0 ? (
          <p className="text-xs text-[#89847D]">Belum ada aktivitas tercatat.</p>
        ) : (
          <div className="divide-y divide-[#393737]/8">
            {recentActivities.slice(0, 8).map((act) => (
              <div key={act.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-[#393737] truncate">{act.title}</p>
                  <p className="text-[#89847D] mt-0.5">{act.detail}</p>
                </div>
                <span className="text-[11px] text-[#89847D] shrink-0">{formatDateID(act.timestamp)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Re-run Couple Journey Setup Wizard */}
      <button
        type="button"
        onClick={onOpenSetupWizard}
        className="w-full min-h-[48px] rounded-full border border-[#393737]/15 bg-[#FFFFFF] text-[#393737] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#EAE3D8]/40"
      >
        <Sparkles className="w-4 h-4 text-[#5C6D57]" />
        <span>Buka Panduan Setup Perjalanan</span>
      </button>

      <BottomSheet
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title="Undang Kolaborator"
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setMemberModalOpen(false)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="member-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Tambahkan</span>
            </button>
          </div>
        }
      >
        <form id="member-form" onSubmit={handleAddMember} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Nama</label>
            <input
              type="text"
              required
              value={mForm.name}
              onChange={(e) => setMForm({ ...mForm, name: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Email</label>
            <input
              type="email"
              required
              value={mForm.email}
              onChange={(e) => setMForm({ ...mForm, email: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Peran Akses</label>
            <select
              value={mForm.role}
              onChange={(e) => setMForm({ ...mForm, role: e.target.value as WeddingMember['role'] })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Partner">Partner (Pasangan — Edit Penuh)</option>
              <option value="Owner">Owner (Pemilik Bersama)</option>
              <option value="Viewer">Viewer (Keluarga / WO — Lihat)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Keterangan Hubungan (Opsional)</label>
            <input
              type="text"
              value={mForm.relationLabel}
              onChange={(e) => setMForm({ ...mForm, relationLabel: e.target.value })}
              placeholder="Contoh: Mempelai Pria, Wedding Planner, Ibu"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
