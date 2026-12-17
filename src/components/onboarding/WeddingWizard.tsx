import { ArrowLeft, ArrowRight, Camera, Check, Sparkles } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { apiRequest, uploadFile } from '../../lib/api.ts';
import { formatIDR } from '../../lib/formatters.ts';
import type { Wedding } from '../../types/wedding.ts';
import { SafeImage } from '../ui/SafeImage.tsx';
import { useToast } from '../ui/Toast.tsx';

interface WeddingWizardProps {
  wedding: Wedding;
  onComplete: (updated: Wedding) => void;
}

const PRESET_PALETTES = [
  { name: 'Sage & Ivory', colors: ['#F8F6F1', '#EAE3D8', '#9AA895', '#5C6D57'] },
  { name: 'Champagne Linen', colors: ['#F8F6F1', '#E5D8C8', '#B5A491', '#7B6A58'] },
  { name: 'Javanese Olive', colors: ['#F8F6F1', '#DFD9CE', '#879680', '#4F5D4A'] },
  { name: 'Dusty Sand', colors: ['#F8F6F1', '#EDE4DA', '#C8B6A6', '#8D7B68'] },
];

export function WeddingWizard({ wedding, onComplete }: WeddingWizardProps) {
  const { showToast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [applyDefaultChecklist, setApplyDefaultChecklist] = useState(true);

  const [form, setForm] = useState({
    brideName: wedding.brideName || '',
    groomName: wedding.groomName === 'Pasangan' ? '' : wedding.groomName || '',
    couplePhoto: wedding.couplePhoto || '',
    engagementDate: wedding.engagementDate || '',
    engagementVenue: wedding.engagementVenue || '',
    weddingDate: wedding.weddingDate || '',
    akadLocation: wedding.akadLocation || '',
    receptionLocation: wedding.receptionLocation || '',
    estimatedGuestCount: wedding.estimatedGuestCount ?? 0,
    weddingTheme: wedding.weddingTheme || '',
    weddingColorPalette: wedding.weddingColorPalette?.length
      ? wedding.weddingColorPalette
      : PRESET_PALETTES[0].colors,
    estimatedEngagementBudget: wedding.estimatedEngagementBudget ?? 0,
    estimatedTotalBudget: wedding.estimatedTotalBudget ?? 0,
  });

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setForm((prev) => ({ ...prev, couplePhoto: res.url }));
      showToast('Foto pasangan berhasil diunggah');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function finishSetup(skipOptional = false) {
    setSaving(true);
    try {
      const bride = form.brideName.trim() || wedding.brideName;
      const groom = form.groomName.trim() || wedding.groomName || 'Pasangan';
      const payload = {
        brideName: bride,
        groomName: groom,
        couplePhoto: form.couplePhoto || undefined,
        engagementName: wedding.engagementName || 'Lamaran Kami',
        engagementDate: skipOptional ? form.engagementDate || '' : form.engagementDate,
        engagementVenue: skipOptional ? '' : form.engagementVenue,
        weddingName: wedding.weddingName || 'Hari Pernikahan Kami',
        weddingDate: skipOptional ? form.weddingDate || '' : form.weddingDate,
        akadDate: skipOptional ? '' : form.weddingDate || '',
        receptionDate: skipOptional ? '' : form.weddingDate || '',
        akadLocation: skipOptional ? '' : form.akadLocation,
        receptionLocation: skipOptional ? '' : form.receptionLocation,
        estimatedGuestCount: Number(form.estimatedGuestCount) || 0,
        weddingTheme: form.weddingTheme,
        weddingColorPalette: form.weddingColorPalette,
        estimatedEngagementBudget: Number(form.estimatedEngagementBudget) || 0,
        estimatedTotalBudget: Number(form.estimatedTotalBudget) || 0,
        onboardingCompleted: true,
      };
      const res = await apiRequest<{ wedding: Wedding }>('/api/wedding', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (applyDefaultChecklist) {
        await apiRequest('/api/tasks/apply-template', {
          method: 'POST',
          body: JSON.stringify({ eventType: 'both' }),
        });
      }
      showToast('Perjalanan pasangan siap! Selamat merencanakan.');
      onComplete(res.wedding);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F8F6F1] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-xl bg-[#FFFFFF] rounded-3xl p-6 sm:p-8 shadow-[0_4px_20px_rgba(0,0,0,0.05)] border border-[#393737]/8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <p className="text-xs text-[#89847D]">Langkah {step} dari 3</p>
            <h1 className="font-editorial text-2xl sm:text-3xl text-[#393737] mt-0.5">
              {step === 1 && 'Profil Pasangan'}
              {step === 2 && 'Jadwal Lamaran & Pernikahan'}
              {step === 3 && 'Konsep & Estimasi Anggaran'}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => finishSetup(true)}
            disabled={saving}
            className="min-h-[40px] px-3 text-xs font-medium text-[#89847D] hover:text-[#393737] whitespace-nowrap"
          >
            Lewati
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-6">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= step ? 'bg-[#5C6D57]' : 'bg-[#EAE3D8]'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-3 pb-2">
              <div className="relative w-28 h-28 rounded-full overflow-hidden bg-[#EAE3D8] border border-[#393737]/10">
                {form.couplePhoto ? (
                  <SafeImage src={form.couplePhoto} alt="Foto Pasangan" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#89847D]">
                    <Camera className="w-7 h-7" />
                  </div>
                )}
              </div>
              <label className="min-h-[40px] px-4 inline-flex items-center gap-2 rounded-full bg-[#F8F6F1] border border-[#393737]/15 text-xs font-medium text-[#393737] cursor-pointer hover:bg-[#EAE3D8]/60">
                <Camera className="w-3.5 h-3.5" />
                <span>{uploading ? 'Mengunggah...' : 'Unggah Foto Pasangan (Opsional)'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Saya / Mempelai</label>
              <input
                type="text"
                value={form.brideName}
                onChange={(e) => setForm({ ...form, brideName: e.target.value })}
                placeholder="Nama panggilan Anda"
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Pasangan</label>
              <input
                type="text"
                value={form.groomName}
                onChange={(e) => setForm({ ...form, groomName: e.target.value })}
                placeholder="Nama panggilan pasangan"
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#F8F6F1] space-y-3">
              <p className="text-xs font-semibold text-[#5C6D57]">Rencana Lamaran (Opsional)</p>
              <div>
                <label className="block text-xs font-medium text-[#393737] mb-1">Tanggal Lamaran</label>
                <input
                  type="date"
                  value={form.engagementDate}
                  onChange={(e) => setForm({ ...form, engagementDate: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#FFFFFF] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#393737] mb-1">Lokasi / Venue Lamaran</label>
                <input
                  type="text"
                  value={form.engagementVenue}
                  onChange={(e) => setForm({ ...form, engagementVenue: e.target.value })}
                  placeholder="Isi jika lokasi sudah ditentukan"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#FFFFFF] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#F8F6F1] space-y-3">
              <p className="text-xs font-semibold text-[#393737]">Rencana Pernikahan (Opsional)</p>
              <div>
                <label className="block text-xs font-medium text-[#393737] mb-1">Tanggal Pernikahan</label>
                <input
                  type="date"
                  value={form.weddingDate}
                  onChange={(e) => setForm({ ...form, weddingDate: e.target.value })}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#FFFFFF] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#393737] mb-1">Lokasi Akad Nikah</label>
                <input
                  type="text"
                  value={form.akadLocation}
                  onChange={(e) => setForm({ ...form, akadLocation: e.target.value })}
                  placeholder="Isi jika lokasi sudah ditentukan"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#FFFFFF] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#393737] mb-1">Lokasi Resepsi</label>
                <input
                  type="text"
                  value={form.receptionLocation}
                  onChange={(e) => setForm({ ...form, receptionLocation: e.target.value })}
                  placeholder="Isi jika lokasi sudah ditentukan"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#FFFFFF] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
                />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Tema Utama</label>
              <input
                type="text"
                value={form.weddingTheme}
                onChange={(e) => setForm({ ...form, weddingTheme: e.target.value })}
                placeholder="Contoh: Intimate Garden / Modern Javanese"
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#393737] mb-2">Palet Warna</label>
              <div className="grid grid-cols-2 gap-2.5">
                {PRESET_PALETTES.map((palette) => {
                  const selected = JSON.stringify(palette.colors) === JSON.stringify(form.weddingColorPalette);
                  return (
                    <button
                      key={palette.name}
                      type="button"
                      onClick={() => setForm({ ...form, weddingColorPalette: palette.colors })}
                      className={`p-3 rounded-2xl border text-left transition-all ${
                        selected ? 'border-[#5C6D57] bg-[#EEF1EC]' : 'border-[#393737]/12 bg-[#F8F6F1]/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-1.5">
                        {palette.colors.map((hex) => (
                          <span
                            key={hex}
                            className="w-4 h-4 rounded-full border border-[#393737]/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <p className="text-xs font-medium text-[#393737]">{palette.name}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#393737]">Estimasi Anggaran Lamaran (IDR)</label>
                <span className="text-xs text-[#5C6D57] font-medium tabular-nums">
                  {formatIDR(form.estimatedEngagementBudget)}
                </span>
              </div>
              <input
                type="number"
                min={0}
                step={2500000}
                value={form.estimatedEngagementBudget}
                onChange={(e) => setForm({ ...form, estimatedEngagementBudget: Number(e.target.value) })}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums focus:outline-none focus:border-[#5C6D57]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#393737]">Estimasi Anggaran Pernikahan (IDR)</label>
                <span className="text-xs text-[#5C6D57] font-medium tabular-nums">
                  {formatIDR(form.estimatedTotalBudget)}
                </span>
              </div>
              <input
                type="number"
                min={0}
                step={5000000}
                value={form.estimatedTotalBudget}
                onChange={(e) => setForm({ ...form, estimatedTotalBudget: Number(e.target.value) })}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums focus:outline-none focus:border-[#5C6D57]"
              />
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/10 cursor-pointer">
              <input
                type="checkbox"
                checked={applyDefaultChecklist}
                onChange={(e) => setApplyDefaultChecklist(e.target.checked)}
                className="mt-1 w-4 h-4 accent-[#5C6D57]"
              />
              <div>
                <p className="text-xs font-semibold text-[#393737] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#5C6D57]" />
                  Muat Template Checklist Lamaran &amp; Pernikahan
                </p>
                <p className="text-xs text-[#89847D] mt-0.5">
                  Otomatis siapkan 16 tugas lamaran &amp; 47 tugas pernikahan yang siap disesuaikan.
                </p>
              </div>
            </label>
          </div>
        )}

        <div className="mt-7 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="min-h-[46px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium text-[#393737] flex items-center gap-1.5 hover:bg-[#F8F6F1]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="min-h-[46px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold flex items-center gap-2 hover:opacity-95"
            >
              <span>Lanjutkan</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finishSetup(false)}
              disabled={saving}
              className="min-h-[46px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold flex items-center gap-2 hover:opacity-95 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Selesai & Mulai'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
