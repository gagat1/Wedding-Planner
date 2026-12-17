import {
  Briefcase,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Filter,
  MessageCircle,
  Paperclip,
  Pencil,
  Plus,
  Scale,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, uploadFile } from '../lib/api.ts';
import {
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatWhatsAppUrl,
  isSafeHttpUrl,
  todayJakartaISO,
} from '../lib/formatters.ts';
import { VENDOR_STATUS_LABEL, labelOf } from '../lib/labels.ts';
import type {
  EventScope,
  Inspiration,
  Vendor,
  VendorCategory,
  VendorComparison,
  VendorEventAssociation,
  VendorStatus,
  Wedding,
} from '../types/wedding.ts';
import { BottomSheet } from '../components/ui/BottomSheet.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { SafeImage } from '../components/ui/SafeImage.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { VendorComparisonModule } from '../components/vendors/VendorComparisonModule.tsx';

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

const VENDOR_STATUSES: VendorStatus[] = [
  'Prospect',
  'Contacted',
  'Quotation Received',
  'Negotiating',
  'Shortlisted',
  'Booked',
  'Rejected',
];

type VendorViewTab = 'all' | 'shortlisted' | 'compare' | 'booked' | 'payments';

interface VendorsPageProps {
  mode: 'directory' | 'compare';
  onModeChange: (mode: 'directory' | 'compare') => void;
  vendors: Vendor[];
  comparisons: VendorComparison[];
  inspirations: Inspiration[];
  wedding: Wedding;
  onRefresh: () => Promise<void>;
}

function formatAssocLabel(assoc?: VendorEventAssociation): string {
  if (assoc === 'engagement') return 'Lamaran';
  if (assoc === 'both') return 'Lamaran & Pernikahan';
  return 'Pernikahan';
}

export function VendorsPage({
  mode,
  onModeChange,
  vendors,
  comparisons,
  inspirations,
  wedding,
  onRefresh,
}: VendorsPageProps) {
  const { showToast } = useToast();
  const [directoryTab, setDirectoryTab] = useState<'all' | 'shortlisted' | 'booked' | 'payments'>('all');
  const [eventFilter, setEventFilter] = useState<'all' | 'engagement' | 'wedding'>('all');
  const [catFilter, setCatFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [filterOpen, setFilterOpen] = useState(false);

  const [detailVendor, setDetailVendor] = useState<Vendor | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [paymentModalVendor, setPaymentModalVendor] = useState<Vendor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Vendor | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const activeTab: VendorViewTab = mode === 'compare' ? 'compare' : directoryTab;

  const [form, setForm] = useState({
    name: '',
    category: 'Dekorasi' as VendorCategory,
    eventAssociation: 'wedding' as VendorEventAssociation,
    logoUrl: '',
    coverImage: '',
    portfolioUrls: [] as string[],
    contactPerson: '',
    whatsappNumber: '',
    email: '',
    address: '',
    instagramUrl: '',
    websiteUrl: '',
    portfolioUrl: '',
    quotationPrice: 0,
    negotiatedPrice: 0,
    bookingDate: '',
    dpAmount: 0,
    contractUrl: '',
    packageDetails: '',
    paymentTerms: '',
    status: 'Prospect' as VendorStatus,
    notes: '',
  });

  const [payForm, setPayForm] = useState({
    eventType: 'wedding' as EventScope,
    label: 'DP Booking',
    amount: 0,
    paymentDate: todayJakartaISO(),
    paymentMethod: 'Bank Transfer',
    receiptUrl: '',
    notes: '',
  });

  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (activeTab === 'shortlisted' && v.status !== 'Shortlisted') return false;
      if (activeTab === 'booked' && v.status !== 'Booked') return false;
      if (eventFilter === 'engagement' && v.eventAssociation !== 'engagement' && v.eventAssociation !== 'both') {
        return false;
      }
      if (eventFilter === 'wedding' && v.eventAssociation !== 'wedding' && v.eventAssociation !== 'both') {
        return false;
      }
      if (catFilter !== 'All' && v.category !== catFilter) return false;
      if (activeTab === 'all' && statusFilter !== 'All' && v.status !== statusFilter) return false;
      return true;
    });
  }, [vendors, activeTab, eventFilter, catFilter, statusFilter]);

  const paymentSummary = useMemo(() => {
    const scopeVendors = vendors.filter((v) => {
      if (eventFilter === 'engagement') return v.eventAssociation === 'engagement' || v.eventAssociation === 'both';
      if (eventFilter === 'wedding') return v.eventAssociation === 'wedding' || v.eventAssociation === 'both';
      return true;
    });
    const totalDeal = scopeVendors.reduce((s, v) => s + (v.negotiatedPrice || v.quotationPrice || 0), 0);
    const totalPaid = scopeVendors.reduce((s, v) => s + (v.dpAmount || 0), 0);
    const allPayments = scopeVendors
      .flatMap((v) =>
        (v.payments || []).map((p) => ({
          ...p,
          vendorName: v.name,
          vendorCategory: v.category,
          vendor: v,
        })),
      )
      .filter((p) => {
        if (eventFilter === 'all') return true;
        const pEvent = p.eventType || (p.vendor.eventAssociation === 'engagement' ? 'engagement' : 'wedding');
        return pEvent === eventFilter;
      })
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));

    return {
      totalDeal,
      totalPaid,
      totalRemaining: Math.max(0, totalDeal - totalPaid),
      scopeVendors,
      allPayments,
    };
  }, [vendors, eventFilter]);

  const shortlistedCount = vendors.filter((v) => v.status === 'Shortlisted').length;
  const bookedCount = vendors.filter((v) => v.status === 'Booked').length;

  function handleSelectTab(tab: VendorViewTab) {
    if (tab === 'compare') {
      onModeChange('compare');
    } else {
      onModeChange('directory');
      setDirectoryTab(tab);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      category: 'Dekorasi',
      eventAssociation: eventFilter === 'engagement' ? 'engagement' : 'wedding',
      logoUrl: '',
      coverImage: '',
      portfolioUrls: [],
      contactPerson: '',
      whatsappNumber: '',
      email: '',
      address: '',
      instagramUrl: '',
      websiteUrl: '',
      portfolioUrl: '',
      quotationPrice: 0,
      negotiatedPrice: 0,
      bookingDate: '',
      dpAmount: 0,
      contractUrl: '',
      packageDetails: '',
      paymentTerms: '',
      status: activeTab === 'shortlisted' ? 'Shortlisted' : activeTab === 'booked' ? 'Booked' : 'Prospect',
      notes: '',
    });
    setFormOpen(true);
  }

  function openEdit(v: Vendor) {
    setEditing(v);
    setForm({
      name: v.name,
      category: v.category,
      eventAssociation: v.eventAssociation || 'wedding',
      logoUrl: v.logoUrl || '',
      coverImage: v.coverImage || '',
      portfolioUrls: Array.isArray(v.portfolioUrls) ? v.portfolioUrls : [],
      contactPerson: v.contactPerson,
      whatsappNumber: v.whatsappNumber,
      email: v.email,
      address: v.address,
      instagramUrl: v.instagramUrl || '',
      websiteUrl: v.websiteUrl || '',
      portfolioUrl: v.portfolioUrl || '',
      quotationPrice: v.quotationPrice,
      negotiatedPrice: v.negotiatedPrice,
      bookingDate: v.bookingDate || '',
      dpAmount: v.dpAmount,
      contractUrl: v.contractUrl || '',
      packageDetails: v.packageDetails,
      paymentTerms: v.paymentTerms,
      status: v.status,
      notes: v.notes,
    });
    setDetailVendor(null);
    setFormOpen(true);
  }

  async function handleFileUpload(
    e: ChangeEvent<HTMLInputElement>,
    target: 'coverImage' | 'logoUrl' | 'contractUrl',
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setForm((prev) => ({ ...prev, [target]: res.url }));
      showToast(
        target === 'coverImage'
          ? 'Foto vendor diunggah'
          : target === 'logoUrl'
            ? 'Logo vendor diunggah'
            : 'Kontrak diunggah',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah file', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handlePortfolioUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, 6)) {
        const res = await uploadFile(file);
        uploaded.push(res.url);
      }
      setForm((prev) => ({
        ...prev,
        portfolioUrls: [...prev.portfolioUrls, ...uploaded],
        coverImage: prev.coverImage || uploaded[0] || '',
      }));
      showToast(`${uploaded.length} foto portofolio diunggah`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah portofolio', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handlePaymentReceiptUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setPayForm((prev) => ({ ...prev, receiptUrl: res.url }));
      showToast('Bukti pembayaran diunggah');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah bukti', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveVendor(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/vendors/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        showToast('Data vendor diperbarui');
      } else {
        await apiRequest('/api/vendors', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        showToast('Vendor ditambahkan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan vendor', 'error');
    } finally {
      setSaving(false);
    }
  }

  function openPaymentModal(vendor: Vendor) {
    setPayForm({
      eventType: vendor.eventAssociation === 'engagement' ? 'engagement' : 'wedding',
      label: vendor.payments.length === 0 ? 'DP Booking' : 'Termin Pembayaran',
      amount: 0,
      paymentDate: todayJakartaISO(),
      paymentMethod: 'Bank Transfer',
      receiptUrl: '',
      notes: '',
    });
    setPaymentModalVendor(vendor);
  }

  async function handleAddPayment(e: FormEvent) {
    e.preventDefault();
    if (!paymentModalVendor) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ vendor: Vendor }>(`/api/vendors/${paymentModalVendor.id}/payments`, {
        method: 'POST',
        body: JSON.stringify(payForm),
      });
      setPaymentModalVendor(null);
      if (detailVendor?.id === res.vendor.id) {
        setDetailVendor(res.vendor);
      }
      showToast('Pembayaran vendor dicatat');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat pembayaran', 'error');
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
    setDetailVendor(null);
    showToast('Vendor dihapus');
    apiRequest(`/api/vendors/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus vendor', 'error');
      });
  }

  const coupleLabel = `${wedding.brideName} & ${wedding.groomName}`;

  const connectedInspirations = useMemo(() => {
    if (!detailVendor) return [];
    return inspirations.filter(
      (i) =>
        i.relatedVendorId === detailVendor.id ||
        (Array.isArray(i.relatedVendorIds) && i.relatedVendorIds.includes(detailVendor.id)),
    );
  }, [inspirations, detailVendor]);

  return (
    <div className="space-y-5">
      {/* 5 Main Vendor Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'all', label: `Semua Vendor (${vendors.length})`, icon: Briefcase },
            { id: 'shortlisted', label: `Kandidat (${shortlistedCount})`, icon: Star },
            { id: 'compare', label: `Perbandingan (${comparisons.length})`, icon: Scale },
            { id: 'booked', label: `Booked (${bookedCount})`, icon: CheckCircle2 },
            { id: 'payments', label: 'Pembayaran', icon: CreditCard },
          ] as { id: VendorViewTab; label: string; icon: typeof Briefcase }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`min-h-[42px] px-4 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#393737] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D] hover:text-[#393737]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Event Association Filter + Actions (hidden inside Compare mode which has its own controls) */}
      {activeTab !== 'compare' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua Acara' },
                { id: 'engagement', label: 'Lamaran' },
                { id: 'wedding', label: 'Pernikahan' },
              ] as const
            ).map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => setEventFilter(ev.id)}
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap ${
                  eventFilter === ev.id
                    ? 'bg-[#EAE3D8] text-[#393737] font-semibold'
                    : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
                }`}
              >
                {ev.label}
              </button>
            ))}
          </div>

          {activeTab !== 'payments' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                className="min-h-[40px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-xs font-medium flex items-center gap-1.5"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filter</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Vendor</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT */}
      {activeTab === 'compare' ? (
        <VendorComparisonModule comparisons={comparisons} vendors={vendors} onRefresh={onRefresh} />
      ) : activeTab === 'payments' ? (
        <div className="space-y-5">
          {/* Payment Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
              <p className="text-xs text-[#89847D]">Total Nilai Kontrak Vendor</p>
              <p className="font-editorial text-2xl text-[#393737] mt-1 tabular-nums">
                {formatCompactIDR(paymentSummary.totalDeal)}
              </p>
            </div>
            <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
              <p className="text-xs text-[#89847D]">Total Sudah Dibayar</p>
              <p className="font-editorial text-2xl text-[#5C6D57] mt-1 tabular-nums">
                {formatCompactIDR(paymentSummary.totalPaid)}
              </p>
            </div>
            <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
              <p className="text-xs text-[#89847D]">Sisa Kewajiban Vendor</p>
              <p className="font-editorial text-2xl text-[#393737] mt-1 tabular-nums">
                {formatCompactIDR(paymentSummary.totalRemaining)}
              </p>
            </div>
          </div>

          {/* Vendor Balance Quick List */}
          <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 space-y-3">
            <h3 className="font-editorial text-xl text-[#393737]">Tagihan per Vendor</h3>
            {paymentSummary.scopeVendors.length === 0 ? (
              <p className="text-xs text-[#89847D]">Belum ada vendor pada cakupan acara ini.</p>
            ) : (
              <div className="divide-y divide-[#393737]/8">
                {paymentSummary.scopeVendors.map((v) => {
                  const deal = v.negotiatedPrice || v.quotationPrice;
                  const remaining = Math.max(0, deal - (v.dpAmount || 0));
                  return (
                    <div key={v.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <button type="button" onClick={() => setDetailVendor(v)} className="text-left min-w-0">
                        <p className="font-semibold text-[#393737]">{v.name}</p>
                        <p className="text-[#89847D]">
                          {v.category} · {formatAssocLabel(v.eventAssociation)} · {labelOf(VENDOR_STATUS_LABEL, v.status)}
                        </p>
                      </button>
                      <div className="flex items-center gap-3 tabular-nums">
                        <div className="text-right">
                          <p className="text-[#5C6D57] font-semibold">Dibayar {formatCompactIDR(v.dpAmount)}</p>
                          <p className="text-[#89847D]">Sisa {formatCompactIDR(remaining)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openPaymentModal(v)}
                          className="min-h-[38px] px-3.5 rounded-full bg-[#EEF1EC] text-[#5C6D57] font-medium"
                        >
                          + Bayar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chronological Payment Ledger */}
          <div className="bg-[#FFFFFF] rounded-2xl p-5 border border-[#393737]/8 space-y-3">
            <h3 className="font-editorial text-xl text-[#393737]">Riwayat Seluruh Pembayaran</h3>
            {paymentSummary.allPayments.length === 0 ? (
              <p className="text-xs text-[#89847D]">Belum ada transaksi pembayaran vendor tercatat.</p>
            ) : (
              <div className="divide-y divide-[#393737]/8">
                {paymentSummary.allPayments.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#393737]">
                        {p.vendorName} — {p.label}
                      </p>
                      <p className="text-[#89847D] mt-0.5">
                        {p.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} · {formatDateID(p.paymentDate)} ·{' '}
                        {p.paymentMethod}
                      </p>
                    </div>
                    <span className="font-semibold text-[#393737] tabular-nums">{formatIDR(p.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVendors.length === 0 ? (
            <div className="col-span-full bg-[#FFFFFF] rounded-2xl p-10 text-center border border-[#393737]/8">
              <p className="font-editorial text-xl text-[#393737]">Belum ada vendor tersimpan</p>
              <p className="text-xs text-[#89847D] mt-1 mb-4">
                Tambahkan vendor lamaran atau pernikahan untuk melacak penawaran, portofolio, perbandingan, dan pembayaran.
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="min-h-[44px] px-5 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Vendor</span>
              </button>
            </div>
          ) : (
            filteredVendors.map((vendor) => {
              const dealPrice = vendor.negotiatedPrice || vendor.quotationPrice;
              const paid = vendor.dpAmount || 0;
              const remaining = Math.max(0, dealPrice - paid);
              const waUrl = formatWhatsAppUrl(vendor.whatsappNumber, coupleLabel);

              return (
                <article
                  key={vendor.id}
                  className="bg-[#FFFFFF] rounded-2xl overflow-hidden border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setDetailVendor(vendor)}
                    className="text-left block relative"
                  >
                    <div className="aspect-[16/9] bg-[#EAE3D8]">
                      <SafeImage
                        src={vendor.coverImage}
                        alt={vendor.name}
                        className="w-full h-full object-cover"
                        fallbackLabel={vendor.category}
                      />
                    </div>
                    {vendor.logoUrl && (
                      <div className="w-11 h-11 rounded-full overflow-hidden border-2 border-white bg-white shadow-sm absolute -bottom-5 left-4">
                        <SafeImage src={vendor.logoUrl} alt={`Logo ${vendor.name}`} className="w-full h-full object-cover" />
                      </div>
                    )}
                  </button>

                  <div className={`p-4 flex-1 flex flex-col justify-between space-y-3 ${vendor.logoUrl ? 'pt-6' : ''}`}>
                    <button type="button" onClick={() => setDetailVendor(vendor)} className="text-left block">
                      <p className="text-xs text-[#89847D]">
                        <span>{formatAssocLabel(vendor.eventAssociation)}</span>
                        <span className="mx-1">·</span>
                        <span>{vendor.category}</span>
                        <span className="mx-1">·</span>
                        <span className="font-medium text-[#5C6D57]">{labelOf(VENDOR_STATUS_LABEL, vendor.status)}</span>
                      </p>
                      <h3 className="font-editorial text-xl text-[#393737] mt-0.5 line-clamp-1">{vendor.name}</h3>
                      {vendor.contactPerson && (
                        <p className="text-xs text-[#89847D] mt-0.5">PIC: {vendor.contactPerson}</p>
                      )}
                    </button>

                    <div className="pt-2 border-t border-[#393737]/8 text-xs space-y-1 tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-[#89847D]">{vendor.status === 'Booked' ? 'Harga Deal' : 'Penawaran'}</span>
                        <span className="font-semibold text-[#393737]">{formatCompactIDR(dealPrice)}</span>
                      </div>
                      {vendor.status === 'Booked' && (
                        <div className="flex justify-between">
                          <span className="text-[#89847D]">Sisa Tagihan</span>
                          <span className={remaining > 0 ? 'text-[#393737]' : 'text-[#5C6D57]'}>
                            {formatCompactIDR(remaining)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 min-h-[40px] rounded-full bg-[#EEF1EC] text-[#5C6D57] text-xs font-medium flex items-center justify-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailVendor(vendor)}
                        className="flex-1 min-h-[40px] rounded-full bg-[#F8F6F1] text-[#393737] text-xs font-medium"
                      >
                        Detail
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Fullscreen Vendor Detail */}
      {detailVendor && (
        <div className="fixed inset-0 z-50 bg-[#F8F6F1] overflow-y-auto">
          <div className="sticky top-0 z-10 h-14 px-4 md:px-8 bg-[#F8F6F1]/90 backdrop-blur-md border-b border-[#393737]/10 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDetailVendor(null)}
              className="min-h-[44px] px-2 flex items-center gap-1.5 text-sm font-medium"
            >
              <X className="w-5 h-5" />
              <span>Tutup</span>
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => openEdit(detailVendor)}
                aria-label="Edit vendor"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(detailVendor)}
                aria-label="Hapus vendor"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#8F4A42]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-6 pb-16">
            <div className="bg-[#FFFFFF] rounded-3xl overflow-hidden border border-[#393737]/8">
              <div className="aspect-[16/9] max-h-72 w-full bg-[#EAE3D8]">
                <SafeImage
                  src={detailVendor.coverImage}
                  alt={detailVendor.name}
                  className="w-full h-full object-cover"
                  fallbackLabel={detailVendor.category}
                />
              </div>
              <div className="p-6 space-y-4">
                <div className="flex items-start gap-3">
                  {detailVendor.logoUrl && (
                    <div className="w-12 h-12 rounded-2xl overflow-hidden bg-[#EAE3D8] shrink-0 border border-[#393737]/10">
                      <SafeImage src={detailVendor.logoUrl} alt={detailVendor.name} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div>
                    <p className="text-xs text-[#89847D]">
                      <span className="font-medium text-[#5C6D57]">{formatAssocLabel(detailVendor.eventAssociation)}</span>
                      <span className="mx-1.5">·</span>
                      <span>{detailVendor.category}</span>
                      <span className="mx-1.5">·</span>
                      <span className="font-semibold text-[#393737]">{labelOf(VENDOR_STATUS_LABEL, detailVendor.status)}</span>
                    </p>
                    <h2 className="font-editorial text-3xl text-[#393737] mt-1">{detailVendor.name}</h2>
                    {detailVendor.address && <p className="text-xs text-[#89847D] mt-1">{detailVendor.address}</p>}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {formatWhatsAppUrl(detailVendor.whatsappNumber, coupleLabel) && (
                    <a
                      href={formatWhatsAppUrl(detailVendor.whatsappNumber, coupleLabel)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Chat WhatsApp</span>
                    </a>
                  )}
                  {detailVendor.instagramUrl && isSafeHttpUrl(detailVendor.instagramUrl) && (
                    <a
                      href={detailVendor.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-full border border-[#393737]/15 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <span>Instagram</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {detailVendor.contractUrl && isSafeHttpUrl(detailVendor.contractUrl) && (
                    <a
                      href={detailVendor.contractUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-full border border-[#393737]/15 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Kontrak</span>
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#393737]/8 text-xs tabular-nums">
                  <div>
                    <p className="text-[#89847D]">Penawaran Awal</p>
                    <p className="font-semibold text-[#393737] mt-0.5">{formatIDR(detailVendor.quotationPrice)}</p>
                  </div>
                  <div>
                    <p className="text-[#89847D]">Harga Negosiasi</p>
                    <p className="font-semibold text-[#393737] mt-0.5">
                      {formatIDR(detailVendor.negotiatedPrice || detailVendor.quotationPrice)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#89847D]">Sudah Dibayar</p>
                    <p className="font-semibold text-[#5C6D57] mt-0.5">{formatIDR(detailVendor.dpAmount)}</p>
                  </div>
                  <div>
                    <p className="text-[#89847D]">Sisa Pembayaran</p>
                    <p className="font-semibold text-[#393737] mt-0.5">
                      {formatIDR(
                        Math.max(0, (detailVendor.negotiatedPrice || detailVendor.quotationPrice) - detailVendor.dpAmount),
                      )}
                    </p>
                  </div>
                </div>

                {detailVendor.packageDetails && (
                  <div className="p-4 rounded-2xl bg-[#F8F6F1] text-xs leading-relaxed space-y-1">
                    <p className="font-semibold text-[#393737]">Detail Paket &amp; Termin</p>
                    <p>{detailVendor.packageDetails}</p>
                    {detailVendor.paymentTerms && <p className="text-[#89847D]">Termin: {detailVendor.paymentTerms}</p>}
                  </div>
                )}
              </div>
            </div>

            {/* Portfolio Photos */}
            {detailVendor.portfolioUrls && detailVendor.portfolioUrls.length > 0 && (
              <div className="bg-[#FFFFFF] rounded-3xl p-6 border border-[#393737]/8 space-y-3">
                <h3 className="font-editorial text-xl text-[#393737]">
                  Galeri Portofolio ({detailVendor.portfolioUrls.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {detailVendor.portfolioUrls.map((url, idx) => (
                    <div key={idx} className="aspect-[4/3] rounded-2xl overflow-hidden bg-[#EAE3D8]">
                      <SafeImage src={url} alt={`Portofolio ${idx + 1}`} className="w-full h-full object-cover" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Vendor Payment History */}
            <div className="bg-[#FFFFFF] rounded-3xl p-6 border border-[#393737]/8 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-xl text-[#393737]">Riwayat Pembayaran Vendor</h3>
                <button
                  type="button"
                  onClick={() => openPaymentModal(detailVendor)}
                  className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Tambah Pembayaran</span>
                </button>
              </div>
              {detailVendor.payments.length === 0 ? (
                <p className="text-xs text-[#89847D]">Belum ada catatan pembayaran untuk vendor ini.</p>
              ) : (
                <div className="divide-y divide-[#393737]/8">
                  {detailVendor.payments.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between text-xs gap-3">
                      <div>
                        <p className="font-medium text-[#393737]">{p.label}</p>
                        <p className="text-[#89847D] mt-0.5">
                          {p.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} · {formatDateID(p.paymentDate)} ·{' '}
                          {p.paymentMethod}
                        </p>
                        {p.receiptUrl && isSafeHttpUrl(p.receiptUrl) && (
                          <a
                            href={p.receiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#5C6D57] mt-1 font-medium"
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>Lihat Bukti Bayar</span>
                          </a>
                        )}
                      </div>
                      <span className="font-semibold text-[#393737] tabular-nums">{formatIDR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Connected Inspirations */}
            <div className="bg-[#FFFFFF] rounded-3xl p-6 border border-[#393737]/8 space-y-3">
              <h3 className="font-editorial text-xl text-[#393737]">Inspirasi Terhubung ({connectedInspirations.length})</h3>
              {connectedInspirations.length === 0 ? (
                <p className="text-xs text-[#89847D]">Belum ada inspirasi yang dihubungkan ke vendor ini.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {connectedInspirations.map((insp) => (
                    <div key={insp.id} className="rounded-2xl overflow-hidden border border-[#393737]/8">
                      <SafeImage src={insp.coverImage} alt={insp.title} className="w-full h-28 object-cover" />
                      <p className="p-2 text-xs font-medium text-[#393737] line-clamp-1">{insp.title}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Filter Sheet */}
      <BottomSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter Vendor"
        footer={
          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => {
                setCatFilter('All');
                setStatusFilter('All');
                setEventFilter('all');
              }}
              className="min-h-[44px] px-4 text-xs text-[#89847D]"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen(false)}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Terapkan
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Kategori</label>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="All">Semua Kategori</option>
              {VENDOR_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          {activeTab === 'all' && (
            <div>
              <label className="block text-xs font-medium mb-1.5">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                <option value="All">Semua Status</option>
                {VENDOR_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {VENDOR_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Add / Edit Vendor Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Vendor' : 'Tambah Vendor Baru'}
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
              form="vendor-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="vendor-form" onSubmit={handleSaveVendor} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Nama Vendor</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Digunakan Untuk Acara</label>
            <select
              value={form.eventAssociation}
              onChange={(e) => setForm({ ...form, eventAssociation: e.target.value as VendorEventAssociation })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="engagement">Lamaran</option>
              <option value="wedding">Pernikahan</option>
              <option value="both">Lamaran &amp; Pernikahan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Kategori</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as VendorCategory })}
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
            <label className="block text-xs font-medium mb-1.5">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as VendorStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {VENDOR_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {VENDOR_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5">Foto Sampul</label>
              <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{uploading ? 'Mengunggah...' : form.coverImage ? 'Ganti Sampul' : 'Unggah Sampul'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'coverImage')} />
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Logo Vendor (Opsional)</label>
              <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{form.logoUrl ? 'Ganti Logo' : 'Unggah Logo'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'logoUrl')} />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Foto Portofolio (Bisa Banyak)</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : 'Unggah Foto Portofolio'}</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={handlePortfolioUpload} />
            </label>
            {form.portfolioUrls.length > 0 && (
              <div className="mt-2 grid grid-cols-4 gap-2">
                {form.portfolioUrls.map((url, idx) => (
                  <div key={idx} className="relative aspect-square rounded-xl overflow-hidden bg-[#EAE3D8]">
                    <SafeImage src={url} alt={`Portofolio ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          portfolioUrls: prev.portfolioUrls.filter((_, i) => i !== idx),
                        }))
                      }
                      aria-label="Hapus foto portofolio"
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[#393737]/80 text-white flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Nama Kontak (PIC)</label>
            <input
              type="text"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Nomor WhatsApp</label>
            <input
              type="tel"
              value={form.whatsappNumber}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
              placeholder="0812..."
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Harga Penawaran ({formatIDR(form.quotationPrice)})</label>
            <input
              type="number"
              min={0}
              step={500000}
              value={form.quotationPrice}
              onChange={(e) => setForm({ ...form, quotationPrice: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Harga Negosiasi ({formatIDR(form.negotiatedPrice)})</label>
            <input
              type="number"
              min={0}
              step={500000}
              value={form.negotiatedPrice}
              onChange={(e) => setForm({ ...form, negotiatedPrice: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Rincian Paket &amp; Fasilitas</label>
            <textarea
              rows={3}
              value={form.packageDetails}
              onChange={(e) => setForm({ ...form, packageDetails: e.target.value })}
              className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Syarat Pembayaran</label>
            <input
              type="text"
              value={form.paymentTerms}
              onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
              placeholder="Contoh: DP 30%, pelunasan H-14"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Lampiran Kontrak / Quotation (PDF / Gambar)</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
              <Paperclip className="w-4 h-4" />
              <span>{form.contractUrl ? 'Kontrak Terlampir (Ganti)' : 'Unggah Kontrak / Penawaran'}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => handleFileUpload(e, 'contractUrl')} />
            </label>
          </div>
        </form>
      </BottomSheet>

      {/* Add Payment Sheet */}
      <BottomSheet
        open={Boolean(paymentModalVendor)}
        onClose={() => setPaymentModalVendor(null)}
        title={`Catat Pembayaran — ${paymentModalVendor?.name || ''}`}
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setPaymentModalVendor(null)}
              className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              form="vendor-pay-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="vendor-pay-form" onSubmit={handleAddPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Untuk Acara</label>
            <select
              value={payForm.eventType}
              onChange={(e) => setPayForm({ ...payForm, eventType: e.target.value as EventScope })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="engagement">Lamaran</option>
              <option value="wedding">Pernikahan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Keterangan Termin</label>
            <input
              type="text"
              required
              value={payForm.label}
              onChange={(e) => setPayForm({ ...payForm, label: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Nominal ({formatIDR(payForm.amount)})</label>
            <input
              type="number"
              required
              min={1}
              step={100000}
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Tanggal Bayar</label>
            <input
              type="date"
              value={payForm.paymentDate}
              onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Metode Pembayaran</label>
            <select
              value={payForm.paymentMethod}
              onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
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
            <label className="block text-xs font-medium mb-1.5">Bukti Pembayaran (Foto / PDF)</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
              <Paperclip className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : payForm.receiptUrl ? 'Bukti Terlampir (Ganti)' : 'Unggah Bukti Bayar'}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={handlePaymentReceiptUpload} />
            </label>
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Hapus Vendor"
        description={`Yakin ingin menghapus vendor "${deleteTarget?.name}"?`}
      />
    </div>
  );
}
