import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Paperclip,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, uploadFile } from '../../lib/api.ts';
import { formatDateID, formatIDR, isSafeHttpUrl, todayJakartaISO } from '../../lib/formatters.ts';
import type {
  DocumentStatus,
  EventStatus,
  MaharSeserahanItem,
  PurchaseStatus,
  RundownEvent,
  Vendor,
  WeddingDocument,
} from '../../types/wedding.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { useToast } from '../ui/Toast.tsx';

// ── 1. MAHAR & SESERAHAN ────────────────────────────────────────
const MAHAR_CATEGORIES: { id: MaharSeserahanItem['category']; label: string }[] = [
  { id: 'Mahar', label: 'Mahar' },
  { id: 'Seserahan Bride', label: 'Seserahan Mempelai Wanita' },
  { id: 'Seserahan Groom', label: 'Seserahan Mempelai Pria' },
  { id: 'Box & Wrapping', label: 'Kotak & Jasa Rangkai' },
];

const PURCHASE_STATUS_LABEL: Record<PurchaseStatus, string> = {
  'Not Bought': 'Belum dibeli',
  Ordered: 'Dipesan',
  Purchased: 'Sudah dibeli',
  Wrapped: 'Sudah dirangkai',
};

/** An item counts as ticked off once it has been bought (or bought and wrapped). */
function isItemReady(item: MaharSeserahanItem): boolean {
  return item.purchaseStatus === 'Purchased' || item.purchaseStatus === 'Wrapped';
}

export function MaharSeserahanModule({
  items,
  onRefresh,
}: {
  items: MaharSeserahanItem[];
  onRefresh: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaharSeserahanItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaharSeserahanItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'Seserahan Bride' as MaharSeserahanItem['category'],
    description: '',
    quantity: 1,
    estimatedPrice: 0,
    actualPrice: 0,
    productUrl: '',
    referenceImage: '',
    purchaseStatus: 'Not Bought' as PurchaseStatus,
    assignedPerson: 'Pasangan',
    notes: '',
  });

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'ready'>('all');
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  const totalEstimated = items.reduce((s, i) => s + i.estimatedPrice, 0);
  const totalActual = items.reduce((s, i) => s + i.actualPrice, 0);
  const readyCount = items.filter(isItemReady).length;
  const readyPercent = items.length > 0 ? Math.round((readyCount / items.length) * 100) : 0;
  const visibleItems = items.filter((i) =>
    statusFilter === 'all' ? true : statusFilter === 'ready' ? isItemReady(i) : !isItemReady(i),
  );

  function handleToggleReady(item: MaharSeserahanItem) {
    // Updates instantly through the optimistic layer; rolled back on failure.
    const purchaseStatus: PurchaseStatus = isItemReady(item) ? 'Not Bought' : 'Purchased';
    apiRequest(`/api/items/${item.id}`, { method: 'PUT', body: JSON.stringify({ purchaseStatus }) }).catch(
      (err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal memperbarui status', 'error');
      },
    );
  }

  async function handleApplyTemplate() {
    setApplyingTemplate(true);
    try {
      const res = await apiRequest<{ addedCount: number }>('/api/items/apply-template', { method: 'POST' });
      showToast(
        res.addedCount > 0
          ? `${res.addedCount} item rekomendasi ditambahkan`
          : 'Semua item rekomendasi sudah ada di daftar',
      );
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambahkan rekomendasi', 'error');
    } finally {
      setApplyingTemplate(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      category: 'Seserahan Bride',
      description: '',
      quantity: 1,
      estimatedPrice: 0,
      actualPrice: 0,
      productUrl: '',
      referenceImage: '',
      purchaseStatus: 'Not Bought',
      assignedPerson: 'Pasangan',
      notes: '',
    });
    setFormOpen(true);
  }

  function openEdit(item: MaharSeserahanItem) {
    setEditing(item);
    setForm({
      name: item.name,
      category: item.category,
      description: item.description,
      quantity: item.quantity,
      estimatedPrice: item.estimatedPrice,
      actualPrice: item.actualPrice,
      productUrl: item.productUrl || '',
      referenceImage: item.referenceImage || '',
      purchaseStatus: item.purchaseStatus,
      assignedPerson: item.assignedPerson,
      notes: item.notes,
    });
    setFormOpen(true);
  }

  async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setForm((prev) => ({ ...prev, referenceImage: res.url }));
      showToast('Foto referensi diunggah');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (form.productUrl && !isSafeHttpUrl(form.productUrl)) {
      showToast('URL produk harus diawali http:// atau https://', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/items/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        showToast('Item diperbarui');
      } else {
        await apiRequest('/api/items', { method: 'POST', body: JSON.stringify(form) });
        showToast('Item ditambahkan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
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
    showToast('Item dihapus');
    apiRequest(`/api/items/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
      });
  }

  return (
    <div className="space-y-4">
      <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="tabular-nums">
            <p className="text-xs text-[#89847D]">Checklist Mahar &amp; Seserahan</p>
            <p className="text-lg font-semibold text-[#393737]">
              {readyCount}/{items.length} siap
              <span className="text-xs font-medium text-[#89847D] ml-2">{readyPercent}%</span>
            </p>
            <p className="text-[11px] text-[#89847D]">
              Aktual {formatIDR(totalActual)} · Estimasi {formatIDR(totalEstimated)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApplyTemplate}
              disabled={applyingTemplate}
              className="min-h-[40px] px-3.5 rounded-full border border-[#393737]/15 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#5C6D57]" />
              <span>{applyingTemplate ? 'Menambahkan...' : 'Rekomendasi'}</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Item</span>
            </button>
          </div>
        </div>
        <div className="mt-3.5 h-2 rounded-full bg-[#EAE3D8] overflow-hidden">
          <div className="h-full bg-[#5C6D57] rounded-full transition-all" style={{ width: `${readyPercent}%` }} />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-dashed border-[#393737]/20 text-center space-y-3">
          <p className="text-sm font-medium text-[#393737]">Belum ada daftar mahar &amp; seserahan</p>
          <p className="text-xs text-[#89847D]">
            Mulai dari daftar rekomendasi (mahar, seserahan untuk kedua mempelai, serta kotak &amp; jasa rangkai), lalu
            sesuaikan dengan kesepakatan keluarga.
          </p>
          <button
            type="button"
            onClick={handleApplyTemplate}
            disabled={applyingTemplate}
            className="min-h-[44px] px-5 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>{applyingTemplate ? 'Menambahkan...' : 'Gunakan Daftar Rekomendasi'}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] rounded-full border border-[#393737]/10 w-fit">
            {(
              [
                ['all', 'Semua'],
                ['pending', 'Belum'],
                ['ready', 'Siap'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium transition-colors ${
                  statusFilter === id ? 'bg-[#393737] text-white' : 'text-[#89847D]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {MAHAR_CATEGORIES.map((cat) => {
            const all = items.filter((i) => i.category === cat.id);
            const shown = visibleItems.filter((i) => i.category === cat.id);
            if (shown.length === 0) return null;
            const ready = all.filter(isItemReady).length;
            return (
              <section key={cat.id} className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 overflow-hidden">
                <div className="px-4 py-3 flex items-center justify-between border-b border-[#393737]/8">
                  <h3 className="text-sm font-semibold text-[#393737]">{cat.label}</h3>
                  <span className="text-xs text-[#89847D] tabular-nums">
                    {ready}/{all.length} siap
                  </span>
                </div>
                <div className="divide-y divide-[#393737]/8">
                  {shown.map((item) => {
                    const done = isItemReady(item);
                    return (
                      <div key={item.id} className="p-4 flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => handleToggleReady(item)}
                          aria-label={done ? `Batalkan siap ${item.name}` : `Tandai siap ${item.name}`}
                          className="min-w-[44px] min-h-[44px] -ml-2 -my-1 flex items-center justify-center shrink-0 text-[#5C6D57]"
                        >
                          {done ? (
                            <CheckCircle2 className="w-5 h-5 fill-[#EEF1EC]" />
                          ) : (
                            <Circle className="w-5 h-5 text-[#89847D]" />
                          )}
                        </button>
                        {item.referenceImage && (
                          <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#EAE3D8] shrink-0">
                            <SafeImage src={item.referenceImage} alt={item.name} className="w-full h-full object-cover" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium ${done ? 'line-through text-[#89847D]' : 'text-[#393737]'}`}>
                            {item.name}
                          </p>
                          <p className="text-xs text-[#89847D] mt-0.5">
                            {PURCHASE_STATUS_LABEL[item.purchaseStatus] ?? item.purchaseStatus} · PIC: {item.assignedPerson}
                          </p>
                          <p className="text-xs text-[#393737] mt-1 tabular-nums">
                            {item.actualPrice > 0
                              ? `Aktual ${formatIDR(item.actualPrice)} · Est. ${formatIDR(item.estimatedPrice)}`
                              : `Est. ${formatIDR(item.estimatedPrice)}`}
                          </p>
                          {item.notes && <p className="text-xs text-[#89847D] mt-1">{item.notes}</p>}
                          {item.productUrl && isSafeHttpUrl(item.productUrl) && (
                            <a
                              href={item.productUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-[#5C6D57] inline-flex items-center gap-1 mt-1"
                            >
                              <span>Lihat Produk</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <div className="flex items-center shrink-0 -mr-2">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            aria-label="Edit item"
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            aria-label="Hapus item"
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {visibleItems.length === 0 && (
            <p className="text-sm text-[#89847D] text-center py-6">
              {statusFilter === 'ready' ? 'Belum ada item yang siap.' : 'Semua item sudah siap.'}
            </p>
          )}
        </>
      )}

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Mahar / Seserahan' : 'Tambah Mahar / Seserahan'}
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
              form="mahar-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="mahar-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Nama Item</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Kategori</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as MaharSeserahanItem['category'] })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Mahar">Mahar</option>
              <option value="Seserahan Bride">Seserahan Mempelai Wanita</option>
              <option value="Seserahan Groom">Seserahan Mempelai Pria</option>
              <option value="Box & Wrapping">Kotak &amp; Jasa Rangkai</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Status Pembelian</label>
            <select
              value={form.purchaseStatus}
              onChange={(e) => setForm({ ...form, purchaseStatus: e.target.value as PurchaseStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Not Bought">Belum Dibeli</option>
              <option value="Ordered">Dipesan</option>
              <option value="Purchased">Sudah Dibeli</option>
              <option value="Wrapped">Sudah Dirangkai</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Estimasi Harga ({formatIDR(form.estimatedPrice)})</label>
            <input
              type="number"
              min={0}
              step={50000}
              value={form.estimatedPrice}
              onChange={(e) => setForm({ ...form, estimatedPrice: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Harga Aktual ({formatIDR(form.actualPrice)})</label>
            <input
              type="number"
              min={0}
              step={50000}
              value={form.actualPrice}
              onChange={(e) => setForm({ ...form, actualPrice: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">URL Produk</label>
            <input
              type="url"
              value={form.productUrl}
              onChange={(e) => setForm({ ...form, productUrl: e.target.value })}
              placeholder="https://..."
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Foto Referensi</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : 'Unggah Foto'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Hapus Item"
        description={`Yakin ingin menghapus "${deleteTarget?.name}"?`}
      />
    </div>
  );
}

// ── 2. WEDDING DOCUMENTS ────────────────────────────────────────
const DOCUMENT_TYPES: { id: WeddingDocument['documentType']; label: string }[] = [
  { id: 'Identity', label: 'Identitas' },
  { id: 'KUA / Civil', label: 'KUA / Catatan Sipil' },
  { id: 'Health & Lab', label: 'Kesehatan' },
  { id: 'Venue Contract', label: 'Kontrak Venue' },
  { id: 'Vendor Agreement', label: 'Perjanjian Vendor' },
  { id: 'Other', label: 'Lainnya' },
];

const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  Pending: 'Belum disiapkan',
  'In Progress': 'Sedang diurus',
  Submitted: 'Sudah diserahkan',
  Verified: 'Lengkap',
};

/** A document is ticked off once it has been handed in or verified. */
function isDocumentDone(doc: WeddingDocument): boolean {
  return doc.status === 'Submitted' || doc.status === 'Verified';
}

export function DocumentsModule({
  documents,
  onRefresh,
}: {
  documents: WeddingDocument[];
  onRefresh: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WeddingDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WeddingDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    name: '',
    documentType: 'KUA / Civil' as WeddingDocument['documentType'],
    owner: 'Saya & Pasangan',
    submissionDeadline: '',
    status: 'Pending' as DocumentStatus,
    fileUrl: '',
    fileName: '',
    notes: '',
  });

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const doneCount = documents.filter(isDocumentDone).length;
  const donePercent = documents.length > 0 ? Math.round((doneCount / documents.length) * 100) : 0;
  const visibleDocs = documents.filter((d) =>
    statusFilter === 'all' ? true : statusFilter === 'done' ? isDocumentDone(d) : !isDocumentDone(d),
  );

  function handleToggleDone(doc: WeddingDocument) {
    // Updates instantly through the optimistic layer; rolled back on failure.
    const status: DocumentStatus = isDocumentDone(doc) ? 'Pending' : 'Verified';
    apiRequest(`/api/documents/${doc.id}`, { method: 'PUT', body: JSON.stringify({ status }) }).catch(
      (err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal memperbarui status', 'error');
      },
    );
  }

  async function handleApplyTemplate() {
    setApplyingTemplate(true);
    try {
      const res = await apiRequest<{ addedCount: number }>('/api/documents/apply-template', { method: 'POST' });
      showToast(
        res.addedCount > 0
          ? `${res.addedCount} dokumen rekomendasi ditambahkan`
          : 'Semua dokumen rekomendasi sudah ada di daftar',
      );
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambahkan rekomendasi', 'error');
    } finally {
      setApplyingTemplate(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      documentType: 'KUA / Civil',
      owner: 'Saya & Pasangan',
      submissionDeadline: '',
      status: 'Pending',
      fileUrl: '',
      fileName: '',
      notes: '',
    });
    setFormOpen(true);
  }

  function openEdit(d: WeddingDocument) {
    setEditing(d);
    setForm({
      name: d.name,
      documentType: d.documentType,
      owner: d.owner,
      submissionDeadline: d.submissionDeadline || '',
      status: d.status,
      fileUrl: d.fileUrl || '',
      fileName: d.fileName || '',
      notes: d.notes,
    });
    setFormOpen(true);
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFile(file);
      setForm((prev) => ({ ...prev, fileUrl: res.url, fileName: res.fileName }));
      showToast('Dokumen terunggah aman');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah dokumen', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/documents/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        showToast('Dokumen diperbarui');
      } else {
        await apiRequest('/api/documents', { method: 'POST', body: JSON.stringify(form) });
        showToast('Dokumen disimpan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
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
    showToast('Dokumen dihapus');
    apiRequest(`/api/documents/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
      });
  }

  return (
    <div className="space-y-4">
      <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="tabular-nums">
            <p className="text-xs text-[#89847D]">Checklist Dokumen Nikah</p>
            <p className="text-lg font-semibold text-[#393737]">
              {doneCount}/{documents.length} lengkap
              <span className="text-xs font-medium text-[#89847D] ml-2">{donePercent}%</span>
            </p>
            <p className="text-[11px] text-[#89847D]">Syarat dapat sedikit berbeda di tiap KUA, konfirmasi ke KUA setempat.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApplyTemplate}
              disabled={applyingTemplate}
              className="min-h-[40px] px-3.5 rounded-full border border-[#393737]/15 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#5C6D57]" />
              <span>{applyingTemplate ? 'Menambahkan...' : 'Rekomendasi'}</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[40px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Dokumen</span>
            </button>
          </div>
        </div>
        <div className="mt-3.5 h-2 rounded-full bg-[#EAE3D8] overflow-hidden">
          <div className="h-full bg-[#5C6D57] rounded-full transition-all" style={{ width: `${donePercent}%` }} />
        </div>
      </div>

      {documents.length === 0 ? (
        <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-dashed border-[#393737]/20 text-center space-y-3">
          <p className="text-sm font-medium text-[#393737]">Belum ada daftar dokumen</p>
          <p className="text-xs text-[#89847D]">
            Mulai dari daftar rekomendasi (identitas, berkas KUA, kesehatan, kontrak venue &amp; vendor), lalu sesuaikan
            dengan ketentuan KUA setempat.
          </p>
          <button
            type="button"
            onClick={handleApplyTemplate}
            disabled={applyingTemplate}
            className="min-h-[44px] px-5 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>{applyingTemplate ? 'Menambahkan...' : 'Gunakan Daftar Rekomendasi'}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] rounded-full border border-[#393737]/10 w-fit">
            {(
              [
                ['all', 'Semua'],
                ['pending', 'Belum'],
                ['done', 'Lengkap'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium transition-colors ${
                  statusFilter === id ? 'bg-[#393737] text-white' : 'text-[#89847D]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {DOCUMENT_TYPES.map((type) => {
            const all = documents.filter((d) => d.documentType === type.id);
            const shown = visibleDocs.filter((d) => d.documentType === type.id);
            if (shown.length === 0) return null;
            const done = all.filter(isDocumentDone).length;
            return (
              <section key={type.id} className="bg-[#FFFFFF] rounded-2xl border border-[#393737]/8 overflow-hidden">
                <div className="px-4 py-3 flex items-center justify-between border-b border-[#393737]/8">
                  <h3 className="text-sm font-semibold text-[#393737]">{type.label}</h3>
                  <span className="text-xs text-[#89847D] tabular-nums">
                    {done}/{all.length} lengkap
                  </span>
                </div>
                <div className="divide-y divide-[#393737]/8">
                  {shown.map((doc) => {
                    const isDone = isDocumentDone(doc);
                    return (
                      <div key={doc.id} className="p-4 flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => handleToggleDone(doc)}
                          aria-label={isDone ? `Batalkan lengkap ${doc.name}` : `Tandai lengkap ${doc.name}`}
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
                            {doc.name}
                          </p>
                          <p className="text-xs text-[#89847D] mt-0.5">
                            {doc.owner} ·{' '}
                            <span className="text-[#5C6D57] font-medium">
                              {DOCUMENT_STATUS_LABEL[doc.status] ?? doc.status}
                            </span>
                            {doc.submissionDeadline && ` · Batas ${formatDateID(doc.submissionDeadline)}`}
                          </p>
                          {doc.notes && <p className="text-xs text-[#89847D] mt-1">{doc.notes}</p>}
                          {doc.fileUrl && isSafeHttpUrl(doc.fileUrl) && (
                            <a
                              href={doc.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-[#5C6D57] inline-flex items-center gap-1 mt-1.5"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>{doc.fileName || 'Lihat Berkas'}</span>
                            </a>
                          )}
                        </div>
                        <div className="flex items-center shrink-0 -mr-2">
                          <button
                            type="button"
                            onClick={() => openEdit(doc)}
                            aria-label="Edit dokumen"
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(doc)}
                            aria-label="Hapus dokumen"
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {visibleDocs.length === 0 && (
            <p className="text-sm text-[#89847D] text-center py-6">
              {statusFilter === 'done' ? 'Belum ada dokumen yang lengkap.' : 'Semua dokumen sudah lengkap.'}
            </p>
          )}
        </>
      )}

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Dokumen' : 'Tambah Dokumen Nikah'}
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
              form="doc-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="doc-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Nama Dokumen</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Jenis Dokumen</label>
            <select
              value={form.documentType}
              onChange={(e) => setForm({ ...form, documentType: e.target.value as WeddingDocument['documentType'] })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="KUA / Civil">KUA / Catatan Sipil</option>
              <option value="Venue Contract">Kontrak Venue</option>
              <option value="Vendor Agreement">Perjanjian Vendor</option>
              <option value="Health & Lab">Tes Kesehatan</option>
              <option value="Identity">Identitas</option>
              <option value="Other">Lainnya</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as DocumentStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="Pending">Belum disiapkan</option>
              <option value="In Progress">Sedang diurus</option>
              <option value="Submitted">Sudah diserahkan</option>
              <option value="Verified">Lengkap</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Batas Pengumpulan</label>
            <input
              type="date"
              value={form.submissionDeadline}
              onChange={(e) => setForm({ ...form, submissionDeadline: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Unggah Berkas (PDF / Foto)</label>
            <label className="min-h-[44px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : form.fileName || 'Pilih Berkas'}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={handleFileUpload} />
            </label>
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Hapus Dokumen"
        description={`Yakin ingin menghapus dokumen "${deleteTarget?.name}"?`}
      />
    </div>
  );
}

// ── 3. EVENT RUNDOWN (ENGAGEMENT & WEDDING) ─────────────────────
export function RundownModule({
  events,
  vendors,
  defaultDate,
  engagementDate,
  lockedEventType,
  onRefresh,
}: {
  events: RundownEvent[];
  vendors: Vendor[];
  defaultDate: string;
  engagementDate?: string;
  lockedEventType?: 'engagement' | 'wedding';
  onRefresh: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [eventFilter, setEventFilter] = useState<'all' | 'engagement' | 'wedding'>(lockedEventType || 'all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RundownEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RundownEvent | null>(null);
  const [saving, setSaving] = useState(false);

  const activeScope = lockedEventType || eventFilter;
  const scopedEvents =
    activeScope === 'all' ? events : events.filter((ev) => (ev.eventType || 'wedding') === activeScope);

  const [form, setForm] = useState({
    eventType: (lockedEventType || 'wedding') as 'engagement' | 'wedding',
    name: '',
    date: defaultDate || todayJakartaISO(),
    startTime: '08:00',
    endTime: '09:30',
    location: '',
    pic: '',
    relatedVendorId: '',
    description: '',
    status: 'Scheduled' as EventStatus,
  });

  function openCreate() {
    const scope = lockedEventType || (eventFilter === 'engagement' ? 'engagement' : 'wedding');
    setEditing(null);
    setForm({
      eventType: scope,
      name: '',
      date: (scope === 'engagement' ? engagementDate : defaultDate) || todayJakartaISO(),
      startTime: '08:00',
      endTime: '09:30',
      location: '',
      pic: '',
      relatedVendorId: '',
      description: '',
      status: 'Scheduled',
    });
    setFormOpen(true);
  }

  function openEdit(ev: RundownEvent) {
    setEditing(ev);
    setForm({
      eventType: ev.eventType || 'wedding',
      name: ev.name,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location,
      pic: ev.pic,
      relatedVendorId: ev.relatedVendorId || '',
      description: ev.description,
      status: ev.status,
    });
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, eventType: lockedEventType || form.eventType };
      if (editing) {
        await apiRequest(`/api/events/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Sesi rundown diperbarui');
      } else {
        await apiRequest('/api/events', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Sesi rundown ditambahkan');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan sesi', 'error');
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
    showToast('Sesi rundown dihapus');
    apiRequest(`/api/events/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
      });
  }

  return (
    <div className="space-y-4">
      {!lockedEventType && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Semua Acara' },
              { id: 'engagement', label: 'Rundown Lamaran' },
              { id: 'wedding', label: 'Rundown Pernikahan' },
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

      <div className="flex items-center justify-between">
        <p className="text-xs text-[#89847D]">{scopedEvents.length} sesi acara tersusun kronologis</p>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Sesi</span>
        </button>
      </div>

      <div className="space-y-3">
        {scopedEvents.length === 0 ? (
          <div className="bg-[#FFFFFF] rounded-2xl p-8 text-center border border-[#393737]/8 text-sm text-[#89847D]">
            Belum ada sesi rundown untuk acara ini.
          </div>
        ) : (
          scopedEvents.map((ev) => (
            <div key={ev.id} className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#393737]/8 flex gap-3.5">
              <div className="w-16 shrink-0 tabular-nums">
                <p className="text-sm font-semibold text-[#393737]">{ev.startTime}</p>
                <p className="text-[11px] text-[#89847D]">{ev.endTime}</p>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#393737]">{ev.name}</p>
                <p className="text-xs text-[#89847D] mt-0.5">
                  {!lockedEventType && (
                    <span className="font-medium text-[#5C6D57]">
                      {ev.eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} ·{' '}
                    </span>
                  )}
                  {formatDateID(ev.date)}
                  {ev.location && ` · ${ev.location}`}
                  {ev.pic && ` · PIC: ${ev.pic}`}
                </p>
                {ev.description && <p className="text-xs text-[#393737]/80 mt-1.5 leading-relaxed">{ev.description}</p>}
                {ev.relatedVendorName && (
                  <p className="text-[11px] text-[#5C6D57] mt-1">Vendor: {ev.relatedVendorName}</p>
                )}
              </div>
              <div className="flex flex-col shrink-0 -mr-2">
                <button
                  type="button"
                  onClick={() => openEdit(ev)}
                  aria-label="Edit sesi"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#89847D]"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(ev)}
                  aria-label="Hapus sesi"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#89847D] hover:text-[#8F4A42]"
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
        title={editing ? 'Edit Sesi Rundown' : 'Tambah Sesi Acara'}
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
              form="rundown-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="rundown-form" onSubmit={handleSave} className="space-y-4">
          {!lockedEventType && (
            <div>
              <label className="block text-xs font-medium mb-1.5">Acara</label>
              <select
                value={form.eventType}
                onChange={(e) => setForm({ ...form, eventType: e.target.value as 'engagement' | 'wedding' })}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                <option value="engagement">Lamaran</option>
                <option value="wedding">Pernikahan</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium mb-1.5">Nama Acara / Sesi</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Tanggal</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5">Mulai</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Selesai</label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Lokasi</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Penanggung Jawab (PIC)</label>
            <input
              type="text"
              value={form.pic}
              onChange={(e) => setForm({ ...form, pic: e.target.value })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Vendor Terkait</label>
            <select
              value={form.relatedVendorId}
              onChange={(e) => setForm({ ...form, relatedVendorId: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="">— Tanpa Vendor —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Deskripsi</label>
            <textarea
              rows={2}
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
        title="Hapus Sesi Rundown"
        description={`Yakin ingin menghapus sesi "${deleteTarget?.name}"?`}
      />
    </div>
  );
}
