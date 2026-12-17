import {
  ExternalLink,
  Filter,
  FolderHeart,
  Heart,
  ImagePlus,
  Maximize2,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, uploadFile } from '../lib/api.ts';
import { formatCompactIDR, formatIDR, isSafeHttpUrl } from '../lib/formatters.ts';
import type {
  Inspiration,
  InspirationCategory,
  InspirationEventScope,
  InspirationStatus,
  SourcePlatform,
  Vendor,
} from '../types/wedding.ts';
import { BottomSheet } from '../components/ui/BottomSheet.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { SafeImage } from '../components/ui/SafeImage.tsx';
import { useToast } from '../components/ui/Toast.tsx';

const INSPIRATION_CATEGORIES: InspirationCategory[] = [
  'Dekorasi',
  'Busana & Kebaya',
  'Venue',
  'Cincin & Mahar',
  'Seserahan',
  'MUA & Rambut',
  'Undangan & Souvenir',
  'Dokumentasi',
  'Catering & Kue',
  'Lain-lain',
];

const QUICK_CATEGORIES = [
  'All',
  'Dekorasi',
  'Busana & Kebaya',
  'Venue',
  'Cincin & Mahar',
  'Seserahan',
  'MUA & Rambut',
  'Dokumentasi',
];

const INSPIRATION_STATUSES: InspirationStatus[] = ['Ide', 'Dipertimbangkan', 'Dipilih'];
const PLATFORMS: SourcePlatform[] = ['Pinterest', 'Instagram', 'TikTok', 'Website', 'Upload'];
const SCOPE_OPTIONS: { id: InspirationEventScope; label: string }[] = [
  { id: 'engagement', label: 'Lamaran' },
  { id: 'wedding', label: 'Pernikahan' },
  { id: 'general', label: 'Umum' },
];

const DEFAULT_COLLECTIONS = [
  'Inspirasi Lamaran',
  'Inspirasi Pernikahan',
];

type InspirationViewTab = 'all' | 'engagement' | 'wedding' | 'favorites' | 'collections';

interface InspirationPageProps {
  inspirations: Inspiration[];
  vendors: Vendor[];
  onRefresh: () => Promise<void>;
}

function formatScopesLabel(scopes?: InspirationEventScope[]): string {
  if (!scopes || scopes.length === 0) return 'Pernikahan';
  return scopes
    .map((s) => (s === 'engagement' ? 'Lamaran' : s === 'wedding' ? 'Pernikahan' : 'Umum'))
    .join(' & ');
}

export function InspirationPage({ inspirations, vendors, onRefresh }: InspirationPageProps) {
  const { showToast } = useToast();
  const [viewTab, setViewTab] = useState<InspirationViewTab>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [collectionFilter, setCollectionFilter] = useState<string>('All');
  const [tagFilter, setTagFilter] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);

  const [detailItem, setDetailItem] = useState<Inspiration | null>(null);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Inspiration | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Inspiration | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'Dekorasi' as InspirationCategory,
    eventScopes: ['wedding'] as InspirationEventScope[],
    collectionName: 'Inspirasi Pernikahan',
    mediaUrls: [] as string[],
    imageUrlInput: '',
    referenceUrl: '',
    sourcePlatform: 'Upload' as SourcePlatform,
    description: '',
    dominantColors: ['#F8F6F1', '#9AA895', '#5C6D57'],
    estimatedBudget: 0,
    relatedVendorIds: [] as string[],
    personalRating: 5,
    tagsText: '',
    status: 'Ide' as InspirationStatus,
    notes: '',
  });

  const allTags = useMemo(() => {
    const set = new Set<string>();
    inspirations.forEach((i) => i.tags.forEach((t) => set.add(t)));
    return Array.from(set);
  }, [inspirations]);

  const allCollections = useMemo(() => {
    const set = new Set<string>();
    inspirations.forEach((i) => {
      if (i.collectionName?.trim()) set.add(i.collectionName.trim());
    });
    return Array.from(set);
  }, [inspirations]);

  const collectionSuggestions = useMemo(() => {
    return Array.from(new Set([...DEFAULT_COLLECTIONS, ...allCollections]));
  }, [allCollections]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inspirations.filter((item) => {
      const scopes = item.eventScopes?.length ? item.eventScopes : (['wedding'] as InspirationEventScope[]);
      if (viewTab === 'engagement' && !scopes.includes('engagement')) return false;
      if (viewTab === 'wedding' && !scopes.includes('wedding')) return false;
      if (viewTab === 'favorites' && !item.isFavorite) return false;
      if (viewTab === 'collections' && collectionFilter !== 'All') {
        const col = item.collectionName?.trim() || 'Lainnya';
        if (col !== collectionFilter) return false;
      }

      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (tagFilter && !item.tags.includes(tagFilter)) return false;
      if (q) {
        const vendorNames = (item.relatedVendorNames || []).join(' ');
        const hay = `${item.title} ${item.category} ${item.collectionName || ''} ${item.description} ${vendorNames} ${item.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inspirations, viewTab, collectionFilter, categoryFilter, statusFilter, tagFilter, search]);

  const groupedCollections = useMemo(() => {
    const map = new Map<string, Inspiration[]>();
    for (const item of filtered) {
      const col = item.collectionName?.trim() || 'Lainnya';
      const arr = map.get(col) || [];
      arr.push(item);
      map.set(col, arr);
    }
    return Array.from(map.entries());
  }, [filtered]);

  function openCreate() {
    setEditing(null);
    const defaultScopes: InspirationEventScope[] =
      viewTab === 'engagement' ? ['engagement'] : ['wedding'];
    setForm({
      title: '',
      category: 'Dekorasi',
      eventScopes: defaultScopes,
      collectionName: viewTab === 'engagement' ? 'Inspirasi Lamaran' : 'Inspirasi Pernikahan',
      mediaUrls: [],
      imageUrlInput: '',
      referenceUrl: '',
      sourcePlatform: 'Upload',
      description: '',
      dominantColors: ['#F8F6F1', '#9AA895', '#5C6D57'],
      estimatedBudget: 0,
      relatedVendorIds: [],
      personalRating: 5,
      tagsText: '',
      status: 'Ide',
      notes: '',
    });
    setFormOpen(true);
  }

  function openEdit(item: Inspiration) {
    setEditing(item);
    const urls = item.media.length > 0 ? item.media.map((m) => m.url) : item.coverImage ? [item.coverImage] : [];
    const existingVendorIds =
      item.relatedVendorIds && item.relatedVendorIds.length > 0
        ? item.relatedVendorIds
        : item.relatedVendorId
          ? [item.relatedVendorId]
          : [];
    setForm({
      title: item.title,
      category: item.category,
      eventScopes: item.eventScopes?.length ? item.eventScopes : ['wedding'],
      collectionName: item.collectionName || '',
      mediaUrls: urls,
      imageUrlInput: '',
      referenceUrl: item.referenceUrl || '',
      sourcePlatform: item.sourcePlatform,
      description: item.description,
      dominantColors: item.dominantColors.length ? item.dominantColors : ['#F8F6F1', '#9AA895'],
      estimatedBudget: item.estimatedBudget,
      relatedVendorIds: existingVendorIds,
      personalRating: item.personalRating,
      tagsText: item.tags.join(', '),
      status: item.status,
      notes: item.notes,
    });
    setDetailItem(null);
    setFormOpen(true);
  }

  function toggleEventScope(scope: InspirationEventScope) {
    setForm((prev) => {
      const exists = prev.eventScopes.includes(scope);
      if (exists && prev.eventScopes.length === 1) {
        return prev; // Keep at least one scope selected
      }
      return {
        ...prev,
        eventScopes: exists
          ? prev.eventScopes.filter((s) => s !== scope)
          : [...prev.eventScopes, scope],
      };
    });
  }

  function toggleRelatedVendor(vendorId: string) {
    setForm((prev) => {
      const exists = prev.relatedVendorIds.includes(vendorId);
      return {
        ...prev,
        relatedVendorIds: exists
          ? prev.relatedVendorIds.filter((id) => id !== vendorId)
          : [...prev.relatedVendorIds, vendorId],
      };
    });
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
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
        mediaUrls: [...prev.mediaUrls, ...uploaded],
      }));
      showToast(`${uploaded.length} gambar berhasil diunggah`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal unggah gambar', 'error');
    } finally {
      setUploading(false);
    }
  }

  function handleAddExternalImageUrl() {
    const trimmed = form.imageUrlInput.trim();
    if (!trimmed) return;
    if (!isSafeHttpUrl(trimmed)) {
      showToast('Masukkan URL gambar http:// atau https:// yang valid', 'error');
      return;
    }
    setForm((prev) => ({
      ...prev,
      mediaUrls: [...prev.mediaUrls, trimmed],
      imageUrlInput: '',
    }));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (form.referenceUrl && !isSafeHttpUrl(form.referenceUrl)) {
      showToast('URL referensi harus diawali http:// atau https://', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title,
        category: form.category,
        eventScopes: form.eventScopes,
        collectionName: form.collectionName.trim() || undefined,
        coverImage: form.mediaUrls[0] || '',
        mediaUrls: form.mediaUrls,
        referenceUrl: form.referenceUrl || undefined,
        sourcePlatform: form.sourcePlatform,
        description: form.description,
        dominantColors: form.dominantColors,
        estimatedBudget: Number(form.estimatedBudget) || 0,
        relatedVendorIds: form.relatedVendorIds,
        personalRating: form.personalRating,
        tags: form.tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        status: form.status,
        notes: form.notes,
      };
      if (editing) {
        await apiRequest(`/api/inspirations/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Inspirasi diperbarui');
      } else {
        await apiRequest('/api/inspirations', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Inspirasi disimpan ke galeri');
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan inspirasi', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleToggleFavorite(item: Inspiration) {
    // The gallery updates optimistically; mirror it in the open detail view.
    if (detailItem?.id === item.id) {
      setDetailItem({ ...item, isFavorite: !item.isFavorite });
    }
    apiRequest(`/api/inspirations/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isFavorite: !item.isFavorite }),
    })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        setDetailItem((current) => (current?.id === item.id ? item : current));
        showToast(err instanceof Error ? err.message : 'Gagal memperbarui favorit', 'error');
      });
  }

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Close right away: the item disappears optimistically and is put back
    // (with an error toast) if the delete fails.
    showToast('Inspirasi dihapus');
    setDeleteTarget(null);
    setDetailItem(null);
    apiRequest(`/api/inspirations/${target.id}`, { method: 'DELETE' })
      .then(() => onRefresh())
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
      });
  }

  const renderMasonryGrid = (list: Inspiration[]) => (
    <div className="columns-2 md:columns-3 lg:columns-4 gap-3 space-y-3">
      {list.map((item) => (
        <article
          key={item.id}
          className="break-inside-avoid bg-[#FFFFFF] rounded-2xl overflow-hidden border border-[#393737]/8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] group"
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setDetailItem(item)}
              className="block w-full text-left"
            >
              <SafeImage
                src={item.coverImage || item.media[0]?.url}
                alt={item.title}
                className="w-full h-auto object-cover max-h-80 bg-[#EAE3D8]/40"
                fallbackLabel={item.category}
              />
            </button>
            <button
              type="button"
              onClick={() => handleToggleFavorite(item)}
              aria-label={item.isFavorite ? 'Hapus favorit' : 'Tandai favorit'}
              className="absolute top-2 right-2 w-9 h-9 rounded-full bg-[#FFFFFF]/90 backdrop-blur-xs flex items-center justify-center shadow-xs"
            >
              <Heart
                className={`w-4 h-4 ${item.isFavorite ? 'fill-[#8F4A42] text-[#8F4A42]' : 'text-[#393737]'}`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDetailItem(item)}
            className="w-full p-3 text-left block"
          >
            <p className="text-xs sm:text-sm font-medium text-[#393737] line-clamp-2 leading-snug">
              {item.title}
            </p>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#89847D] flex-wrap">
              <span className="text-[#5C6D57] font-medium">{formatScopesLabel(item.eventScopes)}</span>
              <span aria-hidden="true">·</span>
              <span>{item.category}</span>
              {item.collectionName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.collectionName}</span>
                </>
              )}
              {item.estimatedBudget > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-[#393737]">{formatCompactIDR(item.estimatedBudget)}</span>
                </>
              )}
            </div>
          </button>
        </article>
      ))}
    </div>
  );

  const detailVendors = useMemo(() => {
    if (!detailItem) return [];
    if (detailItem.relatedVendorNames && detailItem.relatedVendorNames.length > 0) {
      return detailItem.relatedVendorNames;
    }
    return detailItem.relatedVendorName ? [detailItem.relatedVendorName] : [];
  }, [detailItem]);

  return (
    <div className="space-y-4">
      {/* Shared Library View Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'all', label: 'Semua' },
            { id: 'engagement', label: 'Lamaran' },
            { id: 'wedding', label: 'Pernikahan' },
            { id: 'favorites', label: 'Favorit' },
            { id: 'collections', label: 'Koleksi' },
          ] as { id: InspirationViewTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setViewTab(tab.id)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              viewTab === tab.id
                ? 'bg-[#393737] text-white'
                : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D] hover:text-[#393737]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search + Filter Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#89847D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari moodboard, kebaya lamaran, dekorasi..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-sm focus:outline-none focus:border-[#5C6D57]"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          aria-label="Filter inspirasi"
          className="min-h-[44px] min-w-[44px] px-4 rounded-full bg-[#FFFFFF] border border-[#393737]/12 text-xs font-medium text-[#393737] flex items-center gap-1.5 shrink-0"
        >
          <Filter className="w-4 h-4" />
          <span className="hidden sm:inline">Filter</span>
        </button>
      </div>

      {/* Collection Selector when Koleksi tab is active */}
      {viewTab === 'collections' && allCollections.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setCollectionFilter('All')}
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 ${
              collectionFilter === 'All'
                ? 'bg-[#5C6D57] text-white'
                : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
            }`}
          >
            Semua Koleksi
          </button>
          {allCollections.map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => setCollectionFilter(col)}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 ${
                collectionFilter === col
                  ? 'bg-[#5C6D57] text-white'
                  : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
              }`}
            >
              {col}
            </button>
          ))}
        </div>
      )}

      {/* Quick Category Scroller */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {QUICK_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              categoryFilter === cat
                ? 'bg-[#EAE3D8] text-[#393737] font-semibold'
                : 'bg-[#FFFFFF] border border-[#393737]/10 text-[#89847D]'
            }`}
          >
            {cat === 'All' ? 'Semua Kategori' : cat}
          </button>
        ))}
      </div>

      {/* Content */}
      {filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] rounded-2xl p-10 text-center border border-[#393737]/8">
          <p className="font-editorial text-xl text-[#393737]">Galeri inspirasi masih kosong</p>
          <p className="text-xs text-[#89847D] mt-1 mb-4">
            Simpan foto referensi lamaran maupun pernikahan dari galeri atau tautan Pinterest/Instagram.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] px-5 rounded-full bg-[var(--accent-primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Inspirasi</span>
          </button>
        </div>
      ) : viewTab === 'collections' ? (
        <div className="space-y-6">
          {groupedCollections.map(([colName, list]) => (
            <section key={colName} className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FolderHeart className="w-4 h-4 text-[#5C6D57]" />
                  <h3 className="font-editorial text-xl text-[#393737]">{colName}</h3>
                </div>
                <span className="text-xs text-[#89847D] tabular-nums">{list.length} inspirasi</span>
              </div>
              {renderMasonryGrid(list)}
            </section>
          ))}
        </div>
      ) : (
        renderMasonryGrid(filtered)
      )}

      {/* Floating Add Inspiration Button */}
      <button
        type="button"
        onClick={openCreate}
        className="fixed bottom-20 lg:bottom-8 right-4 lg:right-8 z-30 min-h-[48px] px-5 rounded-full bg-[var(--accent-primary)] text-white text-xs sm:text-sm font-semibold shadow-[0_6px_24px_rgba(57,55,55,0.22)] flex items-center gap-2 hover:opacity-95 active:scale-[0.98] transition-all"
      >
        <Plus className="w-4 h-4" />
        <span>Inspirasi</span>
      </button>

      {/* Full-Screen Inspiration Detail View */}
      {detailItem && (
        <div className="fixed inset-0 z-50 bg-[#F8F6F1] overflow-y-auto">
          <div className="sticky top-0 z-10 h-14 px-4 md:px-8 bg-[#F8F6F1]/90 backdrop-blur-md border-b border-[#393737]/10 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDetailItem(null)}
              className="min-h-[44px] px-2 flex items-center gap-1.5 text-sm font-medium text-[#393737]"
            >
              <X className="w-5 h-5" />
              <span>Tutup</span>
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleToggleFavorite(detailItem)}
                aria-label="Favorit"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full"
              >
                <Heart
                  className={`w-5 h-5 ${detailItem.isFavorite ? 'fill-[#8F4A42] text-[#8F4A42]' : 'text-[#393737]'}`}
                />
              </button>
              <button
                type="button"
                onClick={() => openEdit(detailItem)}
                aria-label="Edit inspirasi"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(detailItem)}
                aria-label="Hapus inspirasi"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#8F4A42]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-w-4xl mx-auto p-4 md:p-8 grid grid-cols-1 md:grid-cols-2 gap-6 pb-16">
            <div className="space-y-3">
              {(detailItem.media.length > 0
                ? detailItem.media.map((m) => m.url)
                : detailItem.coverImage
                  ? [detailItem.coverImage]
                  : []
              ).map((url, idx) => (
                <div key={idx} className="relative rounded-2xl overflow-hidden bg-[#EAE3D8]">
                  <SafeImage src={url} alt={detailItem.title} className="w-full object-cover max-h-[65dvh]" />
                  <button
                    type="button"
                    onClick={() => setFullscreenImage(url)}
                    aria-label="Perbesar gambar"
                    className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-[#393737]/80 text-white flex items-center justify-center"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="bg-[#FFFFFF] rounded-3xl p-6 border border-[#393737]/8 space-y-4 h-fit">
              <div className="text-xs text-[#89847D] flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#5C6D57]">{formatScopesLabel(detailItem.eventScopes)}</span>
                <span aria-hidden="true">·</span>
                <span>{detailItem.category}</span>
                {detailItem.collectionName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{detailItem.collectionName}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{detailItem.sourcePlatform}</span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#393737]">{detailItem.status}</span>
              </div>

              <h2 className="font-editorial text-2xl sm:text-3xl text-[#393737]">{detailItem.title}</h2>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      star <= detailItem.personalRating ? 'fill-[#B5945B] text-[#B5945B]' : 'text-[#EAE3D8]'
                    }`}
                  />
                ))}
              </div>

              {detailItem.description && (
                <p className="text-sm text-[#393737]/85 leading-relaxed">{detailItem.description}</p>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#393737]/8 text-xs">
                <div>
                  <p className="text-[#89847D]">Estimasi Anggaran</p>
                  <p className="text-sm font-semibold text-[#393737] mt-0.5 tabular-nums">
                    {detailItem.estimatedBudget > 0 ? formatIDR(detailItem.estimatedBudget) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#89847D]">Vendor Terkait ({detailVendors.length})</p>
                  <p className="text-sm font-medium text-[#393737] mt-0.5">
                    {detailVendors.length > 0 ? detailVendors.join(', ') : 'Belum dipilih'}
                  </p>
                </div>
              </div>

              {detailItem.dominantColors.length > 0 && (
                <div>
                  <p className="text-xs text-[#89847D] mb-2">Palet Warna Dominan</p>
                  <div className="flex items-center gap-2">
                    {detailItem.dominantColors.map((hex, i) => (
                      <div key={i} className="flex items-center gap-1.5 text-xs text-[#89847D]">
                        <span
                          className="w-6 h-6 rounded-full border border-[#393737]/15"
                          style={{ backgroundColor: hex }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detailItem.tags.length > 0 && (
                <p className="text-xs text-[#89847D]">Tag: {detailItem.tags.join(' · ')}</p>
              )}

              {detailItem.notes && (
                <div className="p-3.5 rounded-2xl bg-[#F8F6F1] text-xs text-[#393737] leading-relaxed">
                  <span className="font-semibold block mb-0.5">Catatan Pasangan:</span>
                  {detailItem.notes}
                </div>
              )}

              {detailItem.referenceUrl && isSafeHttpUrl(detailItem.referenceUrl) && (
                <a
                  href={detailItem.referenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[46px] rounded-full bg-[#393737] text-white text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <span>Buka Tautan Sumber ({detailItem.sourcePlatform})</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {fullscreenImage && (
        <div
          className="fixed inset-0 z-[60] bg-[#1F1E1E]/95 flex items-center justify-center p-4"
          onClick={() => setFullscreenImage(null)}
        >
          <button
            type="button"
            onClick={() => setFullscreenImage(null)}
            aria-label="Tutup preview"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <SafeImage
            src={fullscreenImage}
            alt="Preview layar penuh"
            className="max-w-full max-h-[90dvh] object-contain rounded-xl"
          />
        </div>
      )}

      {/* Bottom Sheet Filters */}
      <BottomSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter Inspirasi"
        footer={
          <div className="flex justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                setStatusFilter('All');
                setCollectionFilter('All');
                setTagFilter('');
                setViewTab('all');
              }}
              className="min-h-[44px] px-4 rounded-full text-xs text-[#89847D]"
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
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori</label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="All">Semua Kategori</option>
              {INSPIRATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              <option value="All">Semua Status</option>
              {INSPIRATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          {allTags.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[#393737] mb-1.5">Tag</label>
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                <option value="">Semua Tag</option>
                {allTags.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Add / Edit Inspiration Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Inspirasi' : 'Simpan Inspirasi Baru'}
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
              form="inspiration-form"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-full bg-[var(--accent-primary)] text-white text-sm font-semibold"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        }
      >
        <form id="inspiration-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Judul Inspirasi</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Contoh: Dekorasi Lamaran Sage & Lilin"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Digunakan Untuk Acara</label>
            <div className="grid grid-cols-3 gap-2">
              {SCOPE_OPTIONS.map((opt) => {
                const checked = form.eventScopes.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`min-h-[44px] px-3 rounded-2xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      checked ? 'border-[#5C6D57] bg-[#EEF1EC] text-[#393737]' : 'border-[#393737]/12 bg-[#F8F6F1] text-[#89847D]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEventScope(opt.id)}
                      className="w-4 h-4 accent-[#5C6D57]"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Nama Koleksi / Moodboard</label>
            <input
              type="text"
              list="collection-suggestions"
              value={form.collectionName}
              onChange={(e) => setForm({ ...form, collectionName: e.target.value })}
              placeholder="Contoh: Acara Lamaran, Dekorasi Resepsi..."
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
            <datalist id="collection-suggestions">
              {collectionSuggestions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Foto / Lampiran Gambar (Bisa Banyak)</label>
            <label className="min-h-[46px] px-4 rounded-2xl border border-dashed border-[#393737]/25 flex items-center justify-center gap-2 text-xs font-medium text-[#393737] cursor-pointer hover:bg-[#F8F6F1]">
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Mengunggah...' : 'Unggah Gambar dari Galeri'}</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={handleFileSelect} />
            </label>

            <div className="mt-2 flex gap-2">
              <input
                type="url"
                value={form.imageUrlInput}
                onChange={(e) => setForm({ ...form, imageUrlInput: e.target.value })}
                placeholder="Atau tempel URL gambar (https://...)"
                className="flex-1 min-h-[42px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-xs"
              />
              <button
                type="button"
                onClick={handleAddExternalImageUrl}
                className="min-h-[42px] px-3.5 rounded-2xl bg-[#EAE3D8] text-xs font-medium text-[#393737] flex items-center gap-1"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {form.mediaUrls.length > 0 && (
              <div className="mt-2.5 grid grid-cols-4 gap-2">
                {form.mediaUrls.map((url, idx) => (
                  <div key={idx} className="relative aspect-square rounded-xl overflow-hidden bg-[#EAE3D8]">
                    <SafeImage src={url} alt={`Lampiran ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          mediaUrls: prev.mediaUrls.filter((_, i) => i !== idx),
                        }))
                      }
                      aria-label="Hapus gambar"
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
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Kategori</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as InspirationCategory })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {INSPIRATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Platform Sumber &amp; URL Referensi</label>
            <div className="space-y-2">
              <select
                value={form.sourcePlatform}
                onChange={(e) => setForm({ ...form, sourcePlatform: e.target.value as SourcePlatform })}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <input
                type="url"
                value={form.referenceUrl}
                onChange={(e) => setForm({ ...form, referenceUrl: e.target.value })}
                placeholder="https://pinterest.com/pin/..."
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Status Kurasi</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as InspirationStatus })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            >
              {INSPIRATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">
              Estimasi Anggaran ({formatIDR(form.estimatedBudget)})
            </label>
            <input
              type="number"
              min={0}
              step={250000}
              value={form.estimatedBudget}
              onChange={(e) => setForm({ ...form, estimatedBudget: Number(e.target.value) })}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">
              Hubungkan ke Vendor ({form.relatedVendorIds.length} dipilih)
            </label>
            {vendors.length === 0 ? (
              <p className="text-xs text-[#89847D] p-3 rounded-2xl bg-[#F8F6F1]">Belum ada vendor tersimpan.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {vendors.map((v) => {
                  const picked = form.relatedVendorIds.includes(v.id);
                  const assocLabel =
                    v.eventAssociation === 'engagement'
                      ? 'Lamaran'
                      : v.eventAssociation === 'both'
                        ? 'Lamaran & Pernikahan'
                        : 'Pernikahan';
                  return (
                    <label
                      key={v.id}
                      className={`p-2.5 rounded-2xl border flex items-center gap-2.5 cursor-pointer text-xs ${
                        picked ? 'border-[#5C6D57] bg-[#EEF1EC]' : 'border-[#393737]/10 bg-[#F8F6F1]/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={picked}
                        onChange={() => toggleRelatedVendor(v.id)}
                        className="w-4 h-4 accent-[#5C6D57]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#393737] truncate">{v.name}</p>
                        <p className="text-[11px] text-[#89847D]">
                          {v.category} · {assocLabel}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Rating Pribadi (1–5)</label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setForm({ ...form, personalRating: r })}
                  className="min-w-[44px] min-h-[44px] rounded-full bg-[#F8F6F1] flex items-center justify-center"
                >
                  <Star className={`w-5 h-5 ${r <= form.personalRating ? 'fill-[#B5945B] text-[#B5945B]' : 'text-[#89847D]'}`} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Tag (pisahkan dengan koma)</label>
            <input
              type="text"
              value={form.tagsText}
              onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
              placeholder="botanical, ivory, lamaran"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Deskripsi Singkat</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Ringkasan konsep visual..."
              className="w-full p-3.5 rounded-2xl bg-[#F8F6F1] border border-[#393737]/12 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#393737] mb-1.5">Catatan Pasangan</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Detail yang ingin diwujudkan dengan vendor..."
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
        title="Hapus Inspirasi"
        description={`Yakin ingin menghapus "${deleteTarget?.title}" dari galeri inspirasi?`}
      />
    </div>
  );
}
