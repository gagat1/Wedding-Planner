import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Paperclip,
  Plus,
  Scale,
  Star,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, uploadFile } from '../../lib/api.ts';
import {
  calculateComparisonResults,
  formatCompactIDR,
  formatDateID,
  formatIDR,
  isSafeHttpUrl,
  normalizePriceToRating,
  todayJakartaISO,
} from '../../lib/formatters.ts';
import { VENDOR_STATUS_LABEL, labelOf } from '../../lib/labels.ts';
import type {
  Vendor,
  VendorCategory,
  VendorComparison,
  VendorComparisonCriterion,
  VendorComparisonScore,
  VendorEventAssociation,
} from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { useToast } from '../ui/Toast.tsx';

const VENDOR_CATEGORIES: VendorCategory[] = [
  'Venue',
  'Catering',
  'Dekorasi',
  'Fotografer',
  'Videografer',
  'MUA',
  'Busana',
  'Cincin',
  'Undangan',
  'Souvenir',
  'Hiburan',
  'Transportasi',
];

const DEFAULT_CRITERIA: Omit<VendorComparisonCriterion, 'id' | 'comparisonId'>[] = [
  { name: 'Harga', weight: 25, isPriceCriterion: true },
  { name: 'Kualitas', weight: 20 },
  { name: 'Paket layanan', weight: 20 },
  { name: 'Reputasi', weight: 15 },
  { name: 'Komunikasi', weight: 10 },
  { name: 'Kesesuaian konsep', weight: 10 },
];

interface VendorComparisonModuleProps {
  comparisons: VendorComparison[];
  vendors: Vendor[];
  onRefresh: () => Promise<void>;
}

function eventLabel(assoc?: VendorEventAssociation): string {
  if (assoc === 'engagement') return 'Lamaran';
  if (assoc === 'both') return 'Lamaran & Pernikahan';
  return 'Pernikahan';
}

export function VendorComparisonModule({ comparisons, vendors, onRefresh }: VendorComparisonModuleProps) {
  const { showToast } = useToast();
  const [selectedId, setSelectedId] = useState<string>(comparisons[0]?.id || '');
  const [mobileMode, setMobileMode] = useState<'cards' | 'matrix'>('matrix');
  const [expandedCardVendor, setExpandedCardVendor] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [scoreModal, setScoreModal] = useState<{
    vendorId: string;
    criterionId: string;
  } | null>(null);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VendorComparison | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const activeComparison = useMemo(
    () => comparisons.find((c) => c.id === selectedId) || comparisons[0] || null,
    [comparisons, selectedId],
  );

  const results = useMemo(
    () => (activeComparison ? calculateComparisonResults(activeComparison, vendors) : []),
    [activeComparison, vendors],
  );

  const topWinnerId = results[0]?.vendorId;

  const [cForm, setCForm] = useState({
    name: '',
    category: 'Dekorasi' as VendorCategory,
    relatedEvent: 'wedding' as VendorEventAssociation,
    maxBudget: 0,
    selectedVendorIds: [] as string[],
    criteria: DEFAULT_CRITERIA.map((c, idx) => ({ ...c, tempId: `cr-${idx}` })),
    notes: '',
  });

  const [sForm, setSForm] = useState({
    rating: 4,
    notes: '',
    evidenceUrl: '',
    evidenceImage: '',
  });

  const [finalForm, setFinalForm] = useState({
    finalSelectedVendorId: '',
    selectionReason: '',
    transferToStatus: 'Booked' as '' | 'Shortlisted' | 'Booked',
  });

  const weightSum = cForm.criteria.reduce((sum, cr) => sum + (Number(cr.weight) || 0), 0);

  function openCreateComparison() {
    const defaultCat: VendorCategory = 'Dekorasi';
    const matching = vendors.filter((v) => v.category === defaultCat).slice(0, 3).map((v) => v.id);
    setCForm({
      name: '',
      category: defaultCat,
      relatedEvent: 'wedding',
      maxBudget: 0,
      selectedVendorIds: matching.length >= 2 ? matching : vendors.slice(0, 2).map((v) => v.id),
      criteria: DEFAULT_CRITERIA.map((c, idx) => ({ ...c, tempId: `cr-${idx}` })),
      notes: '',
    });
    setCreateOpen(true);
  }

  function toggleVendorSelection(vendorId: string) {
    setCForm((prev) => {
      const exists = prev.selectedVendorIds.includes(vendorId);
      if (exists) {
        return { ...prev, selectedVendorIds: prev.selectedVendorIds.filter((id) => id !== vendorId) };
      }
      if (prev.selectedVendorIds.length >= 5) {
        showToast('Maksimal 5 vendor dalam satu perbandingan', 'info');
        return prev;
      }
      return { ...prev, selectedVendorIds: [...prev.selectedVendorIds, vendorId] };
    });
  }

  async function handleCreateComparison(e: FormEvent) {
    e.preventDefault();
    if (cForm.selectedVendorIds.length < 2 || cForm.selectedVendorIds.length > 5) {
      showToast('Pilih 2 hingga 5 vendor untuk dibandingkan', 'error');
      return;
    }
    if (Math.round(weightSum) !== 100) {
      showToast(`Total bobot kriteria saat ini ${weightSum}%. Harus tepat 100%.`, 'error');
      return;
    }
    setSaving(true);
    try {
      const items = cForm.selectedVendorIds.map((vid) => {
        const v = vendors.find((ven) => ven.id === vid);
        return {
          vendorId: vid,
          quotedPrice: v?.negotiatedPrice || v?.quotationPrice || 0,
          packageSummary: v?.packageDetails || '',
          facilities: v?.notes || '',
          paymentTerms: v?.paymentTerms || '',
        };
      });
      const criteria = cForm.criteria.map((cr) => ({
        id: cr.tempId,
        name: cr.name,
        weight: Number(cr.weight),
        isPriceCriterion: Boolean(cr.isPriceCriterion),
      }));
      const priceCriterion = criteria.find((c) => c.isPriceCriterion);
      const initialScores = priceCriterion
        ? items.map((it) => ({
            vendorId: it.vendorId,
            criterionId: priceCriterion.id,
            rating: Math.round(normalizePriceToRating(it.quotedPrice, cForm.maxBudget)),
            notes: `Otomatis dinormalisasi terhadap batas anggaran ${formatIDR(cForm.maxBudget)}`,
          }))
        : [];

      const res = await apiRequest<{ comparison: VendorComparison }>('/api/comparisons', {
        method: 'POST',
        body: JSON.stringify({
          name: cForm.name.trim(),
          category: cForm.category,
          relatedEvent: cForm.relatedEvent,
          maxBudget: Number(cForm.maxBudget) || 0,
          comparisonDate: todayJakartaISO(),
          items,
          criteria,
          scores: initialScores,
          notes: cForm.notes,
        }),
      });
      setCreateOpen(false);
      setSelectedId(res.comparison.id);
      showToast('Perbandingan vendor dibuat');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat perbandingan', 'error');
    } finally {
      setSaving(false);
    }
  }

  function openScoreEditor(vendorId: string, criterionId: string) {
    if (!activeComparison) return;
    const existing = activeComparison.scores.find(
      (s) => s.vendorId === vendorId && s.criterionId === criterionId,
    );
    setSForm({
      rating: existing?.rating || 4,
      notes: existing?.notes || '',
      evidenceUrl: existing?.evidenceUrl || '',
      evidenceImage: existing?.evidenceImage || '',
    });
    setScoreModal({ vendorId, criterionId });
  }

  async function handleEvidenceUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setSForm((prev) => ({ ...prev, evidenceImage: res.url }));
      showToast('Bukti gambar diunggah');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah bukti', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveScore(e: FormEvent) {
    e.preventDefault();
    if (!activeComparison || !scoreModal) return;
    if (sForm.evidenceUrl && !isSafeHttpUrl(sForm.evidenceUrl)) {
      showToast('URL bukti harus diawali http:// atau https://', 'error');
      return;
    }
    setSaving(true);
    try {
      const remaining = activeComparison.scores.filter(
        (s) => !(s.vendorId === scoreModal.vendorId && s.criterionId === scoreModal.criterionId),
      );
      const updatedScore: VendorComparisonScore = {
        id: `sc-${Date.now()}`,
        comparisonId: activeComparison.id,
        vendorId: scoreModal.vendorId,
        criterionId: scoreModal.criterionId,
        rating: sForm.rating,
        notes: sForm.notes,
        evidenceUrl: sForm.evidenceUrl || undefined,
        evidenceImage: sForm.evidenceImage || undefined,
      };
      await apiRequest(`/api/comparisons/${activeComparison.id}`, {
        method: 'PUT',
        body: JSON.stringify({ scores: [...remaining, updatedScore] }),
      });
      setScoreModal(null);
      showToast('Penilaian kriteria disimpan');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan nilai', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveFinalVendor(e: FormEvent) {
    e.preventDefault();
    if (!activeComparison) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ comparison: VendorComparison; vendor?: Vendor }>(
        `/api/comparisons/${activeComparison.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            finalSelectedVendorId: finalForm.finalSelectedVendorId,
            selectionReason: finalForm.selectionReason,
            status: 'Finalized',
            transferToStatus: finalForm.transferToStatus || undefined,
          }),
        },
      );
      setFinalizeOpen(false);
      showToast(
        res.vendor
          ? `${res.vendor.name} terpilih dan dipindahkan ke status ${labelOf(VENDOR_STATUS_LABEL, res.vendor.status)}`
          : 'Vendor final berhasil dipilih',
      );
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan keputusan', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleDeleteComparison() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Close right away: the item disappears optimistically and is put back
    // (with an error toast) if the delete fails.
    setDeleteTarget(null);
    setSelectedId('');
    showToast('Perbandingan dihapus');
    apiRequest(`/api/comparisons/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
      });
  }

  return (
    <div className="space-y-5">
      {/* Header Controls & Saved Comparison History Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full">
          {comparisons.map((comp) => (
            <button
              key={comp.id}
              type="button"
              onClick={() => setSelectedId(comp.id)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeComparison?.id === comp.id
                  ? 'bg-[#393737] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/12 text-[#393737]'
              }`}
            >
              {comp.name}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openCreateComparison}
          className="min-h-[42px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Perbandingan</span>
        </button>
      </div>

      {!activeComparison ? (
        <div className="bg-[#FFFFFF] rounded-2xl p-8 text-center border border-[#393737]/8">
          <Scale className="w-8 h-8 text-[#89847D] mx-auto mb-2" />
          <p className="font-editorial text-xl text-[#393737]">Belum ada perbandingan vendor</p>
          <p className="text-xs text-[#89847D] mt-1 mb-4">
            Bandingkan 2–5 vendor lamaran maupun pernikahan secara objektif dengan bobot kriteria yang bisa disesuaikan.
          </p>
          <button
            type="button"
            onClick={openCreateComparison}
            className="min-h-[44px] px-5 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold"
          >
            Mulai Bandingkan Vendor
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Active Comparison Overview Card */}
          <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#89847D]">
                  <span className="font-medium text-[#5C6D57]">{eventLabel(activeComparison.relatedEvent)}</span>
                  <span className="mx-1.5">·</span>
                  <span>{activeComparison.category}</span>
                  <span className="mx-1.5">·</span>
                  <span>{formatDateID(activeComparison.comparisonDate)}</span>
                  <span className="mx-1.5">·</span>
                  <span>{activeComparison.status}</span>
                </p>
                <h2 className="font-editorial text-2xl text-[#393737] mt-0.5">{activeComparison.name}</h2>
                <p className="text-xs text-[#89847D] mt-1 tabular-nums">
                  Batas Anggaran: <span className="font-semibold text-[#393737]">{formatIDR(activeComparison.maxBudget)}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFinalForm({
                      finalSelectedVendorId: activeComparison.finalSelectedVendorId || topWinnerId || '',
                      selectionReason: activeComparison.selectionReason || '',
                      transferToStatus: 'Booked',
                    });
                    setFinalizeOpen(true);
                  }}
                  className="min-h-[40px] px-4 rounded-full bg-[#393737] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Pilih Vendor Final</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeComparison)}
                  aria-label="Hapus perbandingan"
                  className="min-w-[40px] min-h-[40px] rounded-full border border-[#393737]/12 flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {activeComparison.finalSelectedVendorId && (
              <div className="p-3.5 rounded-2xl bg-[#EEF1EC] border border-[#5C6D57]/25 flex items-start gap-3">
                <Award className="w-5 h-5 text-[#5C6D57] shrink-0 mt-0.5" />
                <div className="text-xs">
                  {(() => {
                    const chosen = vendors.find((v) => v.id === activeComparison.finalSelectedVendorId);
                    return (
                      <p className="font-semibold text-[#393737]">
                        Keputusan Final: {chosen?.name || 'Vendor Terpilih'}
                        {chosen?.status ? ` (${labelOf(VENDOR_STATUS_LABEL, chosen.status)})` : ''}
                      </p>
                    );
                  })()}
                  {activeComparison.selectionReason && (
                    <p className="text-[#393737]/80 mt-0.5">{activeComparison.selectionReason}</p>
                  )}
                </div>
              </div>
            )}

            {/* Mobile Layout Switcher (Matrix vs Stacked Cards) */}
            <div className="flex items-center justify-between pt-2 border-t border-[#393737]/8">
              <p className="text-xs text-[#89847D]">
                Skor Tertinggi:{' '}
                <span className="font-semibold text-[#5C6D57]">
                  {results[0]?.vendorName} ({results[0]?.weightedScore}/5.00)
                </span>
              </p>
              <div className="flex items-center gap-1 p-1 bg-[#F8F6F1] rounded-full">
                <button
                  type="button"
                  onClick={() => setMobileMode('matrix')}
                  className={`min-h-[32px] px-3 rounded-full text-[11px] font-medium ${
                    mobileMode === 'matrix' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
                  }`}
                >
                  Tabel
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMode('cards')}
                  className={`min-h-[32px] px-3 rounded-full text-[11px] font-medium ${
                    mobileMode === 'cards' ? 'bg-[#393737] text-white' : 'text-[#89847D]'
                  }`}
                >
                  Kartu
                </button>
              </div>
            </div>
          </div>

          {/* VIEW 1: Horizontally Scrollable Comparison Matrix */}
          {mobileMode === 'matrix' && (
            <div className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left min-w-[600px]">
                  <thead>
                    <tr className="border-b border-[#393737]/10 bg-[#F8F6F1]/70">
                      <th className="sticky left-0 z-10 bg-[#F8F6F1] px-4 py-3.5 text-xs font-semibold text-[#393737] w-44 min-w-[160px] border-r border-[#393737]/10">
                        Kriteria &amp; Bobot
                      </th>
                      {results.map((res) => {
                        const vendor = vendors.find((v) => v.id === res.vendorId);
                        const isBest = res.vendorId === topWinnerId;
                        const isChosen = res.vendorId === activeComparison.finalSelectedVendorId;
                        return (
                          <th key={res.vendorId} className="px-4 py-3.5 min-w-[180px] align-top">
                            <div className="flex items-center gap-2.5">
                              <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#EAE3D8] shrink-0">
                                <SafeImage
                                  src={vendor?.logoUrl || vendor?.coverImage}
                                  alt={res.vendorName}
                                  className="w-full h-full object-cover"
                                  fallbackLabel={res.vendorName.slice(0, 2)}
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#393737] line-clamp-1">{res.vendorName}</p>
                                <p className="text-[11px] font-normal text-[#89847D] tabular-nums">
                                  {formatCompactIDR(res.quotedPrice)}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 flex items-baseline gap-2">
                              <span className="text-lg font-semibold text-[#393737] tabular-nums">
                                {res.weightedScore.toFixed(2)}
                              </span>
                              <span className="text-[11px] text-[#89847D]">/ 5.00</span>
                              {isChosen ? (
                                <span className="text-[11px] font-semibold text-[#5C6D57]">· Terpilih</span>
                              ) : isBest ? (
                                <span className="text-[11px] font-semibold text-[#5C6D57]">· Terbaik</span>
                              ) : null}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#393737]/8 text-xs">
                    <tr>
                      <td className="sticky left-0 z-10 bg-[#FFFFFF] px-4 py-3 font-medium text-[#393737] border-r border-[#393737]/10">
                        Harga Penawaran
                      </td>
                      {results.map((res) => (
                        <td key={res.vendorId} className="px-4 py-3 tabular-nums">
                          <span className="font-semibold text-[#393737]">{formatIDR(res.quotedPrice)}</span>
                          <span className={`block text-[11px] mt-0.5 ${res.isWithinBudget ? 'text-[#5C6D57]' : 'text-[#8F4A42]'}`}>
                            {res.isWithinBudget ? 'Sesuai budget' : 'Melebihi batas'}
                          </span>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="sticky left-0 z-10 bg-[#FFFFFF] px-4 py-3 font-medium text-[#393737] border-r border-[#393737]/10">
                        Detail Paket &amp; Fasilitas
                      </td>
                      {results.map((res) => {
                        const item = activeComparison.items.find((it) => it.vendorId === res.vendorId);
                        return (
                          <td key={res.vendorId} className="px-4 py-3 align-top text-[#393737]/80">
                            <p className="line-clamp-3 leading-relaxed">{item?.packageSummary || '—'}</p>
                            {item?.paymentTerms && (
                              <p className="text-[11px] text-[#89847D] mt-1">Termin: {item.paymentTerms}</p>
                            )}
                          </td>
                        );
                      })}
                    </tr>

                    {activeComparison.criteria.map((criterion) => (
                      <tr key={criterion.id}>
                        <td className="sticky left-0 z-10 bg-[#FFFFFF] px-4 py-3 border-r border-[#393737]/10">
                          <p className="font-medium text-[#393737]">{criterion.name}</p>
                          <p className="text-[11px] text-[#89847D] tabular-nums">Bobot {criterion.weight}%</p>
                        </td>
                        {results.map((res) => {
                          const bd = res.breakdown.find((b) => b.criterionId === criterion.id);
                          const stored = activeComparison.scores.find(
                            (s) => s.vendorId === res.vendorId && s.criterionId === criterion.id,
                          );
                          return (
                            <td key={res.vendorId} className="px-4 py-3 align-top">
                              <button
                                type="button"
                                onClick={() => openScoreEditor(res.vendorId, criterion.id)}
                                className="w-full text-left group rounded-xl p-1.5 -m-1.5 hover:bg-[#F8F6F1] transition-colors"
                              >
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((st) => (
                                    <Star
                                      key={st}
                                      className={`w-3.5 h-3.5 ${
                                        st <= Math.round(bd?.effectiveRating || 0)
                                          ? 'fill-[#B5945B] text-[#B5945B]'
                                          : 'text-[#EAE3D8]'
                                      }`}
                                    />
                                  ))}
                                  <span className="ml-1 font-semibold tabular-nums text-[#393737]">
                                    {bd?.effectiveRating || 0}
                                  </span>
                                </div>
                                {stored?.notes && (
                                  <p className="text-[11px] text-[#89847D] mt-1 line-clamp-2">{stored.notes}</p>
                                )}
                                {(stored?.evidenceUrl || stored?.evidenceImage) && (
                                  <span className="text-[11px] text-[#5C6D57] mt-0.5 inline-flex items-center gap-1">
                                    <Paperclip className="w-3 h-3" />
                                    <span>Bukti terlampir</span>
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 2: Mobile Expandable Stacked Vendor Cards */}
          {mobileMode === 'cards' && (
            <div className="space-y-3">
              {results.map((res, rankIdx) => {
                const vendor = vendors.find((v) => v.id === res.vendorId);
                const item = activeComparison.items.find((it) => it.vendorId === res.vendorId);
                const isExpanded = expandedCardVendor === res.vendorId;
                const isBest = res.vendorId === topWinnerId;
                return (
                  <div
                    key={res.vendorId}
                    className={`bg-[#FFFFFF] rounded-2xl p-4 border ${
                      isBest ? 'border-[#5C6D57]' : 'border-[#393737]/8'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#EAE3D8] shrink-0">
                          <SafeImage
                            src={vendor?.logoUrl || vendor?.coverImage}
                            alt={res.vendorName}
                            className="w-full h-full object-cover"
                            fallbackLabel={res.vendorName.slice(0, 2)}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-[#89847D]">
                            Peringkat #{rankIdx + 1} {isBest && '· Skor Terbaik'}
                          </p>
                          <h3 className="text-sm font-semibold text-[#393737] truncate">{res.vendorName}</h3>
                          <p className="text-xs text-[#89847D] tabular-nums">{formatIDR(res.quotedPrice)}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xl font-semibold text-[#393737] tabular-nums">
                          {res.weightedScore.toFixed(2)}
                        </p>
                        <p className="text-[11px] text-[#89847D]">/ 5.00</p>
                      </div>
                    </div>

                    {item?.packageSummary && (
                      <p className="text-xs text-[#393737]/80 mt-3 leading-relaxed">{item.packageSummary}</p>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedCardVendor(isExpanded ? null : res.vendorId)}
                      className="mt-3 w-full min-h-[40px] rounded-full bg-[#F8F6F1] text-xs font-medium text-[#393737] flex items-center justify-center gap-1.5"
                    >
                      <span>{isExpanded ? 'Tutup Rincian Kriteria' : 'Lihat & Nilai Kriteria'}</span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-[#393737]/8 space-y-2.5">
                        {activeComparison.criteria.map((cr) => {
                          const bd = res.breakdown.find((b) => b.criterionId === cr.id);
                          const stored = activeComparison.scores.find(
                            (s) => s.vendorId === res.vendorId && s.criterionId === cr.id,
                          );
                          return (
                            <div
                              key={cr.id}
                              onClick={() => openScoreEditor(res.vendorId, cr.id)}
                              className="p-3 rounded-xl bg-[#F8F6F1]/70 flex items-center justify-between gap-3 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-[#393737]">
                                  {cr.name} ({cr.weight}%)
                                </p>
                                {stored?.notes && (
                                  <p className="text-[11px] text-[#89847D] mt-0.5 line-clamp-1">{stored.notes}</p>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <Star className="w-3.5 h-3.5 fill-[#B5945B] text-[#B5945B]" />
                                <span className="text-xs font-semibold tabular-nums">{bd?.effectiveRating || 0}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create Comparison Bottom Sheet */}
      <BottomSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Perbandingan Vendor"
        subtitle="Pilih 2–5 vendor dan sesuaikan bobot kriteria (total 100%)."
        footer={
          <div className="flex items-center justify-between gap-3">
            <span className={`text-xs font-semibold tabular-nums ${weightSum === 100 ? 'text-[#5C6D57]' : 'text-[#8F4A42]'}`}>
              Total Bobot: {weightSum}%
            </span>
            <button
              type="submit"
              form="create-comp-form"
              disabled={saving || weightSum !== 100 || cForm.selectedVendorIds.length < 2}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Buat Perbandingan'}
            </button>
          </div>
        }
      >
        <form id="create-comp-form" onSubmit={handleCreateComparison} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Perbandingan</label>
            <input
              type="text"
              required
              value={cForm.name}
              onChange={(e) => setCForm({ ...cForm, name: e.target.value })}
              placeholder="Contoh: Komparasi Catering Lamaran"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Untuk Acara</label>
            <select
              value={cForm.relatedEvent}
              onChange={(e) => setCForm({ ...cForm, relatedEvent: e.target.value as VendorEventAssociation })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="engagement">Lamaran</option>
              <option value="wedding">Pernikahan</option>
              <option value="both">Lamaran &amp; Pernikahan</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori Vendor</label>
            <select
              value={cForm.category}
              onChange={(e) => setCForm({ ...cForm, category: e.target.value as VendorCategory })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {VENDOR_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">
              Batas Anggaran Maksimal ({formatIDR(cForm.maxBudget)})
            </label>
            <input
              type="number"
              min={0}
              step={1000000}
              value={cForm.maxBudget}
              onChange={(e) => setCForm({ ...cForm, maxBudget: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-2">
              Pilih Vendor (2–5 vendor, terpilih: {cForm.selectedVendorIds.length})
            </label>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {vendors.map((v) => {
                const picked = cForm.selectedVendorIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => toggleVendorSelection(v.id)}
                    className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-colors ${
                      picked ? 'border-[#5C6D57] bg-[#EEF1EC]' : 'border-[#393737]/10 bg-[#F8F6F1]/50'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#393737]">{v.name}</p>
                      <p className="text-[11px] text-[#89847D] tabular-nums">
                        {v.category} · {eventLabel(v.eventAssociation)} · {formatIDR(v.negotiatedPrice || v.quotationPrice)}
                      </p>
                    </div>
                    {picked && <Check className="w-4 h-4 text-[#5C6D57]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-2">Bobot Kriteria (Total 100%)</label>
            <div className="space-y-2">
              {cForm.criteria.map((cr, idx) => (
                <div key={cr.tempId} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cr.name}
                    onChange={(e) => {
                      const next = [...cForm.criteria];
                      next[idx].name = e.target.value;
                      setCForm({ ...cForm, criteria: next });
                    }}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#F8F6F1] border border-[#393737]/12 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={cr.weight}
                    onChange={(e) => {
                      const next = [...cForm.criteria];
                      next[idx].weight = Number(e.target.value);
                      setCForm({ ...cForm, criteria: next });
                    }}
                    className="w-20 min-h-[40px] px-3 rounded-xl bg-[#F8F6F1] border border-[#393737]/12 text-xs tabular-nums text-right"
                  />
                  <span className="text-xs text-[#89847D]">%</span>
                </div>
              ))}
            </div>
          </div>
        </form>
      </BottomSheet>

      {/* Score & Evidence Modal */}
      <BottomSheet
        open={Boolean(scoreModal)}
        onClose={() => setScoreModal(null)}
        title="Nilai Kriteria Vendor"
        subtitle={
          scoreModal && activeComparison
            ? `${vendors.find((v) => v.id === scoreModal.vendorId)?.name || ''} · ${
                activeComparison.criteria.find((c) => c.id === scoreModal.criterionId)?.name || ''
              }`
            : ''
        }
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setScoreModal(null)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="score-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan Nilai'}
            </button>
          </div>
        }
      >
        <form id="score-form" onSubmit={handleSaveScore} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-2">Rating (1–5)</label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSForm({ ...sForm, rating: r })}
                  className={`min-w-[46px] min-h-[46px] rounded-2xl border flex items-center justify-center gap-1 text-sm font-semibold ${
                    sForm.rating === r
                      ? 'bg-[#393737] text-white border-[#393737]'
                      : 'bg-[#F8F6F1] text-[#393737] border-[#393737]/12'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Catatan Penilaian</label>
            <textarea
              rows={3}
              value={sForm.notes}
              onChange={(e) => setSForm({ ...sForm, notes: e.target.value })}
              placeholder="Alasan skor, kelebihan atau kekurangan vendor..."
              className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Tautan Bukti (Quotation / Review)</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={sForm.evidenceUrl}
                onChange={(e) => setSForm({ ...sForm, evidenceUrl: e.target.value })}
                placeholder="https://..."
                className="flex-1 min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
              {sForm.evidenceUrl && isSafeHttpUrl(sForm.evidenceUrl) && (
                <a
                  href={sForm.evidenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-[44px] min-h-[44px] rounded-2xl bg-[#F8F6F1] flex items-center justify-center text-[#5C6D57]"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Lampiran Foto Bukti</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs font-medium cursor-pointer">
              <Paperclip className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : sForm.evidenceImage ? 'Ganti Gambar Bukti' : 'Unggah Gambar Bukti'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleEvidenceUpload} />
            </label>
            {sForm.evidenceImage && (
              <SafeImage src={sForm.evidenceImage} alt="Bukti" className="mt-2 h-32 w-full object-cover rounded-xl" />
            )}
          </div>
        </form>
      </BottomSheet>

      {/* Finalize Selected Vendor Sheet with Transfer Option */}
      <BottomSheet
        open={finalizeOpen}
        onClose={() => setFinalizeOpen(false)}
        title="Pilih Vendor Final"
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setFinalizeOpen(false)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="finalize-comp-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Tetapkan Pilihan'}
            </button>
          </div>
        }
      >
        <form id="finalize-comp-form" onSubmit={handleSaveFinalVendor} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Vendor Terpilih</label>
            <select
              required
              value={finalForm.finalSelectedVendorId}
              onChange={(e) => setFinalForm({ ...finalForm, finalSelectedVendorId: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="">— Pilih Vendor —</option>
              {results.map((r) => (
                <option key={r.vendorId} value={r.vendorId}>
                  {r.vendorName} (Skor {r.weightedScore}/5 · {formatCompactIDR(r.quotedPrice)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Pindahkan Status ke Manajemen Vendor</label>
            <select
              value={finalForm.transferToStatus}
              onChange={(e) =>
                setFinalForm({ ...finalForm, transferToStatus: e.target.value as '' | 'Shortlisted' | 'Booked' })
              }
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Booked">Tetapkan sebagai Booked</option>
              <option value="Shortlisted">Tetapkan sebagai Kandidat</option>
              <option value="">Hanya Tandai di Perbandingan</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Alasan Pemilihan</label>
            <textarea
              rows={3}
              value={finalForm.selectionReason}
              onChange={(e) => setFinalForm({ ...finalForm, selectionReason: e.target.value })}
              placeholder="Mengapa vendor ini paling cocok untuk acara Anda..."
              className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteComparison}
        loading={saving}
        title="Hapus Perbandingan"
        description={`Yakin ingin menghapus perbandingan "${deleteTarget?.name}"?`}
      />
    </div>
  );
}
