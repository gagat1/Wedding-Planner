import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityEntry,
  BudgetItem,
  EngagementBudgetCategory,
  EventScope,
  ExpenseItem,
  Guest,
  Inspiration,
  MaharSeserahanItem,
  Milestone,
  RundownEvent,
  TaskItem,
  UserProfile,
  Vendor,
  VendorComparison,
  Wedding,
  WeddingBudgetCategory,
  WeddingDocument,
  WeddingMember,
} from '../src/types/wedding.ts';
import {
  enqueueSupabaseSync,
  flushSupabaseSync,
  isSupabaseConfigured,
  loadStateFromSupabase,
} from './supabase.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
  resetCode?: string;
  resetExpiresAt?: number;
}

export interface DatabaseState {
  seedVersion?: number;
  users: StoredUser[];
  weddings: Wedding[];
  weddingMembers: WeddingMember[];
  milestones: Milestone[];
  tasks: TaskItem[];
  budgets: BudgetItem[];
  expenses: ExpenseItem[];
  inspirations: Inspiration[];
  vendors: Vendor[];
  comparisons: VendorComparison[];
  guests: Guest[];
  items: MaharSeserahanItem[];
  documents: WeddingDocument[];
  events: RundownEvent[];
  activities: ActivityEntry[];
}

const CURRENT_SEED_VERSION = 2;
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'serasi-data')
  : path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'wedding_db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export const ENGAGEMENT_BUDGET_CATEGORIES: EngagementBudgetCategory[] = [
  'Venue/tempat',
  'Dekorasi',
  'Catering/konsumsi',
  'Pakaian',
  'Cincin atau perlengkapan simbolis',
  'Seserahan',
  'Dokumentasi',
  'Transportasi',
  'Lain-lain',
];

export const WEDDING_BUDGET_CATEGORIES: WeddingBudgetCategory[] = [
  'Venue',
  'Catering',
  'Dekorasi',
  'MUA',
  'Busana pengantin',
  'Dokumentasi',
  'Cincin',
  'Undangan',
  'Administrasi',
  'Hiburan',
  'Transportasi dan akomodasi',
  'Souvenir',
  'Kebutuhan keluarga',
  'Dana cadangan',
  'Lain-lain',
];

function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function offsetFromBaseDate(baseISO: string, daysBefore: number): string {
  const baseDate = new Date(`${baseISO}T12:00:00+07:00`);
  const d = new Date(baseDate);
  d.setDate(d.getDate() - daysBefore);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function createEngagementChecklistTemplate(
  weddingId: string,
  engagementDateISO?: string,
): Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt'>[] {
  const hasRealDate = Boolean(engagementDateISO && engagementDateISO.trim());
  return [
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menentukan tanggal lamaran',
      category: 'Perencanaan',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Berdiskusi dengan kedua keluarga untuk menentukan tanggal pelaksanaan lamaran.',
      deadline: '2026-12-20',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menentukan konsep dan tema warna',
      category: 'Konsep & Dekorasi',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Menyepakati nuansa acara, palet warna, dan gaya dekorasi lamaran.',
      deadline: '2026-12-20',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menentukan anggaran lamaran',
      category: 'Anggaran',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Menyusun batas anggaran untuk setiap pos kebutuhan acara lamaran.',
      deadline: '2026-12-20',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menentukan jumlah keluarga yang hadir',
      category: 'Tamu',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Mendata perkiraan jumlah keluarga inti dari pihak Anda dan pasangan.',
      deadline: '2026-12-21',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menentukan lokasi lamaran',
      category: 'Venue',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Memutuskan lokasi acara (rumah keluarga, restoran, atau ruang privat).',
      deadline: '2026-12-24',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Memilih dan memesan dekorasi',
      category: 'Dekorasi',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Membandingkan vendor dekorasi backdrop lamaran dan melakukan pemesanan.',
      deadline: '2026-12-28',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Memilih pakaian kedua pihak',
      category: 'Busana',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Menyelaraskan busana pasangan dan seragam keluarga kedua belah pihak.',
      deadline: '2026-12-28',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menyiapkan cincin atau perlengkapan simbolis',
      category: 'Cincin & Seserahan',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Menyiapkan cincin lamaran atau tanda ikatan sesuai kesepakatan keluarga.',
      deadline: '2027-01-03',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Menyiapkan seserahan',
      category: 'Cincin & Seserahan',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Melengkapi daftar isi seserahan dan penataan kotak hantaran.',
      deadline: '2027-01-03',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Memesan catering atau konsumsi',
      category: 'Catering',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Memilih menu konsumsi dan menghitung porsi sesuai jumlah keluarga hadir.',
      deadline: '2027-01-03',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Memesan fotografer/videografer',
      category: 'Dokumentasi',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Mengatur tim dokumentasi untuk mengabadikan momen lamaran.',
      deadline: '2027-01-03',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Membuat rundown acara',
      category: 'Rundown',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Menyusun urutan acara dari penyambutan, penyampaian maksud, hingga ramah tamah.',
      deadline: '2027-01-05',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Mengonfirmasi kehadiran keluarga',
      category: 'Tamu',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Memastikan kehadiran keluarga inti, perwakilan juru bicara, dan waktu kumpul.',
      deadline: '2027-01-05',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Memeriksa seluruh perlengkapan',
      category: 'Perlengkapan',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Checklist ulang cincin, seserahan, busana, dan perlengkapan pribadi sebelum hari-H.',
      deadline: '2027-01-07',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Melakukan konfirmasi akhir kepada vendor',
      category: 'Vendor',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Memastikan jam loading, lokasi, dan kesiapan seluruh vendor yang terlibat.',
      deadline: '2027-01-07',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'engagement',
      title: 'Melaksanakan acara lamaran',
      category: 'Hari Acara',
      phaseLabel: 'Persiapan Lamaran — Target Januari 2027',
      description: 'Hari pelaksanaan acara lamaran bersama keluarga kedua belah pihak.',
      deadline: hasRealDate ? engagementDateISO! : '2027-01-31',
      isDateTbd: !hasRealDate,
      deadlineDisplay: hasRealDate ? undefined : 'Januari 2027, tanggal belum ditentukan',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
  ];
}

/**
 * Recommended mahar & seserahan list, following common Indonesian custom.
 * Prices are rough starting estimates for budgeting; couples adjust them.
 * Gold and cash mahar are left at 0 because they depend on the agreed amount
 * and the gold price on the day of purchase.
 */
export function createMaharSeserahanTemplate(
  weddingId: string,
): Omit<MaharSeserahanItem, 'id' | 'createdAt' | 'updatedAt'>[] {
  type Seed = [MaharSeserahanItem['category'], string, number, string];
  const seeds: Seed[] = [
    // Mahar
    ['Mahar', 'Seperangkat alat salat', 1000000, 'Mukena, sajadah, dan tasbih. Pilih bahan yang nyaman dipakai sehari-hari.'],
    ['Mahar', 'Al-Qur\'an', 250000, 'Bisa ditambah terjemahan atau sampul custom berinisial pasangan.'],
    ['Mahar', 'Logam mulia / perhiasan emas', 0, 'Isi estimasi sesuai berat yang disepakati dan harga emas saat membeli. Simpan sertifikat/nota.'],
    ['Mahar', 'Uang mahar', 0, 'Nominal sesuai kesepakatan; banyak pasangan memakai angka bermakna seperti tanggal pernikahan.'],
    // Seserahan untuk mempelai wanita
    ['Seserahan Bride', 'Kain / bahan kebaya', 1500000, 'Bisa berupa bahan kebaya, kain batik, atau kain songket sesuai adat keluarga.'],
    ['Seserahan Bride', 'Tas', 750000, ''],
    ['Seserahan Bride', 'Sepatu / sandal', 600000, 'Catat ukuran kaki pasangan sebelum membeli.'],
    ['Seserahan Bride', 'Set perawatan kulit', 750000, 'Sesuaikan dengan jenis kulit dan merek yang biasa dipakai pasangan.'],
    ['Seserahan Bride', 'Set alat rias (make-up)', 800000, ''],
    ['Seserahan Bride', 'Parfum', 500000, ''],
    ['Seserahan Bride', 'Pakaian dalam & piyama', 400000, 'Tanyakan ukuran secara diam-diam lewat keluarga atau sahabat pasangan.'],
    ['Seserahan Bride', 'Perlengkapan mandi', 250000, 'Sabun, sampo, handuk, dan perlengkapan mandi lainnya.'],
    ['Seserahan Bride', 'Jam tangan / aksesori', 700000, ''],
    ['Seserahan Bride', 'Gamis / baju muslim', 600000, 'Opsional, sesuai gaya berpakaian pasangan.'],
    ['Seserahan Bride', 'Kerudung / hijab', 250000, 'Opsional; 2–3 warna netral mudah dipadukan.'],
    ['Seserahan Bride', 'Dompet', 400000, 'Bisa dipilih senada dengan tas.'],
    ['Seserahan Bride', 'Set perawatan rambut', 300000, 'Sampo, kondisioner, dan vitamin/serum rambut.'],
    ['Seserahan Bride', 'Set perawatan tubuh', 350000, 'Losion, lulur/body scrub, dan sabun cair.'],
    ['Seserahan Bride', 'Handuk & kimono mandi', 300000, ''],
    ['Seserahan Bride', 'Sandal rumah', 150000, ''],
    ['Seserahan Bride', 'Aksesori rambut / bros', 200000, ''],
    ['Seserahan Bride', 'Cokelat & permen', 200000, 'Pemanis hantaran; pilih kemasan yang rapi dan tahan beberapa hari.'],
    ['Seserahan Bride', 'Buah & kue tradisional', 500000, 'Untuk keluarga mempelai wanita; beli 1–2 hari sebelum acara agar tetap segar.'],
    ['Seserahan Bride', 'Sirih ayu / sirih dara', 150000, 'Opsional, sesuai adat Jawa atau Melayu; tanyakan ke sesepuh keluarga.'],
    ['Seserahan Bride', 'Roti buaya', 400000, 'Opsional, sesuai adat Betawi; melambangkan kesetiaan.'],
    ['Seserahan Bride', 'Pisang raja, beras & kelapa', 200000, 'Opsional, ada di beberapa adat daerah sebagai simbol kesejahteraan.'],
    // Seserahan balasan untuk mempelai pria
    ['Seserahan Groom', 'Kemeja / batik', 500000, 'Catat ukuran baju pasangan.'],
    ['Seserahan Groom', 'Sepatu', 700000, ''],
    ['Seserahan Groom', 'Jam tangan', 800000, ''],
    ['Seserahan Groom', 'Parfum pria', 500000, ''],
    ['Seserahan Groom', 'Perlengkapan mandi pria', 200000, ''],
    ['Seserahan Groom', 'Dompet & ikat pinggang', 450000, ''],
    ['Seserahan Groom', 'Sarung & peci', 350000, ''],
    ['Seserahan Groom', 'Baju koko', 400000, 'Bisa dipakai saat akad atau acara keluarga.'],
    ['Seserahan Groom', 'Celana panjang', 400000, 'Catat ukuran pinggang dan panjang kaki.'],
    ['Seserahan Groom', 'Kaus / polo', 300000, ''],
    ['Seserahan Groom', 'Pakaian dalam pria', 200000, ''],
    ['Seserahan Groom', 'Perlengkapan cukur', 300000, 'Alat cukur, krim cukur, dan aftershave.'],
    ['Seserahan Groom', 'Perawatan kulit pria', 300000, 'Sabun muka, pelembap, dan tabir surya.'],
    ['Seserahan Groom', 'Sajadah', 200000, ''],
    ['Seserahan Groom', 'Sandal', 250000, ''],
    ['Seserahan Groom', 'Tas kerja / ransel', 600000, 'Opsional, sesuai kebutuhan sehari-hari pasangan.'],
    ['Seserahan Groom', 'Kue balasan', 400000, 'Kue atau jajanan untuk dibawa pulang keluarga mempelai pria.'],
    // Kotak & jasa rangkai
    ['Box & Wrapping', 'Kotak hantaran (1 set)', 1000000, 'Jumlah hantaran umumnya ganjil, misalnya 7, 9, atau 11 kotak.'],
    ['Box & Wrapping', 'Jasa rangkai / hias seserahan', 1500000, 'Pesan 3–4 minggu sebelum acara; kirim barang ke perangkai 1 minggu sebelumnya.'],
    ['Box & Wrapping', 'Nampan & kain penutup', 300000, ''],
    ['Box & Wrapping', 'Label / kartu nama hantaran', 100000, ''],
  ];
  return seeds.map(([category, name, estimatedPrice, notes]) => ({
    weddingId,
    eventType: 'wedding',
    name,
    category,
    description: '',
    quantity: 1,
    estimatedPrice,
    actualPrice: 0,
    purchaseStatus: 'Not Bought',
    assignedPerson: 'Saya & Pasangan',
    notes,
  }));
}

/**
 * Recommended marriage paperwork for a Muslim wedding registered at the KUA,
 * plus the contracts most couples keep. Requirements differ slightly per KUA,
 * so notes point couples to confirm with their local office.
 */
export function createDocumentTemplate(
  weddingId: string,
): Omit<WeddingDocument, 'id' | 'createdAt' | 'updatedAt'>[] {
  type Seed = [WeddingDocument['documentType'], string, string, string];
  const both = 'Saya & Pasangan';
  const seeds: Seed[] = [
    // Identitas
    ['Identity', 'Fotokopi KTP calon pengantin', both, 'Masing-masing calon pengantin; siapkan beberapa lembar cadangan.'],
    ['Identity', 'Fotokopi Kartu Keluarga', both, 'Pastikan data di KK sama dengan KTP dan akta kelahiran.'],
    ['Identity', 'Fotokopi akta kelahiran / ijazah', both, 'Dipakai untuk mencocokkan nama dan tanggal lahir.'],
    ['Identity', 'Pas foto 2x3 & 4x6 latar biru', both, 'Jumlah lembar mengikuti ketentuan KUA setempat (umumnya 4–5 lembar per ukuran).'],
    ['Identity', 'Fotokopi KTP orang tua / wali', 'Keluarga', 'Termasuk KTP wali nikah dari pihak calon pengantin wanita.'],
    ['Identity', 'Fotokopi KTP dua orang saksi', 'Keluarga', 'Saksi beragama Islam, baligh, dan berakal.'],
    // KUA
    ['KUA / Civil', 'Surat pengantar RT/RW', both, 'Diurus di domisili masing-masing calon pengantin.'],
    ['KUA / Civil', 'Surat pengantar nikah dari kelurahan/desa (N1)', both, 'Bawa surat pengantar RT/RW ke kantor kelurahan/desa.'],
    ['KUA / Civil', 'Surat permohonan kehendak nikah (N2)', both, ''],
    ['KUA / Civil', 'Surat persetujuan mempelai (N4)', both, 'Ditandatangani kedua calon pengantin.'],
    ['KUA / Civil', 'Surat izin orang tua (N5)', 'Keluarga', 'Wajib bagi calon pengantin yang belum berusia 21 tahun.'],
    ['KUA / Civil', 'Pendaftaran nikah online (SIMKAH)', both, 'Daftar paling lambat 10 hari kerja sebelum akad; simpan bukti pendaftarannya.'],
    ['KUA / Civil', 'Surat rekomendasi / numpang nikah', both, 'Hanya jika akad dilaksanakan di luar kecamatan domisili salah satu calon pengantin.'],
    ['KUA / Civil', 'Bukti setor PNBP nikah', both, 'Hanya jika akad di luar kantor KUA atau di luar jam kerja; nikah di kantor KUA pada jam kerja tidak dipungut biaya.'],
    ['KUA / Civil', 'Sertifikat bimbingan perkawinan', both, 'Ikuti bimbingan perkawinan (Bimwin) yang diadakan KUA/Kemenag sebelum akad.'],
    ['KUA / Civil', 'Akta cerai / surat kematian pasangan', both, 'Opsional: hanya bagi calon pengantin berstatus duda/janda.'],
    ['KUA / Civil', 'Surat izin atasan / komandan', both, 'Opsional: bagi anggota TNI/Polri atau instansi yang mensyaratkan.'],
    // Kesehatan
    ['Health & Lab', 'Surat keterangan sehat', both, 'Dari puskesmas atau dokter; sebagian daerah mensyaratkan tes pranikah.'],
    ['Health & Lab', 'Kartu / sertifikat imunisasi TT', 'Pasangan', 'Untuk calon pengantin wanita; tanyakan ke puskesmas apakah wajib di daerah Anda.'],
    // Venue & vendor
    ['Venue Contract', 'Kontrak sewa venue', both, 'Catat jadwal pelunasan, jam pakai, dan ketentuan pembatalan.'],
    ['Vendor Agreement', 'Kontrak katering', both, 'Pastikan jumlah porsi, menu, dan jadwal tes rasa tercantum.'],
    ['Vendor Agreement', 'Kontrak dekorasi', both, ''],
    ['Vendor Agreement', 'Kontrak MUA & busana', both, ''],
    ['Vendor Agreement', 'Kontrak foto & video', both, 'Cantumkan jumlah foto/video yang diterima dan tenggat penyerahannya.'],
    // Setelah menikah
    ['Other', 'Buku nikah & kartu nikah digital', both, 'Diterima setelah akad; periksa ejaan nama dan tanggal sebelum pulang.'],
    ['Other', 'Pembaruan KK & KTP (status menikah)', both, 'Urus di Dukcapil setelah menikah dengan membawa buku nikah.'],
  ];
  return seeds.map(([documentType, name, owner, notes]) => ({
    weddingId,
    name,
    documentType,
    owner,
    status: 'Pending',
    notes,
  }));
}

export function createChecklistTemplateTasks(
  weddingId: string,
  weddingDateISO?: string,
  akadDateISO?: string,
  receptionDateISO?: string,
): Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt'>[] {
  const akadTarget = akadDateISO?.trim() || weddingDateISO?.trim() || '';
  const receptionTarget = receptionDateISO?.trim() || weddingDateISO?.trim() || '';

  return [
    // ── Fase 1: Desember 2026 — Perencanaan awal (7) ────────────
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menentukan tanggal akad dan resepsi',
      category: 'Perencanaan',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Menyepakati tanggal akad nikah dan resepsi bersama kedua keluarga.',
      deadline: '2026-12-20',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menentukan konsep pernikahan',
      category: 'Konsep & Dekorasi',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Menentukan konsep acara, adat/modern, dan palet warna utama.',
      deadline: '2026-12-21',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menentukan estimasi anggaran total',
      category: 'Anggaran',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Menyusun batas anggaran keseluruhan dan alokasi per kategori.',
      deadline: '2026-12-22',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menentukan target jumlah tamu',
      category: 'Tamu',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Memperkirakan kapasitas undangan dari kedua keluarga dan teman.',
      deadline: '2026-12-24',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Membuat daftar kebutuhan pernikahan',
      category: 'Perencanaan',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Menginventarisasi seluruh pos vendor, perlengkapan, dan administrasi.',
      deadline: '2026-12-26',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melakukan riset venue',
      category: 'Venue',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Mencari dan survei lokasi akad serta resepsi yang sesuai kapasitas dan konsep.',
      deadline: '2026-12-28',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Membandingkan vendor prioritas',
      category: 'Vendor',
      phaseLabel: 'Desember 2026 — Perencanaan awal',
      description: 'Membuat shortlist penawaran untuk venue, catering, dekorasi, dan dokumentasi.',
      deadline: '2026-12-30',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },

    // ── Fase 2: Januari 2027 — Booking vendor utama (7) ─────────
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memesan venue akad dan resepsi',
      category: 'Venue',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Mengamankan tanggal lokasi acara dan menyimpan bukti kontrak venue.',
      deadline: '2027-01-10',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih catering',
      category: 'Catering',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Melakukan food tasting dan menentukan paket hidangan serta gubukan.',
      deadline: '2027-01-14',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih dekorasi',
      category: 'Dekorasi',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Memilih vendor dekorasi pelaminan, akad, dan area tamu.',
      deadline: '2027-01-16',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih fotografer dan videografer',
      category: 'Dokumentasi',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Mengonfirmasi tim foto dan video untuk akad maupun resepsi.',
      deadline: '2027-01-19',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih MUA',
      category: 'MUA',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Memesan jasa rias pengantin dan keluarga.',
      deadline: '2027-01-22',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih busana pengantin',
      category: 'Busana',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Menentukan perancang atau tempat sewa busana akad dan resepsi.',
      deadline: '2027-01-25',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyusun daftar pembayaran dan uang muka vendor',
      category: 'Anggaran',
      phaseLabel: 'Januari 2027 — Booking vendor utama',
      description: 'Mencatat jadwal DP, termin kedua, dan tanggal pelunasan seluruh vendor.',
      deadline: '2027-01-28',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },

    // ── Fase 3: Februari 2027 — Administrasi dan detail (8) ─────
    {
      weddingId,
      eventType: 'wedding',
      title: 'Mengonfirmasi kebutuhan administrasi pernikahan',
      category: 'Administrasi',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Mengecek syarat berkas pernikahan sesuai domisili kedua pihak.',
      deadline: '2027-02-05',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menghubungi KUA atau instansi pencatatan yang sesuai',
      category: 'Administrasi',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Menanyakan jadwal pendaftaran dan prosedur pencatatan nikah.',
      deadline: '2027-02-08',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyiapkan dokumen persyaratan',
      category: 'Administrasi',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Mengumpulkan dokumen identitas, surat pengantar, dan berkas pendukung.',
      deadline: '2027-02-12',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih desain undangan',
      category: 'Undangan',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Menentukan desain undangan digital dan/atau undangan cetak.',
      deadline: '2027-02-15',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memulai daftar tamu',
      category: 'Tamu',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Mengumpulkan daftar nama tamu dari orang tua, kerabat, dan rekan.',
      deadline: '2027-02-18',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memilih cincin pernikahan',
      category: 'Cincin & Seserahan',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Menentukan model, ukuran jari, dan jadwal pemesanan cincin nikah.',
      deadline: '2027-02-21',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyusun kebutuhan keluarga',
      category: 'Perlengkapan',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Mendata kebutuhan busana, rias, dan penginapan keluarga inti.',
      deadline: '2027-02-24',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memeriksa progres pembayaran vendor',
      category: 'Anggaran',
      phaseLabel: 'Februari 2027 — Administrasi dan detail',
      description: 'Mencocokkan realisasi pengeluaran dengan rencana anggaran sementara.',
      deadline: '2027-02-27',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },

    // ── Fase 4: Maret 2027 — Finalisasi konsep (8) ──────────────
    {
      weddingId,
      eventType: 'wedding',
      title: 'Finalisasi seluruh vendor',
      category: 'Vendor',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Memastikan seluruh pos vendor utama dan pendukung sudah terisi.',
      deadline: '2027-03-06',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melakukan fitting busana',
      category: 'Busana',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Fitting pertama busana pengantin dan penyesuaian ukuran.',
      deadline: '2027-03-10',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Finalisasi desain undangan',
      category: 'Undangan',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Memeriksa redaksi nama, waktu, lokasi, dan kesiapan cetak/publikasi.',
      deadline: '2027-03-14',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyusun rundown akad',
      category: 'Rundown',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Menyusun urutan prosesi akad nikah dan pihak yang bertugas.',
      deadline: '2027-03-18',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyusun rundown resepsi',
      category: 'Rundown',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Menyusun susunan acara resepsi dari kirab hingga sesi penutup.',
      deadline: '2027-03-21',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menentukan musik atau hiburan',
      category: 'Hiburan',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Memilih daftar lagu pengiring dan tim MC/musik resepsi.',
      deadline: '2027-03-24',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memastikan konsep dekorasi',
      category: 'Dekorasi',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Finalisasi moodboard bunga, tata letak meja, dan pencahayaan.',
      deadline: '2027-03-26',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memeriksa status dokumen administrasi',
      category: 'Administrasi',
      phaseLabel: 'Maret 2027 — Finalisasi konsep',
      description: 'Memastikan semua berkas telah diserahkan dan terverifikasi.',
      deadline: '2027-03-29',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },

    // ── Fase 5: April 2027 — Persiapan akhir (9) ────────────────
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyebarkan undangan',
      category: 'Undangan',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Mendistribusikan undangan digital dan undangan fisik ke tamu.',
      deadline: '2027-04-04',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Membuka dan memantau RSVP',
      category: 'Tamu',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Mencatat konfirmasi kehadiran tamu secara berkala.',
      deadline: '2027-04-08',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Mengonfirmasi jumlah tamu',
      category: 'Tamu',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Memfinalisasi jumlah tamu hadir untuk kebutuhan catering dan kursi.',
      deadline: '2027-04-12',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melakukan technical meeting dengan vendor',
      category: 'Vendor',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Koordinasi teknis alur acara dan loading bersama seluruh vendor.',
      deadline: '2027-04-15',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyelesaikan pembayaran sesuai kontrak',
      category: 'Anggaran',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Melakukan pembayaran termin menjelang hari-H dan menyimpan bukti transfer.',
      deadline: '2027-04-18',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyiapkan transportasi keluarga',
      category: 'Transportasi',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Mengatur kendaraan dan koordinasi keberangkatan keluarga inti.',
      deadline: '2027-04-21',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Saya',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyiapkan perlengkapan akad',
      category: 'Perlengkapan',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Memastikan mahar, mas kawin, kotak cincin, dan perlengkapan akad siap.',
      deadline: '2027-04-24',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Menyiapkan perlengkapan resepsi',
      category: 'Perlengkapan',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Menyiapkan buku tamu, souvenir, signage, dan perlengkapan pendukung.',
      deadline: '2027-04-26',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Membuat daftar kontak penting hari-H',
      category: 'Rundown',
      phaseLabel: 'April 2027 — Persiapan akhir',
      description: 'Menghimpun nomor darurat keluarga, koordinator acara, dan PIC setiap vendor.',
      deadline: '2027-04-29',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },

    // ── Fase 6: Mei 2027 — Bulan pernikahan (8) ─────────────────
    {
      weddingId,
      eventType: 'wedding',
      title: 'Konfirmasi akhir seluruh vendor',
      category: 'Vendor',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Pengecekan final waktu kedatangan dan kelengkapan kru semua vendor.',
      deadline: '2027-05-05',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memastikan busana dan perlengkapan siap',
      category: 'Busana',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Pengambilan atau pengantaran busana pengantin dan keluarga.',
      deadline: '2027-05-10',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Pasangan',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memastikan cincin dan dokumen tersedia',
      category: 'Administrasi',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Memeriksa ulang cincin nikah, mahar, dan dokumen penting hari-H.',
      deadline: '2027-05-15',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Memastikan rundown dibagikan kepada pihak terkait',
      category: 'Rundown',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Membagikan rundown final kepada keluarga, MC, dan seluruh vendor.',
      deadline: '2027-05-18',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melakukan pengecekan lokasi',
      category: 'Venue',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Meninjau kesiapan venue, tata letak ruangan, dan fasilitas pendukung.',
      deadline: '2027-05-22',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melaksanakan akad',
      category: 'Hari Acara',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Pelaksanaan prosesi akad nikah.',
      deadline: akadTarget || '2027-05-29',
      isDateTbd: !akadTarget,
      deadlineDisplay: akadTarget ? undefined : 'Mei 2027, tanggal belum ditentukan',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melaksanakan resepsi',
      category: 'Hari Acara',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Pelaksanaan acara resepsi pernikahan.',
      deadline: receptionTarget || '2027-05-30',
      isDateTbd: !receptionTarget,
      deadlineDisplay: receptionTarget ? undefined : 'Mei 2027, tanggal belum ditentukan',
      priority: 'Tinggi',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
    {
      weddingId,
      eventType: 'wedding',
      title: 'Melakukan pelunasan dan evaluasi akhir',
      category: 'Anggaran',
      phaseLabel: 'Mei 2027 — Bulan pernikahan',
      description: 'Menyelesaikan administrasi akhir vendor dan mencatat seluruh realisasi biaya.',
      deadline: '2027-05-31',
      priority: 'Sedang',
      status: 'Belum dimulai',
      assignedPerson: 'Bersama',
      reminderEnabled: false,
      notes: '',
    },
  ];
}

export function createInitialBudgetItems(weddingId: string): BudgetItem[] {
  const now = new Date().toISOString();
  const engagementItems: BudgetItem[] = ENGAGEMENT_BUDGET_CATEGORIES.map((category, idx) => ({
    id: `bud-eng-${idx + 1}`,
    weddingId,
    eventType: 'engagement',
    name: category,
    category,
    plannedAmount: 0,
    actualAmount: 0,
    paymentStatus: 'Unpaid',
    notes: '',
    createdAt: now,
    updatedAt: now,
  }));

  const weddingItems: BudgetItem[] = WEDDING_BUDGET_CATEGORIES.map((category, idx) => ({
    id: `bud-wed-${idx + 1}`,
    weddingId,
    eventType: 'wedding',
    name: category,
    category,
    plannedAmount: 0,
    actualAmount: 0,
    paymentStatus: 'Unpaid',
    notes: '',
    createdAt: now,
    updatedAt: now,
  }));

  return [...engagementItems, ...weddingItems];
}

export function createInitialMilestones(
  weddingId: string,
  engagementDate?: string,
  weddingDate?: string,
): Milestone[] {
  const now = new Date().toISOString();
  return [
    {
      id: `ms-${crypto.randomUUID().slice(0, 8)}`,
      weddingId,
      title: 'Persiapan Lamaran',
      description: 'Menentukan tanggal, konsep, lokasi, dekorasi, seserahan, dan konsumsi lamaran.',
      date: undefined,
      targetLabel: 'Desember 2026 – Januari 2027',
      phase: 'engagement_planning',
      eventType: 'engagement',
      status: 'In Progress',
      isCustom: false,
      orderIndex: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `ms-${crypto.randomUUID().slice(0, 8)}`,
      weddingId,
      title: 'Hari Lamaran',
      description: 'Acara lamaran bersama keluarga kedua belah pihak.',
      date: engagementDate || undefined,
      targetLabel: engagementDate ? undefined : 'Januari 2027 · Menunggu tanggal ditentukan',
      phase: 'engagement_day',
      eventType: 'engagement',
      status: 'Upcoming',
      isCustom: false,
      orderIndex: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `ms-${crypto.randomUUID().slice(0, 8)}`,
      weddingId,
      title: 'Persiapan Pernikahan',
      description: 'Perencanaan awal, booking vendor utama, administrasi, finalisasi konsep, dan persiapan akhir.',
      date: undefined,
      targetLabel: 'Desember 2026 – April 2027',
      phase: 'wedding_planning',
      eventType: 'wedding',
      status: 'In Progress',
      isCustom: false,
      orderIndex: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `ms-${crypto.randomUUID().slice(0, 8)}`,
      weddingId,
      title: 'Hari Pernikahan',
      description: 'Persiapan akad dan resepsi pernikahan.',
      date: weddingDate || undefined,
      targetLabel: weddingDate ? undefined : 'Mei 2027 · Menunggu tanggal ditentukan',
      phase: 'wedding_day',
      eventType: 'wedding',
      status: 'Upcoming',
      isCustom: false,
      orderIndex: 4,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createInitialSeed(): DatabaseState {
  const now = new Date().toISOString();
  const userId = 'user-personal-2027';
  const weddingId = 'wedding-personal-2027';
  const { hash, salt } = hashPassword('serasi2027');

  const ownerUser: StoredUser = {
    id: userId,
    email: 'gagatkurniawan21@gmail.com',
    fullName: 'Saya',
    avatarUrl: '/src/assets/images/wedding_hero_couple_1797486616842.jpg',
    themePreference: 'sage',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    updatedAt: now,
  };

  const personalWedding: Wedding = {
    id: weddingId,
    ownerId: userId,
    brideName: 'Pasangan',
    groomName: 'Saya',
    couplePhoto: '/src/assets/images/wedding_hero_couple_1797486616842.jpg',
    engagementName: 'Lamaran Kami',
    engagementTargetMonth: 'Januari 2027',
    engagementStatus: 'Persiapan',
    engagementDate: '',
    engagementStartTime: '',
    engagementEndTime: '',
    engagementVenue: '',
    engagementAddress: '',
    engagementTheme: '',
    engagementDressCode: '',
    engagementExpectedGuests: 0,
    engagementGroomGuests: 0,
    engagementBrideGuests: 0,
    engagementNotes: 'Acara lamaran bersama keluarga kedua belah pihak.',
    estimatedEngagementBudget: 0,
    weddingName: 'Hari Pernikahan Kami',
    weddingTargetMonth: 'Mei 2027',
    weddingStatus: 'Persiapan',
    weddingDate: '',
    akadDate: '',
    receptionDate: '',
    akadLocation: '',
    receptionLocation: '',
    estimatedGuestCount: 0,
    weddingTheme: '',
    weddingDressCode: '',
    weddingNotes: 'Persiapan akad dan resepsi pernikahan.',
    weddingColorPalette: ['#F8F6F1', '#EAE3D8', '#9AA895', '#5C6D57'],
    estimatedTotalBudget: 0,
    currency: 'IDR',
    onboardingCompleted: true,
    createdAt: now,
    updatedAt: now,
  };

  const members: WeddingMember[] = [
    {
      id: 'member-owner-1',
      weddingId,
      userId,
      email: 'gagatkurniawan21@gmail.com',
      name: 'Saya',
      role: 'Owner',
      relationLabel: 'Pengelola Utama',
      status: 'Active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'member-partner-1',
      weddingId,
      email: 'pasangan@serasi.id',
      name: 'Pasangan',
      role: 'Partner',
      relationLabel: 'Pasangan',
      status: 'Invited',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const milestones = createInitialMilestones(weddingId);
  const budgets = createInitialBudgetItems(weddingId);

  const engTasksRaw = createEngagementChecklistTemplate(weddingId);
  const wedTasksRaw = createChecklistTemplateTasks(weddingId);
  const tasks: TaskItem[] = [
    ...engTasksRaw.map((t, idx) => ({
      ...t,
      id: `task-eng-${idx + 1}`,
      createdAt: now,
      updatedAt: now,
    })),
    ...wedTasksRaw.map((t, idx) => ({
      ...t,
      id: `task-wed-${idx + 1}`,
      createdAt: now,
      updatedAt: now,
    })),
  ];

  return {
    seedVersion: CURRENT_SEED_VERSION,
    users: [ownerUser],
    weddings: [personalWedding],
    weddingMembers: members,
    milestones,
    tasks,
    budgets,
    expenses: [],
    inspirations: [],
    vendors: [],
    comparisons: [],
    guests: [],
    items: [],
    documents: [],
    events: [],
    activities: [],
  };
}

function migrateDatabase(state: DatabaseState): DatabaseState {
  // Replace legacy demo seed automatically if upgrading to seedVersion 2
  if (
    state.seedVersion !== CURRENT_SEED_VERSION &&
    state.weddings.some((w) => w.id === 'wedding-alya-rama')
  ) {
    return createInitialSeed();
  }

  state.seedVersion = CURRENT_SEED_VERSION;
  if (!state.milestones) state.milestones = [];

  for (const w of state.weddings) {
    if (w.engagementTargetMonth === undefined) w.engagementTargetMonth = 'Januari 2027';
    if (w.engagementStatus === undefined) w.engagementStatus = 'Persiapan';
    if (w.weddingTargetMonth === undefined) w.weddingTargetMonth = 'Mei 2027';
    if (w.weddingStatus === undefined) w.weddingStatus = 'Persiapan';
    if (w.estimatedEngagementBudget === undefined) w.estimatedEngagementBudget = 0;
    if (w.engagementDate === undefined) w.engagementDate = '';
    if (w.weddingDate === undefined) w.weddingDate = '';
    if (!state.milestones.some((m) => m.weddingId === w.id)) {
      state.milestones.push(...createInitialMilestones(w.id, w.engagementDate, w.weddingDate));
    }
  }

  return state;
}

let cachedState: DatabaseState | null = null;
let lastSupabaseSyncAt = 0;
let refreshInFlight: Promise<void> | null = null;

export async function initDatabase(): Promise<DatabaseState> {
  if (isSupabaseConfigured()) {
    try {
      const supaState = await loadStateFromSupabase();
      if (supaState) {
        cachedState = migrateDatabase(supaState);
        saveLocalMirror(cachedState);
        lastSupabaseSyncAt = Date.now();
        console.log('Loaded workspace state from Supabase');
        return cachedState;
      }
      const seeded = createInitialSeed();
      cachedState = seeded;
      saveLocalMirror(seeded);
      await enqueueSupabaseSync(seeded);
      lastSupabaseSyncAt = Date.now();
      console.log('Seeded initial workspace state into Supabase');
      return seeded;
    } catch (err) {
      console.error('Supabase init fallback to local store:', err);
    }
  }
  return loadDatabase();
}

export async function refreshDatabaseFromSupabaseIfStale(maxAgeMs = 1500): Promise<void> {
  if (!isSupabaseConfigured()) return;
  if (Date.now() - lastSupabaseSyncAt < maxAgeMs) return;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    await flushSupabaseSync();
    const fresh = await loadStateFromSupabase();
    if (fresh) {
      cachedState = migrateDatabase(fresh);
      saveLocalMirror(cachedState);
    }
    lastSupabaseSyncAt = Date.now();
  })()
    .catch((err) => {
      console.error('Supabase refresh error:', err);
    })
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
}

function saveLocalMirror(state: DatabaseState): void {
  ensureDataDirs();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function loadDatabase(): DatabaseState {
  if (cachedState) return cachedState;
  ensureDataDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      cachedState = migrateDatabase(JSON.parse(raw) as DatabaseState);
      saveLocalMirror(cachedState);
      return cachedState;
    } catch (err) {
      console.error('Failed to read existing wedding DB file, reinitializing:', err);
    }
  }
  cachedState = createInitialSeed();
  saveLocalMirror(cachedState);
  return cachedState;
}

export function saveDatabase(state: DatabaseState): void {
  cachedState = state;
  saveLocalMirror(state);
  if (isSupabaseConfigured()) {
    lastSupabaseSyncAt = Date.now();
    void enqueueSupabaseSync(state);
  }
}

export function logActivity(
  state: DatabaseState,
  weddingId: string,
  type: ActivityEntry['type'],
  title: string,
  detail: string,
  eventType: ActivityEntry['eventType'] = 'journey',
): void {
  state.activities.unshift({
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    weddingId,
    eventType,
    type,
    title,
    detail,
    timestamp: new Date().toISOString(),
  });
  const forWedding = state.activities.filter((a) => a.weddingId === weddingId).slice(0, 60);
  const others = state.activities.filter((a) => a.weddingId !== weddingId);
  state.activities = [...forWedding, ...others];
}
