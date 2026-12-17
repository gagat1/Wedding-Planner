import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createChecklistTemplateTasks,
  createDocumentTemplate,
  createMaharSeserahanTemplate,
  createEngagementChecklistTemplate,
  createInitialBudgetItems,
  createInitialMilestones,
  hashPassword,
  initDatabase,
  loadDatabase,
  logActivity,
  offsetFromBaseDate,
  saveDatabase,
  UPLOADS_DIR,
  verifyPassword,
  type DatabaseState,
  type StoredUser,
} from './server/store.ts';
import { getSupabaseConfigIssue, isSupabaseConfigured, uploadToSupabaseStorage } from './server/supabase.ts';
import {
  daysUntilJakarta,
  daysUntilJakartaNullable,
  todayJakartaISO,
} from './src/lib/formatters.ts';
import type {
  BudgetItem,
  DashboardSummary,
  EventScope,
  ExpenseItem,
  Guest,
  Inspiration,
  InspirationEventScope,
  MaharSeserahanItem,
  Milestone,
  RundownEvent,
  TaskItem,
  UpcomingPaymentItem,
  UserProfile,
  Vendor,
  VendorComparison,
  VendorEventAssociation,
  Wedding,
  WeddingDocument,
  WeddingMember,
} from './src/types/wedding.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = resolveSessionSecret();

/**
 * Session tokens must verify on every Vercel serverless instance, not only on
 * the one that issued them. A per-process random secret breaks that: each cold
 * start gets a different key, so tokens from another instance look forged and
 * requests fail with "Sesi telah berakhir". Resolve a secret that is stable
 * across instances instead.
 */
function resolveSessionSecret(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;

  // Derive a dedicated signing key from the Supabase service key, which every
  // instance of a Supabase-backed deployment already shares. HMAC keeps the
  // service key itself out of the token signature.
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (supabaseKey) {
    return crypto.createHmac('sha256', supabaseKey).update('serasi-session-secret-v1').digest('hex');
  }

  if (process.env.VERCEL) {
    console.warn(
      'SESSION_SECRET is not set: session tokens will not survive across serverless instances. ' +
        'Set SESSION_SECRET (or SUPABASE_SERVICE_ROLE_KEY) in the Vercel project settings.',
    );
  }
  return crypto.randomBytes(32).toString('hex');
}

interface SessionPayload {
  userId: string;
  email: string;
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    themePreference: u.themePreference,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function sanitizeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/uploads/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function normalizeEventScope(raw: unknown, fallback: EventScope = 'wedding'): EventScope {
  return raw === 'engagement' ? 'engagement' : raw === 'wedding' ? 'wedding' : fallback;
}

function normalizeVendorAssociation(raw: unknown, fallback: VendorEventAssociation = 'wedding'): VendorEventAssociation {
  return raw === 'engagement' || raw === 'wedding' || raw === 'both' ? raw : fallback;
}

function normalizeInspirationScopes(raw: unknown): InspirationEventScope[] {
  if (!Array.isArray(raw)) return ['wedding'];
  const valid = raw.filter(
    (item): item is InspirationEventScope => item === 'engagement' || item === 'wedding' || item === 'general',
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : ['wedding'];
}

function normalizeMemberRole(raw: unknown): WeddingMember['role'] {
  if (raw === 'Owner' || raw === 'Partner' || raw === 'Viewer') return raw;
  if (raw === 'Bride') return 'Owner';
  if (raw === 'Groom' || raw === 'Planner') return 'Partner';
  return 'Viewer';
}

function syncBudgetWithPaidExpenses(db: DatabaseState, wid: string, budget: BudgetItem, now: string): void {
  const paidSum = db.expenses
    .filter((e) => {
      if (e.weddingId !== wid || !e.isPaid) return false;
      if (e.budgetId) return e.budgetId === budget.id;
      return e.category === budget.category && (e.eventType || 'wedding') === (budget.eventType || 'wedding');
    })
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  budget.actualAmount = paidSum;
  budget.paymentStatus =
    paidSum >= budget.plannedAmount && budget.plannedAmount > 0
      ? 'Paid'
      : paidSum > 0
        ? 'Partial'
        : 'Unpaid';
  budget.updatedAt = now;
}

function findUserWedding(state: DatabaseState, user: StoredUser): Wedding | undefined {
  const owned = state.weddings.find((w) => w.ownerId === user.id);
  if (owned) return owned;
  const membership = state.weddingMembers.find(
    (m) => m.userId === user.id || m.email.toLowerCase() === user.email.toLowerCase(),
  );
  if (!membership) return undefined;
  return state.weddings.find((w) => w.id === membership.weddingId);
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  wedding?: Wedding;
}

function resolveDefaultWorkspaceUser(db: DatabaseState): StoredUser | undefined {
  const ownerEmail = process.env.WORKSPACE_OWNER_EMAIL?.trim().toLowerCase();
  return (
    (ownerEmail ? db.users.find((u) => u.email.toLowerCase() === ownerEmail) : undefined) ??
    db.users.find((u) => u.id === 'user-personal-2027') ??
    db.users[0]
  );
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const db = loadDatabase();
  const header = req.headers.authorization;
  let user: StoredUser | undefined;

  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    const payload = verifyToken(token);
    if (payload) {
      user = db.users.find((u) => u.id === payload.userId);
    }
  }

  // Single-user personal workspace: the client signs in through /api/auth/demo
  // without credentials, so a missing or stale token falls back to the same
  // workspace owner instead of failing the request.
  if (!user) {
    user = resolveDefaultWorkspaceUser(db);
  }

  if (!user) {
    res.status(404).json({ error: 'Akun workspace belum tersedia.' });
    return;
  }

  const wedding = findUserWedding(db, user);
  if (!wedding) {
    res.status(404).json({ error: 'Data perjalanan pasangan tidak ditemukan.' });
    return;
  }

  req.authUser = user;
  req.wedding = wedding;
  next();
}

let apiAppPromise: Promise<express.Express> | null = null;

export async function createApiApp(): Promise<express.Express> {
  if (apiAppPromise) return apiAppPromise;

  apiAppPromise = (async () => {
    await initDatabase();
    const app = express();
    app.use((req, _res, next) => {
      if (req.body !== undefined && !('_body' in req)) {
        (req as Request & { _body?: boolean })._body = true;
      }
      next();
    });
    app.use(express.json({ limit: '12mb' }));

    app.get('/api/health', (_req, res) => {
      res.json({
        ok: true,
        storage: isSupabaseConfigured() ? 'supabase' : 'local',
        supabaseIssue: getSupabaseConfigIssue(),
        runtime: process.env.VERCEL ? 'vercel' : 'node',
      });
    });

  // ── AUTH & SESSION ROUTES ────────────────────────────────────
  app.post('/api/auth/register', (req, res) => {
    const { email, password, fullName } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@') || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Masukkan email yang valid dan kata sandi minimal 6 karakter.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = loadDatabase();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Email ini sudah terdaftar. Silakan masuk.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = `user-${crypto.randomUUID()}`;
    const weddingId = `wed-${crypto.randomUUID()}`;
    const { hash, salt } = hashPassword(password);
    const displayName = typeof fullName === 'string' && fullName.trim() ? fullName.trim() : cleanEmail.split('@')[0];

    const newUser: StoredUser = {
      id: userId,
      email: cleanEmail,
      fullName: displayName,
      themePreference: 'sage',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    };

    const newWedding: Wedding = {
      id: weddingId,
      ownerId: userId,
      brideName: 'Pasangan',
      groomName: displayName,
      engagementName: 'Lamaran Kami',
      engagementTargetMonth: 'Januari 2027',
      engagementStatus: 'Persiapan',
      engagementDate: '',
      engagementNotes: 'Acara lamaran bersama keluarga kedua belah pihak.',
      estimatedEngagementBudget: 0,
      weddingName: 'Hari Pernikahan Kami',
      weddingTargetMonth: 'Mei 2027',
      weddingStatus: 'Persiapan',
      weddingDate: '',
      akadDate: '',
      receptionDate: '',
      weddingNotes: 'Persiapan akad dan resepsi pernikahan.',
      estimatedGuestCount: 0,
      weddingTheme: '',
      weddingColorPalette: ['#F8F6F1', '#EAE3D8', '#9AA895', '#5C6D57'],
      estimatedTotalBudget: 0,
      currency: 'IDR',
      onboardingCompleted: true,
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(newUser);
    db.weddings.push(newWedding);
    db.weddingMembers.push({
      id: `mem-${crypto.randomUUID()}`,
      weddingId,
      userId,
      email: cleanEmail,
      name: displayName,
      role: 'Owner',
      relationLabel: 'Pengelola Utama',
      status: 'Active',
      createdAt: now,
      updatedAt: now,
    });
    db.milestones.push(...createInitialMilestones(weddingId));
    db.budgets.push(...createInitialBudgetItems(weddingId));
    const engTasks = createEngagementChecklistTemplate(weddingId);
    const wedTasks = createChecklistTemplateTasks(weddingId);
    for (const [idx, item] of [...engTasks, ...wedTasks].entries()) {
      db.tasks.push({
        ...item,
        id: `task-${crypto.randomUUID().slice(0, 8)}-${idx}`,
        createdAt: now,
        updatedAt: now,
      });
    }

    saveDatabase(db);
    const token = signToken({ userId, email: cleanEmail, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    res.status(201).json({ token, user: toPublicUser(newUser), wedding: newWedding });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = loadDatabase();
    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Email atau kata sandi salah.' });
      return;
    }
    const wedding = findUserWedding(db, user);
    if (!wedding) {
      res.status(404).json({ error: 'Profil perjalanan pasangan belum tersedia.' });
      return;
    }
    const token = signToken({ userId: user.id, email: user.email, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    res.json({ token, user: toPublicUser(user), wedding });
  });

  app.post('/api/auth/demo', (_req, res) => {
    const db = loadDatabase();
    const user = resolveDefaultWorkspaceUser(db);
    if (!user) {
      res.status(404).json({ error: 'Workspace user not found.' });
      return;
    }
    const wedding = findUserWedding(db, user);
    if (!wedding) {
      res.status(404).json({ error: 'Workspace wedding not found.' });
      return;
    }
    const token = signToken({ userId: user.id, email: user.email, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    res.json({ token, user: toPublicUser(user), wedding });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = loadDatabase();
    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      res.status(404).json({ error: 'Email tidak terdaftar pada sistem kami.' });
      return;
    }
    const code = String(crypto.randomInt(100000, 999999));
    user.resetCode = code;
    user.resetExpiresAt = Date.now() + 15 * 60 * 1000;
    saveDatabase(db);
    res.json({
      message: 'Kode verifikasi pemulihan kata sandi telah dibuat.',
      previewCode: code,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const { email, code, newPassword } = req.body ?? {};
    if (typeof email !== 'string' || typeof code !== 'string' || typeof newPassword !== 'string' || newPassword.length < 6) {
      res.status(400).json({ error: 'Email, kode verifikasi, dan kata sandi baru (min. 6 karakter) wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || !user.resetCode || user.resetCode !== code.trim() || !user.resetExpiresAt || Date.now() > user.resetExpiresAt) {
      res.status(400).json({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.resetCode = undefined;
    user.resetExpiresAt = undefined;
    user.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ message: 'Kata sandi berhasil diperbarui. Silakan masuk.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const members = db.weddingMembers.filter((m) => m.weddingId === req.wedding!.id);
    res.json({
      user: toPublicUser(req.authUser!),
      wedding: req.wedding,
      members,
    });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const { fullName, avatarUrl, themePreference } = req.body ?? {};
    if (typeof fullName === 'string' && fullName.trim()) {
      user.fullName = fullName.trim();
    }
    if (avatarUrl !== undefined) {
      user.avatarUrl = sanitizeHttpUrl(avatarUrl);
    }
    if (themePreference === 'sage' || themePreference === 'champagne' || themePreference === 'olive') {
      user.themePreference = themePreference;
    }
    user.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ user: toPublicUser(user) });
  });

  // ── SECURE FILE UPLOADS ──────────────────────────────────────
  app.post('/api/uploads', requireAuth, async (req: AuthedRequest, res) => {
    const { fileName, mimeType, base64Data } = req.body ?? {};
    const mimeToExt: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'application/pdf': 'pdf',
    };
    const normalizedMime = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
    const ext = mimeToExt[normalizedMime];
    if (!ext || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'Format file tidak didukung. Gunakan JPG, PNG, WEBP, atau PDF.' });
      return;
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran file maksimal 8 MB.' });
      return;
    }
    const safeFileName = `${crypto.randomUUID()}.${ext}`;
    const displayFileName =
      typeof fileName === 'string' && fileName.trim() ? fileName.trim() : safeFileName;

    if (isSupabaseConfigured()) {
      try {
        const publicUrl = await uploadToSupabaseStorage(safeFileName, buffer, normalizedMime);
        if (publicUrl) {
          res.status(201).json({ url: publicUrl, fileName: displayFileName });
          return;
        }
      } catch (err) {
        console.error('Supabase Storage upload error, falling back to local:', err);
      }
    }

    const targetPath = path.resolve(UPLOADS_DIR, safeFileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({
      url: `/api/uploads/${safeFileName}`,
      fileName: displayFileName,
    });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const { filename } = req.params;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif|pdf)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.sendFile(resolved);
  });

  // ── COUPLE JOURNEY PROFILE & COLLABORATORS ───────────────────
  app.get('/api/wedding', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const members = db.weddingMembers.filter((m) => m.weddingId === req.wedding!.id);
    res.json({ wedding: req.wedding, members });
  });

  app.put('/api/wedding', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wedding = db.weddings.find((w) => w.id === req.wedding!.id)!;
    const body = req.body ?? {};

    if (typeof body.brideName === 'string' && body.brideName.trim()) wedding.brideName = body.brideName.trim();
    if (typeof body.groomName === 'string' && body.groomName.trim()) wedding.groomName = body.groomName.trim();
    if (body.couplePhoto !== undefined) wedding.couplePhoto = sanitizeHttpUrl(body.couplePhoto);

    // Engagement fields
    if (body.engagementName !== undefined) wedding.engagementName = String(body.engagementName || '').trim();
    if (body.engagementTargetMonth !== undefined) {
      wedding.engagementTargetMonth = String(body.engagementTargetMonth || '').trim() || 'Januari 2027';
    }
    if (body.engagementStatus !== undefined) {
      wedding.engagementStatus = String(body.engagementStatus || '').trim() || 'Persiapan';
    }
    if (body.engagementDate !== undefined) wedding.engagementDate = String(body.engagementDate || '').trim();
    if (body.engagementStartTime !== undefined) wedding.engagementStartTime = String(body.engagementStartTime || '').trim();
    if (body.engagementEndTime !== undefined) wedding.engagementEndTime = String(body.engagementEndTime || '').trim();
    if (body.engagementVenue !== undefined) wedding.engagementVenue = String(body.engagementVenue || '').trim();
    if (body.engagementAddress !== undefined) wedding.engagementAddress = String(body.engagementAddress || '').trim();
    if (body.engagementEventType !== undefined) wedding.engagementEventType = body.engagementEventType || undefined;
    if (body.engagementTheme !== undefined) wedding.engagementTheme = String(body.engagementTheme || '').trim();
    if (body.engagementDressCode !== undefined) wedding.engagementDressCode = String(body.engagementDressCode || '').trim();
    if (body.engagementExpectedGuests !== undefined) {
      wedding.engagementExpectedGuests = Math.max(0, Number(body.engagementExpectedGuests) || 0);
    }
    if (body.engagementGroomGuests !== undefined) {
      wedding.engagementGroomGuests = Math.max(0, Number(body.engagementGroomGuests) || 0);
    }
    if (body.engagementBrideGuests !== undefined) {
      wedding.engagementBrideGuests = Math.max(0, Number(body.engagementBrideGuests) || 0);
    }
    if (body.engagementNotes !== undefined) wedding.engagementNotes = String(body.engagementNotes || '').trim();
    if (body.estimatedEngagementBudget !== undefined) {
      wedding.estimatedEngagementBudget = Math.max(0, Number(body.estimatedEngagementBudget) || 0);
    }

    // Wedding fields
    if (body.weddingName !== undefined) wedding.weddingName = String(body.weddingName || '').trim();
    if (body.weddingTargetMonth !== undefined) {
      wedding.weddingTargetMonth = String(body.weddingTargetMonth || '').trim() || 'Mei 2027';
    }
    if (body.weddingStatus !== undefined) {
      wedding.weddingStatus = String(body.weddingStatus || '').trim() || 'Persiapan';
    }
    if (body.weddingDate !== undefined) wedding.weddingDate = String(body.weddingDate || '').trim();
    if (body.akadDate !== undefined) wedding.akadDate = String(body.akadDate || '').trim();
    if (body.receptionDate !== undefined) wedding.receptionDate = String(body.receptionDate || '').trim();
    if (body.akadLocation !== undefined) wedding.akadLocation = String(body.akadLocation || '').trim();
    if (body.receptionLocation !== undefined) wedding.receptionLocation = String(body.receptionLocation || '').trim();
    if (body.estimatedGuestCount !== undefined) wedding.estimatedGuestCount = Math.max(0, Number(body.estimatedGuestCount) || 0);
    if (body.weddingTheme !== undefined) wedding.weddingTheme = String(body.weddingTheme || '').trim();
    if (body.weddingDressCode !== undefined) wedding.weddingDressCode = String(body.weddingDressCode || '').trim();
    if (body.weddingNotes !== undefined) wedding.weddingNotes = String(body.weddingNotes || '').trim();
    if (Array.isArray(body.weddingColorPalette)) {
      wedding.weddingColorPalette = body.weddingColorPalette.map((c: unknown) => String(c)).slice(0, 6);
    }
    if (body.estimatedTotalBudget !== undefined) {
      wedding.estimatedTotalBudget = Math.max(0, Number(body.estimatedTotalBudget) || 0);
    }
    if (typeof body.onboardingCompleted === 'boolean') wedding.onboardingCompleted = body.onboardingCompleted;

    const now = new Date().toISOString();
    wedding.updatedAt = now;

    // Sync milestone dates and labels for engagement day and wedding day
    for (const ms of db.milestones) {
      if (ms.weddingId !== wedding.id || ms.isCustom) continue;
      if (ms.phase === 'engagement_day') {
        ms.date = wedding.engagementDate || undefined;
        ms.targetLabel = wedding.engagementDate
          ? undefined
          : `${wedding.engagementTargetMonth || 'Januari 2027'} · Menunggu tanggal ditentukan`;
        ms.updatedAt = now;
      } else if (ms.phase === 'wedding_day') {
        const wDate = wedding.weddingDate || wedding.akadDate || wedding.receptionDate || '';
        ms.date = wDate || undefined;
        ms.targetLabel = wDate
          ? undefined
          : `${wedding.weddingTargetMonth || 'Mei 2027'} · Menunggu tanggal ditentukan`;
        ms.updatedAt = now;
      }
    }

    // Sync TBD event execution tasks if real event dates are assigned or cleared
    const engDayTask = db.tasks.find(
      (t) => t.weddingId === wedding.id && t.eventType === 'engagement' && t.title === 'Melaksanakan acara lamaran',
    );
    if (engDayTask) {
      if (wedding.engagementDate) {
        engDayTask.deadline = wedding.engagementDate;
        engDayTask.isDateTbd = false;
        engDayTask.deadlineDisplay = undefined;
      } else {
        engDayTask.deadline = '2027-01-31';
        engDayTask.isDateTbd = true;
        engDayTask.deadlineDisplay = `${wedding.engagementTargetMonth || 'Januari 2027'}, tanggal belum ditentukan`;
      }
      engDayTask.updatedAt = now;
    }

    const akadTask = db.tasks.find(
      (t) => t.weddingId === wedding.id && t.eventType === 'wedding' && t.title === 'Melaksanakan akad',
    );
    if (akadTask) {
      const targetAkad = wedding.akadDate || wedding.weddingDate || '';
      if (targetAkad) {
        akadTask.deadline = targetAkad;
        akadTask.isDateTbd = false;
        akadTask.deadlineDisplay = undefined;
      } else {
        akadTask.deadline = '2027-05-29';
        akadTask.isDateTbd = true;
        akadTask.deadlineDisplay = `${wedding.weddingTargetMonth || 'Mei 2027'}, tanggal belum ditentukan`;
      }
      akadTask.updatedAt = now;
    }

    const resepsiTask = db.tasks.find(
      (t) => t.weddingId === wedding.id && t.eventType === 'wedding' && t.title === 'Melaksanakan resepsi',
    );
    if (resepsiTask) {
      const targetResepsi = wedding.receptionDate || wedding.weddingDate || '';
      if (targetResepsi) {
        resepsiTask.deadline = targetResepsi;
        resepsiTask.isDateTbd = false;
        resepsiTask.deadlineDisplay = undefined;
      } else {
        resepsiTask.deadline = '2027-05-30';
        resepsiTask.isDateTbd = true;
        resepsiTask.deadlineDisplay = `${wedding.weddingTargetMonth || 'Mei 2027'}, tanggal belum ditentukan`;
      }
      resepsiTask.updatedAt = now;
    }

    saveDatabase(db);
    res.json({ wedding });
  });

  app.post('/api/wedding/members', requireAuth, (req: AuthedRequest, res) => {
    const { name, email, role, relationLabel } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Nama dan email anggota wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const cleanEmail = email.trim().toLowerCase();
    const existingUser = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    const member: WeddingMember = {
      id: `mem-${crypto.randomUUID()}`,
      weddingId: req.wedding!.id,
      userId: existingUser?.id,
      email: cleanEmail,
      name: name.trim(),
      role: normalizeMemberRole(role),
      relationLabel: relationLabel ? String(relationLabel).trim() : undefined,
      status: existingUser ? 'Active' : 'Invited',
      createdAt: now,
      updatedAt: now,
    };
    db.weddingMembers.push(member);
    logActivity(db, req.wedding!.id, 'milestone', member.name, `Kolaborator ${member.role} ditambahkan`, 'journey');
    saveDatabase(db);
    res.status(201).json({ member });
  });

  app.put('/api/wedding/members/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const member = db.weddingMembers.find((m) => m.id === req.params.id && m.weddingId === req.wedding!.id);
    if (!member) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (typeof b.name === 'string' && b.name.trim()) member.name = b.name.trim();
    if (b.role) member.role = normalizeMemberRole(b.role);
    if (b.relationLabel !== undefined) member.relationLabel = String(b.relationLabel || '').trim() || undefined;
    member.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ member });
  });

  app.delete('/api/wedding/members/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.weddingMembers.findIndex((m) => m.id === req.params.id && m.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    if (db.weddingMembers[idx].userId === req.wedding!.ownerId) {
      res.status(400).json({ error: 'Pemilik utama tidak dapat dihapus.' });
      return;
    }
    db.weddingMembers.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── DASHBOARD LIVE AGGREGATION ───────────────────────────────
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const todayISO = todayJakartaISO();
    const sevenDaysISO = offsetFromBaseDate(todayISO, -7);

    const tasks = db.tasks.filter((t) => t.weddingId === wid);
    const activeTasks = tasks;
    const isTaskDone = (t: TaskItem) => t.status === 'Selesai';
    const completedTasks = activeTasks.filter(isTaskDone);
    const pendingTasks = activeTasks.filter((t) => !isTaskDone(t));
    const overdueTasks = pendingTasks
      .filter((t) => !t.isDateTbd && Boolean(t.deadline) && t.deadline < todayISO)
      .sort((a, b) => (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99'));

    const nearDeadline = pendingTasks
      .filter((t) => !t.isDateTbd && Boolean(t.deadline) && t.deadline >= todayISO && t.deadline <= sevenDaysISO)
      .sort((a, b) => (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99'))
      .slice(0, 8);

    const engActive = activeTasks.filter((t) => (t.eventType || 'wedding') === 'engagement');
    const engCompleted = engActive.filter(isTaskDone);
    const wedActive = activeTasks.filter((t) => (t.eventType || 'wedding') === 'wedding');
    const wedCompleted = wedActive.filter(isTaskDone);

    const upcoming = [...pendingTasks]
      .sort((a, b) => {
        const tbdDiff = (a.isDateTbd ? 1 : 0) - (b.isDateTbd ? 1 : 0);
        if (tbdDiff !== 0) return tbdDiff;
        return (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99');
      })
      .slice(0, 6);

    const budgets = db.budgets.filter((b) => b.weddingId === wid);
    const expenses = db.expenses.filter((e) => e.weddingId === wid);

    const engBudgets = budgets.filter((b) => (b.eventType || 'wedding') === 'engagement');
    const wedBudgets = budgets.filter((b) => (b.eventType || 'wedding') === 'wedding');
    const engExpenses = expenses.filter((e) => (e.eventType || 'wedding') === 'engagement');
    const wedExpenses = expenses.filter((e) => (e.eventType || 'wedding') === 'wedding');

    const engagementPlanned = engBudgets.reduce((s, b) => s + (b.plannedAmount || 0), 0);
    const weddingPlanned = wedBudgets.reduce((s, b) => s + (b.plannedAmount || 0), 0);
    const totalPlanned = engagementPlanned + weddingPlanned;

    const engPaidExp = engExpenses.filter((e) => e.isPaid).reduce((s, e) => s + (e.amount || 0), 0);
    const wedPaidExp = wedExpenses.filter((e) => e.isPaid).reduce((s, e) => s + (e.amount || 0), 0);
    const engagementActual = Math.max(engPaidExp, engBudgets.reduce((s, b) => s + (b.actualAmount || 0), 0));
    const weddingActual = Math.max(wedPaidExp, wedBudgets.reduce((s, b) => s + (b.actualAmount || 0), 0));

    const paidAmount = engPaidExp + wedPaidExp;
    const unpaidAmount = expenses.filter((e) => !e.isPaid).reduce((s, e) => s + (e.amount || 0), 0);
    const totalActual = engagementActual + weddingActual;

    const estEng = req.wedding!.estimatedEngagementBudget || 0;
    const estWed = req.wedding!.estimatedTotalBudget || 0;
    const engCap = estEng > 0 ? estEng : engagementPlanned;
    const wedCap = estWed > 0 ? estWed : weddingPlanned;
    const combinedCap = estEng + estWed > 0 ? estEng + estWed : totalPlanned;
    const remaining = combinedCap - totalActual;
    const utilizationPercent = combinedCap > 0 ? Math.round((totalActual / combinedCap) * 100) : 0;
    const engagementUtilizationPercent = engCap > 0 ? Math.round((engagementActual / engCap) * 100) : 0;
    const weddingUtilizationPercent = wedCap > 0 ? Math.round((weddingActual / wedCap) * 100) : 0;

    const vendors = db.vendors.filter((v) => v.weddingId === wid);
    const guests = db.guests.filter((g) => g.weddingId === wid);
    const inspirations = db.inspirations.filter((i) => i.weddingId === wid);

    // Only vendors the couple actually booked owe money; prospects and
    // shortlisted vendors are still just quotes.
    const bookedVendors = vendors.filter((v) => v.status === 'Booked');
    const unpaidVendorRemaining = bookedVendors.reduce((sum, v) => {
      const agreed = v.negotiatedPrice || v.quotationPrice || 0;
      const paid = v.dpAmount || 0;
      return sum + Math.max(0, agreed - paid);
    }, 0);

    const upcomingVendorPayments: UpcomingPaymentItem[] = [
      ...expenses
        .filter((e) => !e.isPaid && e.amount > 0)
        .map((e) => ({
          id: `exp-${e.id}`,
          kind: 'expense' as const,
          eventType: (e.eventType || 'wedding') as EventScope,
          title: e.name,
          subtitle: `${e.category}${e.vendorName ? ` · ${e.vendorName}` : ''}`,
          amount: e.amount,
          dueDate: e.date,
        })),
      ...bookedVendors
        .filter((v) => {
          const agreed = v.negotiatedPrice || v.quotationPrice || 0;
          return agreed > (v.dpAmount || 0);
        })
        .map((v) => {
          const agreed = v.negotiatedPrice || v.quotationPrice || 0;
          return {
            id: `ven-${v.id}`,
            kind: 'vendor' as const,
            eventType: v.eventAssociation,
            title: v.name,
            subtitle: `Sisa pelunasan · ${v.category}`,
            amount: Math.max(0, agreed - (v.dpAmount || 0)),
            dueDate: v.bookingDate,
          };
        }),
    ].slice(0, 6);

    const effectiveWeddingDate = req.wedding!.weddingDate || req.wedding!.akadDate || req.wedding!.receptionDate || '';

    const summary: DashboardSummary = {
      wedding: req.wedding!,
      engagementDaysRemaining: daysUntilJakartaNullable(req.wedding!.engagementDate),
      weddingDaysRemaining: daysUntilJakartaNullable(effectiveWeddingDate),
      daysRemaining: daysUntilJakarta(effectiveWeddingDate),
      tasks: {
        total: activeTasks.length,
        completed: completedTasks.length,
        pending: pendingTasks.length,
        overdue: overdueTasks.length,
        progressPercent: activeTasks.length > 0 ? Math.round((completedTasks.length / activeTasks.length) * 100) : 0,
        engagementTotal: engActive.length,
        engagementCompleted: engCompleted.length,
        engagementProgressPercent: engActive.length > 0 ? Math.round((engCompleted.length / engActive.length) * 100) : 0,
        weddingTotal: wedActive.length,
        weddingCompleted: wedCompleted.length,
        weddingProgressPercent: wedActive.length > 0 ? Math.round((wedCompleted.length / wedActive.length) * 100) : 0,
        upcoming,
        nearDeadline,
        overdueList: overdueTasks.slice(0, 6),
      },
      budget: {
        estimatedEngagementBudget: estEng,
        estimatedTotalBudget: estWed,
        engagementPlanned,
        engagementActual,
        weddingPlanned,
        weddingActual,
        totalPlanned,
        totalActual,
        remaining,
        paidAmount,
        unpaidAmount,
        utilizationPercent,
        engagementUtilizationPercent,
        weddingUtilizationPercent,
        unpaidExpensesCount: expenses.filter((e) => !e.isPaid).length,
        unpaidVendorRemaining,
      },
      counts: {
        inspirations: inspirations.length,
        vendors: vendors.length,
        bookedVendors: vendors.filter((v) => v.status === 'Booked').length,
        guestsInvited: guests.reduce((s, g) => s + (g.invitationQty || 1), 0),
        guestsAttending: guests
          .filter((g) => g.rsvpStatus === 'Attending')
          .reduce((s, g) => s + (g.attendeesCount || 1), 0),
      },
      upcomingVendorPayments,
      recentActivities: db.activities.filter((a) => a.weddingId === wid).slice(0, 10),
    };

    res.json(summary);
  });

  // ── JOURNEY MILESTONES ───────────────────────────────────────
  app.get('/api/milestones', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const milestones = db.milestones
      .filter((m) => m.weddingId === req.wedding!.id)
      .sort((a, b) => (a.orderIndex ?? 99) - (b.orderIndex ?? 99));
    res.json({ milestones });
  });

  app.post('/api/milestones', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.title !== 'string' || !b.title.trim()) {
      res.status(400).json({ error: 'Judul milestone wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const now = new Date().toISOString();
    const existingCount = db.milestones.filter((m) => m.weddingId === wid).length;
    const milestone: Milestone = {
      id: `ms-${crypto.randomUUID().slice(0, 8)}`,
      weddingId: wid,
      title: b.title.trim(),
      description: String(b.description || '').trim(),
      date: b.date ? String(b.date) : undefined,
      phase: b.phase || 'custom',
      eventType: b.eventType === 'engagement' || b.eventType === 'wedding' ? b.eventType : undefined,
      status: b.status === 'Completed' || b.status === 'In Progress' ? b.status : 'Upcoming',
      isCustom: b.isCustom !== false,
      orderIndex: Number(b.orderIndex) || existingCount + 1,
      createdAt: now,
      updatedAt: now,
    };
    db.milestones.push(milestone);
    logActivity(db, wid, 'milestone', milestone.title, 'Milestone baru ditambahkan ke lini masa', milestone.eventType || 'journey');
    saveDatabase(db);
    res.status(201).json({ milestone });
  });

  app.put('/api/milestones/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const ms = db.milestones.find((m) => m.id === req.params.id && m.weddingId === req.wedding!.id);
    if (!ms) {
      res.status(404).json({ error: 'Milestone tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (typeof b.title === 'string' && b.title.trim()) ms.title = b.title.trim();
    if (b.description !== undefined) ms.description = String(b.description || '').trim();
    if (b.date !== undefined) ms.date = b.date ? String(b.date) : undefined;
    if (b.status === 'Completed' || b.status === 'In Progress' || b.status === 'Upcoming') ms.status = b.status;
    if (b.eventType !== undefined) {
      ms.eventType = b.eventType === 'engagement' || b.eventType === 'wedding' ? b.eventType : undefined;
    }
    if (b.orderIndex !== undefined) ms.orderIndex = Number(b.orderIndex) || ms.orderIndex;
    ms.updatedAt = new Date().toISOString();
    logActivity(db, req.wedding!.id, 'milestone', ms.title, `Status milestone: ${ms.status}`, ms.eventType || 'journey');
    saveDatabase(db);
    res.json({ milestone: ms });
  });

  app.delete('/api/milestones/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.milestones.findIndex((m) => m.id === req.params.id && m.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Milestone tidak ditemukan.' });
      return;
    }
    db.milestones.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── TASKS / CHECKLIST ────────────────────────────────────────
  app.get('/api/tasks', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ tasks: db.tasks.filter((t) => t.weddingId === req.wedding!.id) });
  });

  app.post('/api/tasks', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.title !== 'string' || !b.title.trim()) {
      res.status(400).json({ error: 'Nama tugas wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const eventType = normalizeEventScope(b.eventType, 'wedding');
    const isDateTbd = Boolean(b.isDateTbd);
    const task: TaskItem = {
      id: `task-${crypto.randomUUID()}`,
      weddingId: req.wedding!.id,
      eventType,
      title: b.title.trim(),
      category: b.category || 'Perencanaan',
      phaseLabel: b.phaseLabel ? String(b.phaseLabel).trim() : undefined,
      description: String(b.description || '').trim(),
      deadline: b.deadline || todayJakartaISO(),
      isDateTbd,
      deadlineDisplay: b.deadlineDisplay ? String(b.deadlineDisplay).trim() : undefined,
      priority: b.priority || 'Sedang',
      status: b.status || 'Belum dimulai',
      assignedPerson: String(b.assignedPerson || 'Bersama').trim(),
      reminderEnabled: Boolean(b.reminderEnabled),
      reminderDate: b.reminderDate ? String(b.reminderDate).trim() : undefined,
      isRecurring: Boolean(b.isRecurring),
      notes: String(b.notes || '').trim(),
      createdAt: now,
      updatedAt: now,
    };
    db.tasks.unshift(task);
    logActivity(
      db,
      req.wedding!.id,
      'task',
      task.title,
      `Tugas ${eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} (${task.category}) ditambahkan`,
      eventType,
    );
    saveDatabase(db);
    res.status(201).json({ task });
  });

  app.post('/api/tasks/reschedule-engagement', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const engagementDate = String(req.body?.engagementDate || req.wedding!.engagementDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(engagementDate)) {
      res.status(400).json({ error: 'Tanggal lamaran belum valid untuk penjadwalan ulang.' });
      return;
    }

    const todayISO = todayJakartaISO();
    const now = new Date().toISOString();
    const maxPrepDate = offsetFromBaseDate(engagementDate, 1);
    const clampedTargetEnd = maxPrepDate >= todayISO ? maxPrepDate : engagementDate;

    const engTasks = db.tasks.filter((t) => t.weddingId === wid && t.eventType === 'engagement');
    let updatedCount = 0;

    // Sync event day execution task
    const eventDayTask = engTasks.find((t) => t.title === 'Melaksanakan acara lamaran');
    if (eventDayTask) {
      eventDayTask.deadline = engagementDate;
      eventDayTask.isDateTbd = false;
      eventDayTask.deadlineDisplay = undefined;
      eventDayTask.updatedAt = now;
    }

    const conflicting = engTasks
      .filter(
        (t) =>
          t.title !== 'Melaksanakan acara lamaran' &&
          !t.isDateTbd &&
          t.status !== 'Selesai' &&
          Boolean(t.deadline) &&
          t.deadline > engagementDate,
      )
      .sort((a, b) => a.deadline.localeCompare(b.deadline));

    if (conflicting.length > 0) {
      const startMs = new Date(`${todayISO}T12:00:00+07:00`).getTime();
      const endMs = new Date(`${clampedTargetEnd}T12:00:00+07:00`).getTime();
      const spanDays = Math.max(0, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));

      conflicting.forEach((task, index) => {
        const offsetDays =
          conflicting.length === 1 || spanDays === 0
            ? spanDays
            : Math.round(((index + 1) / conflicting.length) * spanDays);
        const newDate = offsetFromBaseDate(clampedTargetEnd, spanDays - offsetDays);
        task.deadline = newDate > engagementDate ? clampedTargetEnd : newDate;
        task.updatedAt = now;
        updatedCount++;
      });

      logActivity(
        db,
        wid,
        'task',
        'Penjadwalan Ulang Persiapan Lamaran',
        `${updatedCount} tugas dimajukan sebelum ${engagementDate}`,
        'engagement',
      );
      saveDatabase(db);
    } else if (eventDayTask) {
      saveDatabase(db);
    }

    res.json({
      updatedCount,
      tasks: db.tasks.filter((t) => t.weddingId === wid),
    });
  });

  app.post('/api/tasks/apply-template', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const scope = (req.body?.eventType || 'both') as 'engagement' | 'wedding' | 'both';
    const existingKeys = new Set(
      db.tasks
        .filter((t) => t.weddingId === wid)
        .map((t) => `${t.eventType || 'wedding'}:${t.title.toLowerCase()}`),
    );
    const templates = [
      ...(scope === 'engagement' || scope === 'both'
        ? createEngagementChecklistTemplate(wid, req.wedding!.engagementDate)
        : []),
      ...(scope === 'wedding' || scope === 'both'
        ? createChecklistTemplateTasks(wid, req.wedding!.weddingDate, req.wedding!.akadDate, req.wedding!.receptionDate)
        : []),
    ];

    const now = new Date().toISOString();
    const created: TaskItem[] = [];
    for (const item of templates) {
      const key = `${item.eventType}:${item.title.toLowerCase()}`;
      if (!existingKeys.has(key)) {
        const task: TaskItem = {
          ...item,
          id: `task-${crypto.randomUUID()}`,
          createdAt: now,
          updatedAt: now,
        };
        db.tasks.push(task);
        created.push(task);
        existingKeys.add(key);
      }
    }
    if (created.length > 0) {
      const label =
        scope === 'engagement'
          ? 'Template Checklist Lamaran'
          : scope === 'wedding'
            ? 'Template Checklist Pernikahan'
            : 'Template Checklist Lamaran & Pernikahan';
      logActivity(db, wid, 'task', label, `${created.length} tugas persiapan ditambahkan`, scope === 'both' ? 'journey' : scope);
    }
    saveDatabase(db);
    res.json({ addedCount: created.length, tasks: db.tasks.filter((t) => t.weddingId === wid) });
  });

  app.put('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const task = db.tasks.find((t) => t.id === req.params.id && t.weddingId === req.wedding!.id);
    if (!task) {
      res.status(404).json({ error: 'Tugas tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    const prevStatus = task.status;
    if (b.eventType) task.eventType = normalizeEventScope(b.eventType, task.eventType);
    if (typeof b.title === 'string' && b.title.trim()) task.title = b.title.trim();
    if (b.category) task.category = b.category;
    if (b.phaseLabel !== undefined) task.phaseLabel = String(b.phaseLabel || '').trim() || undefined;
    if (b.description !== undefined) task.description = String(b.description || '');
    if (b.deadline !== undefined) task.deadline = b.deadline;
    if (b.isDateTbd !== undefined) task.isDateTbd = Boolean(b.isDateTbd);
    if (b.deadlineDisplay !== undefined) task.deadlineDisplay = String(b.deadlineDisplay || '').trim() || undefined;
    if (b.priority) task.priority = b.priority;
    if (b.status) task.status = b.status;
    if (b.assignedPerson !== undefined) task.assignedPerson = String(b.assignedPerson || '');
    if (b.reminderEnabled !== undefined) task.reminderEnabled = Boolean(b.reminderEnabled);
    if (b.reminderDate !== undefined) task.reminderDate = String(b.reminderDate || '').trim() || undefined;
    if (b.isRecurring !== undefined) task.isRecurring = Boolean(b.isRecurring);
    if (b.notes !== undefined) task.notes = String(b.notes || '');
    task.updatedAt = new Date().toISOString();
    if (prevStatus !== task.status) {
      logActivity(db, req.wedding!.id, 'task', task.title, `Status diubah menjadi ${task.status}`, task.eventType);
    }
    saveDatabase(db);
    res.json({ task });
  });

  app.delete('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.tasks.findIndex((t) => t.id === req.params.id && t.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Tugas tidak ditemukan.' });
      return;
    }
    db.tasks.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── BUDGETS & EXPENSES ───────────────────────────────────────
  app.get('/api/budgets', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    res.json({
      budgets: db.budgets.filter((b) => b.weddingId === wid),
      expenses: db.expenses.filter((e) => e.weddingId === wid),
    });
  });

  app.post('/api/budgets', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama pos anggaran wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const vendor = b.vendorId ? db.vendors.find((v) => v.id === b.vendorId && v.weddingId === req.wedding!.id) : undefined;
    const budget: BudgetItem = {
      id: `bud-${crypto.randomUUID()}`,
      weddingId: req.wedding!.id,
      eventType: normalizeEventScope(b.eventType, 'wedding'),
      name: b.name.trim(),
      category: b.category || 'Lain-lain',
      plannedAmount: Math.max(0, Number(b.plannedAmount) || 0),
      actualAmount: Math.max(0, Number(b.actualAmount) || 0),
      paymentStatus: b.paymentStatus || 'Unpaid',
      paymentDate: b.paymentDate || undefined,
      vendorId: vendor?.id,
      vendorName: vendor?.name || (b.vendorName ? String(b.vendorName) : undefined),
      notes: String(b.notes || ''),
      receiptUrl: sanitizeHttpUrl(b.receiptUrl),
      createdAt: now,
      updatedAt: now,
    };
    db.budgets.push(budget);
    saveDatabase(db);
    res.status(201).json({ budget });
  });

  app.put('/api/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const budget = db.budgets.find((item) => item.id === req.params.id && item.weddingId === req.wedding!.id);
    if (!budget) {
      res.status(404).json({ error: 'Anggaran tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    const prevStatus = budget.paymentStatus;
    if (b.eventType) budget.eventType = normalizeEventScope(b.eventType, budget.eventType);
    if (typeof b.name === 'string' && b.name.trim()) budget.name = b.name.trim();
    if (b.category) budget.category = b.category;
    if (b.plannedAmount !== undefined) budget.plannedAmount = Math.max(0, Number(b.plannedAmount) || 0);
    if (b.actualAmount !== undefined) budget.actualAmount = Math.max(0, Number(b.actualAmount) || 0);
    if (b.paymentStatus && b.paymentStatus !== prevStatus) {
      budget.paymentStatus = b.paymentStatus;
    } else if (b.actualAmount !== undefined || b.plannedAmount !== undefined) {
      budget.paymentStatus =
        budget.actualAmount >= budget.plannedAmount && budget.plannedAmount > 0
          ? 'Paid'
          : budget.actualAmount > 0
            ? 'Partial'
            : 'Unpaid';
    }
    if (b.paymentDate !== undefined) budget.paymentDate = b.paymentDate || undefined;
    if (b.vendorId !== undefined) {
      const vendor = b.vendorId ? db.vendors.find((v) => v.id === b.vendorId && v.weddingId === req.wedding!.id) : undefined;
      budget.vendorId = vendor?.id;
      budget.vendorName = vendor?.name;
    }
    if (b.notes !== undefined) budget.notes = String(b.notes || '');
    if (b.receiptUrl !== undefined) budget.receiptUrl = sanitizeHttpUrl(b.receiptUrl);
    budget.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ budget });
  });

  app.delete('/api/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.budgets.findIndex((item) => item.id === req.params.id && item.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Anggaran tidak ditemukan.' });
      return;
    }
    db.budgets.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  app.post('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama pengeluaran wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const wid = req.wedding!.id;
    const eventType = normalizeEventScope(b.eventType, 'wedding');
    const vendor = b.vendorId ? db.vendors.find((v) => v.id === b.vendorId && v.weddingId === wid) : undefined;
    const expense: ExpenseItem = {
      id: `exp-${crypto.randomUUID()}`,
      weddingId: wid,
      eventType,
      budgetId: b.budgetId || undefined,
      name: b.name.trim(),
      category: b.category || 'Lain-lain',
      amount: Math.max(0, Number(b.amount) || 0),
      date: b.date || todayJakartaISO(),
      paymentMethod: b.paymentMethod || 'Bank Transfer',
      vendorId: vendor?.id,
      vendorName: vendor?.name || (b.vendorName ? String(b.vendorName) : undefined),
      isPaid: b.isPaid !== false,
      receiptImage: sanitizeHttpUrl(b.receiptImage),
      notes: String(b.notes || ''),
      createdAt: now,
      updatedAt: now,
    };
    db.expenses.unshift(expense);

    const targetBudget = expense.budgetId
      ? db.budgets.find((bud) => bud.id === expense.budgetId && bud.weddingId === wid)
      : db.budgets.find(
          (bud) =>
            bud.weddingId === wid &&
            bud.category === expense.category &&
            (bud.eventType || 'wedding') === eventType,
        );
    if (targetBudget) {
      syncBudgetWithPaidExpenses(db, wid, targetBudget, now);
      if (expense.isPaid) targetBudget.paymentDate = expense.date;
    }

    logActivity(
      db,
      wid,
      'expense',
      expense.name,
      `${expense.isPaid ? 'Pembayaran' : 'Tagihan'} Rp ${expense.amount.toLocaleString('id-ID')} (${
        eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'
      } · ${expense.category})`,
      eventType,
    );
    saveDatabase(db);
    res.status(201).json({ expense });
  });

  app.put('/api/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const exp = db.expenses.find((e) => e.id === req.params.id && e.weddingId === wid);
    if (!exp) {
      res.status(404).json({ error: 'Pengeluaran tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (b.eventType) exp.eventType = normalizeEventScope(b.eventType, exp.eventType);
    if (typeof b.name === 'string' && b.name.trim()) exp.name = b.name.trim();
    if (b.category) exp.category = b.category;
    if (b.amount !== undefined) exp.amount = Math.max(0, Number(b.amount) || 0);
    if (b.date) exp.date = b.date;
    if (b.paymentMethod) exp.paymentMethod = b.paymentMethod;
    if (typeof b.isPaid === 'boolean') exp.isPaid = b.isPaid;
    if (b.receiptImage !== undefined) exp.receiptImage = sanitizeHttpUrl(b.receiptImage);
    if (b.notes !== undefined) exp.notes = String(b.notes || '');
    const now = new Date().toISOString();
    exp.updatedAt = now;

    const targetBudget = exp.budgetId
      ? db.budgets.find((bud) => bud.id === exp.budgetId && bud.weddingId === wid)
      : db.budgets.find(
          (bud) =>
            bud.weddingId === wid &&
            bud.category === exp.category &&
            (bud.eventType || 'wedding') === (exp.eventType || 'wedding'),
        );
    if (targetBudget) {
      syncBudgetWithPaidExpenses(db, wid, targetBudget, now);
    }

    saveDatabase(db);
    res.json({ expense: exp });
  });

  app.delete('/api/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const idx = db.expenses.findIndex((e) => e.id === req.params.id && e.weddingId === wid);
    if (idx === -1) {
      res.status(404).json({ error: 'Pengeluaran tidak ditemukan.' });
      return;
    }
    const [removed] = db.expenses.splice(idx, 1);
    const now = new Date().toISOString();
    const targetBudget = removed.budgetId
      ? db.budgets.find((bud) => bud.id === removed.budgetId && bud.weddingId === wid)
      : db.budgets.find(
          (bud) =>
            bud.weddingId === wid &&
            bud.category === removed.category &&
            (bud.eventType || 'wedding') === (removed.eventType || 'wedding'),
        );
    if (targetBudget) {
      syncBudgetWithPaidExpenses(db, wid, targetBudget, now);
    }
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── INSPIRATIONS ─────────────────────────────────────────────
  app.get('/api/inspirations', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ inspirations: db.inspirations.filter((i) => i.weddingId === req.wedding!.id) });
  });

  app.post('/api/inspirations', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.title !== 'string' || !b.title.trim()) {
      res.status(400).json({ error: 'Judul inspirasi wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const now = new Date().toISOString();
    const inspId = `insp-${crypto.randomUUID()}`;
    const mediaUrls: string[] = Array.isArray(b.mediaUrls)
      ? b.mediaUrls.map((u: unknown) => sanitizeHttpUrl(String(u))).filter((u: string | undefined): u is string => Boolean(u))
      : [];
    const safeCover = sanitizeHttpUrl(b.coverImage) || mediaUrls[0] || '';

    const rawVendorIds: string[] = Array.isArray(b.relatedVendorIds)
      ? b.relatedVendorIds.map((id: unknown) => String(id)).filter(Boolean)
      : b.relatedVendorId
        ? [String(b.relatedVendorId)]
        : [];
    const matchedVendors = db.vendors.filter((v) => v.weddingId === wid && rawVendorIds.includes(v.id));
    const relatedVendorIds = matchedVendors.map((v) => v.id);
    const relatedVendorNames = matchedVendors.map((v) => v.name);
    const eventScopes = normalizeInspirationScopes(b.eventScopes);

    const inspiration: Inspiration = {
      id: inspId,
      weddingId: wid,
      title: b.title.trim(),
      category: b.category || 'Dekorasi',
      eventScopes,
      collectionName: b.collectionName ? String(b.collectionName).trim() : undefined,
      coverImage: safeCover,
      media: mediaUrls.map((url: string, idx: number) => ({
        id: `med-${crypto.randomUUID()}-${idx}`,
        inspirationId: inspId,
        url,
        createdAt: now,
      })),
      referenceUrl: sanitizeHttpUrl(b.referenceUrl),
      sourcePlatform: b.sourcePlatform || 'Upload',
      description: String(b.description || ''),
      dominantColors: Array.isArray(b.dominantColors) ? b.dominantColors.slice(0, 5) : ['#F8F6F1', '#9AA895'],
      estimatedBudget: Math.max(0, Number(b.estimatedBudget) || 0),
      relatedVendorId: relatedVendorIds[0],
      relatedVendorName: relatedVendorNames[0],
      relatedVendorIds,
      relatedVendorNames,
      personalRating: Math.min(5, Math.max(1, Number(b.personalRating) || 4)),
      tags: Array.isArray(b.tags)
        ? b.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : typeof b.tags === 'string'
          ? b.tags.split(',').map((s: string) => s.trim()).filter(Boolean)
          : [],
      status: b.status || 'Ide',
      isFavorite: Boolean(b.isFavorite),
      notes: String(b.notes || ''),
      createdAt: now,
      updatedAt: now,
    };

    db.inspirations.unshift(inspiration);
    logActivity(
      db,
      wid,
      'inspiration',
      inspiration.title,
      `Inspirasi baru disimpan ke ${inspiration.category}`,
      eventScopes.includes('engagement') && !eventScopes.includes('wedding')
        ? 'engagement'
        : eventScopes.includes('wedding') && !eventScopes.includes('engagement')
          ? 'wedding'
          : 'journey',
    );
    saveDatabase(db);
    res.status(201).json({ inspiration });
  });

  app.put('/api/inspirations/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const insp = db.inspirations.find((i) => i.id === req.params.id && i.weddingId === wid);
    if (!insp) {
      res.status(404).json({ error: 'Inspirasi tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    const now = new Date().toISOString();
    if (typeof b.title === 'string' && b.title.trim()) insp.title = b.title.trim();
    if (b.category) insp.category = b.category;
    if (b.eventScopes !== undefined) insp.eventScopes = normalizeInspirationScopes(b.eventScopes);
    if (b.collectionName !== undefined) insp.collectionName = b.collectionName ? String(b.collectionName).trim() : undefined;
    if (b.coverImage !== undefined) insp.coverImage = sanitizeHttpUrl(b.coverImage) || '';
    if (Array.isArray(b.mediaUrls)) {
      const cleanUrls: string[] = b.mediaUrls
        .map((u: unknown) => sanitizeHttpUrl(String(u)))
        .filter((u: string | undefined): u is string => Boolean(u));
      insp.media = cleanUrls.map((url: string, idx: number) => ({
        id: `med-${crypto.randomUUID()}-${idx}`,
        inspirationId: insp.id,
        url,
        createdAt: now,
      }));
      if (!insp.coverImage && cleanUrls[0]) insp.coverImage = cleanUrls[0];
    }
    if (b.referenceUrl !== undefined) insp.referenceUrl = sanitizeHttpUrl(b.referenceUrl);
    if (b.sourcePlatform) insp.sourcePlatform = b.sourcePlatform;
    if (b.description !== undefined) insp.description = String(b.description || '');
    if (Array.isArray(b.dominantColors)) insp.dominantColors = b.dominantColors.slice(0, 5);
    if (b.estimatedBudget !== undefined) insp.estimatedBudget = Math.max(0, Number(b.estimatedBudget) || 0);

    if (b.relatedVendorIds !== undefined || b.relatedVendorId !== undefined) {
      const rawVendorIds: string[] = Array.isArray(b.relatedVendorIds)
        ? b.relatedVendorIds.map((id: unknown) => String(id)).filter(Boolean)
        : b.relatedVendorId
          ? [String(b.relatedVendorId)]
          : [];
      const matched = db.vendors.filter((v) => v.weddingId === wid && rawVendorIds.includes(v.id));
      insp.relatedVendorIds = matched.map((v) => v.id);
      insp.relatedVendorNames = matched.map((v) => v.name);
      insp.relatedVendorId = insp.relatedVendorIds[0];
      insp.relatedVendorName = insp.relatedVendorNames[0];
    }

    if (b.personalRating !== undefined) insp.personalRating = Math.min(5, Math.max(1, Number(b.personalRating) || 4));
    if (Array.isArray(b.tags)) insp.tags = b.tags.map((t: unknown) => String(t).trim()).filter(Boolean);
    if (b.status) insp.status = b.status;
    if (typeof b.isFavorite === 'boolean') insp.isFavorite = b.isFavorite;
    if (b.notes !== undefined) insp.notes = String(b.notes || '');
    insp.updatedAt = now;
    saveDatabase(db);
    res.json({ inspiration: insp });
  });

  app.delete('/api/inspirations/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.inspirations.findIndex((i) => i.id === req.params.id && i.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Inspirasi tidak ditemukan.' });
      return;
    }
    db.inspirations.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── VENDORS & PAYMENTS ───────────────────────────────────────
  app.get('/api/vendors', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ vendors: db.vendors.filter((v) => v.weddingId === req.wedding!.id) });
  });

  app.post('/api/vendors', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama vendor wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const wid = req.wedding!.id;
    const eventAssociation = normalizeVendorAssociation(b.eventAssociation, 'wedding');
    const vendor: Vendor = {
      id: `ven-${crypto.randomUUID()}`,
      weddingId: wid,
      name: b.name.trim(),
      category: b.category || 'Dekorasi',
      eventAssociation,
      logoUrl: sanitizeHttpUrl(b.logoUrl),
      coverImage: sanitizeHttpUrl(b.coverImage),
      portfolioUrls: Array.isArray(b.portfolioUrls)
        ? b.portfolioUrls.map((u: unknown) => sanitizeHttpUrl(String(u))).filter((u: string | undefined): u is string => Boolean(u))
        : [],
      contactPerson: String(b.contactPerson || '').trim(),
      whatsappNumber: String(b.whatsappNumber || '').trim(),
      email: String(b.email || '').trim(),
      address: String(b.address || '').trim(),
      instagramUrl: sanitizeHttpUrl(b.instagramUrl),
      websiteUrl: sanitizeHttpUrl(b.websiteUrl),
      portfolioUrl: sanitizeHttpUrl(b.portfolioUrl),
      quotationPrice: Math.max(0, Number(b.quotationPrice) || 0),
      negotiatedPrice: Math.max(0, Number(b.negotiatedPrice) || 0),
      bookingDate: b.bookingDate || undefined,
      dpAmount: Math.max(0, Number(b.dpAmount) || 0),
      contractUrl: sanitizeHttpUrl(b.contractUrl),
      packageDetails: String(b.packageDetails || ''),
      paymentTerms: String(b.paymentTerms || ''),
      status: b.status || 'Prospect',
      notes: String(b.notes || ''),
      payments: [],
      createdAt: now,
      updatedAt: now,
    };
    db.vendors.unshift(vendor);
    logActivity(
      db,
      wid,
      'vendor',
      vendor.name,
      `Vendor ${vendor.category} ditambahkan (${vendor.status})`,
      eventAssociation === 'both' ? 'journey' : eventAssociation,
    );
    saveDatabase(db);
    res.status(201).json({ vendor });
  });

  app.put('/api/vendors/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const vendor = db.vendors.find((v) => v.id === req.params.id && v.weddingId === wid);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    const prevStatus = vendor.status;
    if (typeof b.name === 'string' && b.name.trim()) vendor.name = b.name.trim();
    if (b.category) vendor.category = b.category;
    if (b.eventAssociation) vendor.eventAssociation = normalizeVendorAssociation(b.eventAssociation, vendor.eventAssociation);
    if (b.logoUrl !== undefined) vendor.logoUrl = sanitizeHttpUrl(b.logoUrl);
    if (b.coverImage !== undefined) vendor.coverImage = sanitizeHttpUrl(b.coverImage);
    if (Array.isArray(b.portfolioUrls)) {
      vendor.portfolioUrls = b.portfolioUrls
        .map((u: unknown) => sanitizeHttpUrl(String(u)))
        .filter((u: string | undefined): u is string => Boolean(u));
    }
    if (b.contactPerson !== undefined) vendor.contactPerson = String(b.contactPerson || '');
    if (b.whatsappNumber !== undefined) vendor.whatsappNumber = String(b.whatsappNumber || '');
    if (b.email !== undefined) vendor.email = String(b.email || '');
    if (b.address !== undefined) vendor.address = String(b.address || '');
    if (b.instagramUrl !== undefined) vendor.instagramUrl = sanitizeHttpUrl(b.instagramUrl);
    if (b.websiteUrl !== undefined) vendor.websiteUrl = sanitizeHttpUrl(b.websiteUrl);
    if (b.portfolioUrl !== undefined) vendor.portfolioUrl = sanitizeHttpUrl(b.portfolioUrl);
    if (b.quotationPrice !== undefined) vendor.quotationPrice = Math.max(0, Number(b.quotationPrice) || 0);
    if (b.negotiatedPrice !== undefined) vendor.negotiatedPrice = Math.max(0, Number(b.negotiatedPrice) || 0);
    if (b.bookingDate !== undefined) vendor.bookingDate = b.bookingDate || undefined;
    if (b.dpAmount !== undefined) vendor.dpAmount = Math.max(0, Number(b.dpAmount) || 0);
    if (b.contractUrl !== undefined) vendor.contractUrl = sanitizeHttpUrl(b.contractUrl);
    if (b.packageDetails !== undefined) vendor.packageDetails = String(b.packageDetails || '');
    if (b.paymentTerms !== undefined) vendor.paymentTerms = String(b.paymentTerms || '');
    if (b.status) vendor.status = b.status;
    if (b.notes !== undefined) vendor.notes = String(b.notes || '');
    vendor.updatedAt = new Date().toISOString();

    if (prevStatus !== vendor.status) {
      logActivity(
        db,
        wid,
        'vendor',
        vendor.name,
        `Status vendor diubah menjadi ${vendor.status}`,
        vendor.eventAssociation === 'both' ? 'journey' : vendor.eventAssociation,
      );
    }
    saveDatabase(db);
    res.json({ vendor });
  });

  app.delete('/api/vendors/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.vendors.findIndex((v) => v.id === req.params.id && v.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Vendor tidak ditemukan.' });
      return;
    }
    db.vendors.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  app.post('/api/vendors/:id/payments', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const vendor = db.vendors.find((v) => v.id === req.params.id && v.weddingId === wid);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    const amount = Math.max(0, Number(b.amount) || 0);
    if (amount <= 0) {
      res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
      return;
    }
    const now = new Date().toISOString();
    const eventType: EventScope =
      b.eventType === 'engagement' || b.eventType === 'wedding'
        ? b.eventType
        : vendor.eventAssociation === 'engagement'
          ? 'engagement'
          : 'wedding';
    const payment = {
      id: `vp-${crypto.randomUUID()}`,
      weddingId: wid,
      vendorId: vendor.id,
      eventType,
      label: String(b.label || 'Termin Pembayaran').trim(),
      amount,
      paymentDate: b.paymentDate || todayJakartaISO(),
      paymentMethod: String(b.paymentMethod || 'Bank Transfer'),
      receiptUrl: sanitizeHttpUrl(b.receiptUrl),
      notes: String(b.notes || ''),
      createdAt: now,
    };
    vendor.payments.push(payment);
    vendor.dpAmount = vendor.payments.reduce((s, p) => s + p.amount, 0);
    vendor.updatedAt = now;

    logActivity(
      db,
      wid,
      'expense',
      `${vendor.name} — ${payment.label}`,
      `Pembayaran vendor Rp ${amount.toLocaleString('id-ID')}`,
      eventType,
    );
    saveDatabase(db);
    res.status(201).json({ vendor, payment });
  });

  // ── VENDOR COMPARISONS ───────────────────────────────────────
  app.get('/api/comparisons', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ comparisons: db.comparisons.filter((c) => c.weddingId === req.wedding!.id) });
  });

  app.post('/api/comparisons', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama perbandingan wajib diisi.' });
      return;
    }
    const items = Array.isArray(b.items) ? b.items : [];
    if (items.length < 2 || items.length > 5) {
      res.status(400).json({ error: 'Pilih 2 hingga 5 vendor untuk dibandingkan.' });
      return;
    }
    const criteria = Array.isArray(b.criteria) ? b.criteria : [];
    const totalWeight = criteria.reduce((s: number, c: { weight?: number }) => s + (Number(c.weight) || 0), 0);
    if (Math.round(totalWeight) !== 100) {
      res.status(400).json({ error: 'Total bobot seluruh kriteria harus tepat 100%.' });
      return;
    }

    const db = loadDatabase();
    const wid = req.wedding!.id;
    const now = new Date().toISOString();
    const compId = `comp-${crypto.randomUUID()}`;
    const relatedEvent = normalizeVendorAssociation(b.relatedEvent, 'wedding');

    const comparison: VendorComparison = {
      id: compId,
      weddingId: wid,
      name: b.name.trim(),
      category: b.category || 'Dekorasi',
      relatedEvent,
      maxBudget: Math.max(0, Number(b.maxBudget) || 0),
      comparisonDate: b.comparisonDate || todayJakartaISO(),
      status: b.status || 'Active',
      finalSelectedVendorId: b.finalSelectedVendorId || undefined,
      selectionReason: b.selectionReason ? String(b.selectionReason) : undefined,
      notes: String(b.notes || ''),
      items: items.map((it: Record<string, unknown>, i: number) => ({
        id: String(it.id || `ci-${crypto.randomUUID()}-${i}`),
        comparisonId: compId,
        vendorId: String(it.vendorId),
        quotedPrice: Math.max(0, Number(it.quotedPrice) || 0),
        negotiatedPrice: it.negotiatedPrice !== undefined ? Math.max(0, Number(it.negotiatedPrice) || 0) : undefined,
        packageSummary: String(it.packageSummary || ''),
        facilities: String(it.facilities || ''),
        paymentTerms: String(it.paymentTerms || ''),
      })),
      criteria: criteria.map((cr: Record<string, unknown>, i: number) => ({
        id: String(cr.id || `crit-${crypto.randomUUID()}-${i}`),
        comparisonId: compId,
        name: String(cr.name || 'Kriteria'),
        weight: Math.max(0, Number(cr.weight) || 0),
        isPriceCriterion: Boolean(cr.isPriceCriterion),
      })),
      scores: Array.isArray(b.scores)
        ? b.scores.map((sc: Record<string, unknown>, i: number) => ({
            id: String(sc.id || `sc-${crypto.randomUUID()}-${i}`),
            comparisonId: compId,
            vendorId: String(sc.vendorId),
            criterionId: String(sc.criterionId),
            rating: Math.min(5, Math.max(0, Number(sc.rating) || 0)),
            notes: String(sc.notes || ''),
            evidenceUrl: sanitizeHttpUrl(sc.evidenceUrl ? String(sc.evidenceUrl) : undefined),
            evidenceImage: sanitizeHttpUrl(sc.evidenceImage ? String(sc.evidenceImage) : undefined),
          }))
        : [],
      createdAt: now,
      updatedAt: now,
    };

    db.comparisons.unshift(comparison);
    logActivity(
      db,
      wid,
      'comparison',
      comparison.name,
      `Membandingkan ${comparison.items.length} vendor ${comparison.category}`,
      relatedEvent === 'both' ? 'journey' : relatedEvent,
    );
    saveDatabase(db);
    res.status(201).json({ comparison });
  });

  app.put('/api/comparisons/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const comp = db.comparisons.find((c) => c.id === req.params.id && c.weddingId === wid);
    if (!comp) {
      res.status(404).json({ error: 'Perbandingan tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (Array.isArray(b.criteria)) {
      const totalWeight = b.criteria.reduce((s: number, c: { weight?: number }) => s + (Number(c.weight) || 0), 0);
      if (Math.round(totalWeight) !== 100) {
        res.status(400).json({ error: 'Total bobot kriteria harus tepat 100%.' });
        return;
      }
      comp.criteria = b.criteria;
    }
    if (typeof b.name === 'string' && b.name.trim()) comp.name = b.name.trim();
    if (b.category) comp.category = b.category;
    if (b.relatedEvent) comp.relatedEvent = normalizeVendorAssociation(b.relatedEvent, comp.relatedEvent);
    if (b.maxBudget !== undefined) comp.maxBudget = Math.max(0, Number(b.maxBudget) || 0);
    if (b.comparisonDate) comp.comparisonDate = b.comparisonDate;
    if (b.status) comp.status = b.status;
    if (b.finalSelectedVendorId !== undefined) comp.finalSelectedVendorId = b.finalSelectedVendorId || undefined;
    if (b.selectionReason !== undefined) comp.selectionReason = String(b.selectionReason || '');
    if (b.notes !== undefined) comp.notes = String(b.notes || '');
    if (Array.isArray(b.items)) comp.items = b.items;
    if (Array.isArray(b.scores)) {
      comp.scores = b.scores.map((sc: Record<string, unknown>, i: number) => ({
        id: String(sc.id || `sc-${crypto.randomUUID()}-${i}`),
        comparisonId: comp.id,
        vendorId: String(sc.vendorId),
        criterionId: String(sc.criterionId),
        rating: Math.min(5, Math.max(0, Number(sc.rating) || 0)),
        notes: String(sc.notes || ''),
        evidenceUrl: sanitizeHttpUrl(sc.evidenceUrl ? String(sc.evidenceUrl) : undefined),
        evidenceImage: sanitizeHttpUrl(sc.evidenceImage ? String(sc.evidenceImage) : undefined),
      }));
    }
    const now = new Date().toISOString();
    comp.updatedAt = now;

    // Transfer winner into Vendor Management if requested
    let updatedVendor: Vendor | undefined;
    if (comp.finalSelectedVendorId) {
      const winner = db.vendors.find((v) => v.id === comp.finalSelectedVendorId && v.weddingId === wid);
      if (winner) {
        if (b.transferToStatus === 'Shortlisted' || b.transferToStatus === 'Booked') {
          winner.status = b.transferToStatus;
          if (b.transferToStatus === 'Booked' && !winner.bookingDate) {
            winner.bookingDate = todayJakartaISO();
          }
          winner.updatedAt = now;
          updatedVendor = winner;
        }
        logActivity(
          db,
          wid,
          'comparison',
          comp.name,
          updatedVendor
            ? `Vendor terpilih: ${winner.name} (dipindahkan ke ${updatedVendor.status})`
            : `Vendor terpilih: ${winner.name}`,
          comp.relatedEvent === 'both' ? 'journey' : comp.relatedEvent,
        );
      }
    }

    saveDatabase(db);
    res.json({ comparison: comp, vendor: updatedVendor });
  });

  app.delete('/api/comparisons/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.comparisons.findIndex((c) => c.id === req.params.id && c.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Perbandingan tidak ditemukan.' });
      return;
    }
    db.comparisons.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── GUESTS ───────────────────────────────────────────────────
  app.get('/api/guests', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ guests: db.guests.filter((g) => g.weddingId === req.wedding!.id) });
  });

  app.post('/api/guests', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama tamu wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const eventType = normalizeEventScope(b.eventType, 'wedding');
    const guest: Guest = {
      id: `gst-${crypto.randomUUID()}`,
      weddingId: req.wedding!.id,
      eventType,
      name: b.name.trim(),
      category: b.category || 'Close Friend',
      side: b.side || 'Both',
      phone: String(b.phone || ''),
      address: String(b.address || ''),
      invitationQty: Math.max(1, Number(b.invitationQty) || 1),
      attendeesCount: Math.max(1, Number(b.attendeesCount) || 1),
      invitationStatus: b.invitationStatus || 'Not Sent',
      rsvpStatus: b.rsvpStatus || 'Pending',
      tableNumber: String(b.tableNumber || ''),
      notes: String(b.notes || ''),
      createdAt: now,
      updatedAt: now,
    };
    db.guests.unshift(guest);
    logActivity(
      db,
      req.wedding!.id,
      'guest',
      guest.name,
      `Tamu ${eventType === 'engagement' ? 'Lamaran' : 'Pernikahan'} (${({ Pending: 'Menunggu', Attending: 'Hadir', 'Not Attending': 'Tidak Hadir' } as Record<string, string>)[guest.rsvpStatus] ?? guest.rsvpStatus})`,
      eventType,
    );
    saveDatabase(db);
    res.status(201).json({ guest });
  });

  app.post('/api/guests/import-csv', requireAuth, (req: AuthedRequest, res) => {
    const { rows, eventType: rawEventType } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Data CSV kosong.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const wid = req.wedding!.id;
    const defaultEventType = normalizeEventScope(rawEventType, 'wedding');
    let importedCount = 0;
    for (const row of rows.slice(0, 500)) {
      if (row && typeof row.name === 'string' && row.name.trim()) {
        db.guests.push({
          id: `gst-${crypto.randomUUID()}`,
          weddingId: wid,
          eventType: normalizeEventScope(row.eventType, defaultEventType),
          name: row.name.trim(),
          category: row.category || 'Other',
          side: row.side === 'Bride' || row.side === 'Groom' ? row.side : 'Both',
          phone: String(row.phone || ''),
          address: String(row.address || ''),
          invitationQty: Math.max(1, Number(row.invitationQty) || 1),
          attendeesCount: Math.max(1, Number(row.attendeesCount) || 1),
          invitationStatus: row.invitationStatus || 'Not Sent',
          rsvpStatus: row.rsvpStatus || 'Pending',
          tableNumber: String(row.tableNumber || ''),
          notes: String(row.notes || ''),
          createdAt: now,
          updatedAt: now,
        });
        importedCount++;
      }
    }
    if (importedCount > 0) {
      logActivity(db, wid, 'guest', 'Import Daftar Tamu CSV', `${importedCount} tamu berhasil diimpor`, defaultEventType);
    }
    saveDatabase(db);
    res.status(201).json({ importedCount, guests: db.guests.filter((g) => g.weddingId === wid) });
  });

  app.put('/api/guests/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const guest = db.guests.find((g) => g.id === req.params.id && g.weddingId === req.wedding!.id);
    if (!guest) {
      res.status(404).json({ error: 'Tamu tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (b.eventType) guest.eventType = normalizeEventScope(b.eventType, guest.eventType);
    if (typeof b.name === 'string' && b.name.trim()) guest.name = b.name.trim();
    if (b.category) guest.category = b.category;
    if (b.side) guest.side = b.side;
    if (b.phone !== undefined) guest.phone = String(b.phone || '');
    if (b.address !== undefined) guest.address = String(b.address || '');
    if (b.invitationQty !== undefined) guest.invitationQty = Math.max(1, Number(b.invitationQty) || 1);
    if (b.attendeesCount !== undefined) guest.attendeesCount = Math.max(0, Number(b.attendeesCount) || 1);
    if (b.invitationStatus) guest.invitationStatus = b.invitationStatus;
    if (b.rsvpStatus) guest.rsvpStatus = b.rsvpStatus;
    if (b.tableNumber !== undefined) guest.tableNumber = String(b.tableNumber || '');
    if (b.notes !== undefined) guest.notes = String(b.notes || '');
    guest.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ guest });
  });

  app.delete('/api/guests/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.guests.findIndex((g) => g.id === req.params.id && g.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Tamu tidak ditemukan.' });
      return;
    }
    db.guests.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── MAHAR & SESERAHAN ────────────────────────────────────────
  app.get('/api/items', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ items: db.items.filter((i) => i.weddingId === req.wedding!.id) });
  });

  app.post('/api/items/apply-template', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const existing = new Set(db.items.filter((i) => i.weddingId === wid).map((i) => i.name.trim().toLowerCase()));
    const now = new Date().toISOString();
    const created: MaharSeserahanItem[] = [];
    for (const seed of createMaharSeserahanTemplate(wid)) {
      if (existing.has(seed.name.toLowerCase())) continue;
      created.push({ ...seed, id: `itm-${crypto.randomUUID()}`, createdAt: now, updatedAt: now });
      existing.add(seed.name.toLowerCase());
    }
    // Keep the template order (mahar first) at the top of the list.
    db.items.unshift(...created);
    saveDatabase(db);
    res.json({ addedCount: created.length, items: db.items.filter((i) => i.weddingId === wid) });
  });

  app.post('/api/items', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama barang wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const item: MaharSeserahanItem = {
      id: `itm-${crypto.randomUUID()}`,
      weddingId: req.wedding!.id,
      eventType: normalizeEventScope(b.eventType, 'wedding'),
      name: b.name.trim(),
      category: b.category || 'Seserahan Bride',
      description: String(b.description || ''),
      quantity: Math.max(1, Number(b.quantity) || 1),
      estimatedPrice: Math.max(0, Number(b.estimatedPrice) || 0),
      actualPrice: Math.max(0, Number(b.actualPrice) || 0),
      productUrl: sanitizeHttpUrl(b.productUrl),
      referenceImage: sanitizeHttpUrl(b.referenceImage),
      purchaseStatus: b.purchaseStatus || 'Not Bought',
      assignedPerson: String(b.assignedPerson || 'Saya & Pasangan'),
      notes: String(b.notes || ''),
      createdAt: now,
      updatedAt: now,
    };
    db.items.unshift(item);
    saveDatabase(db);
    res.status(201).json({ item });
  });

  app.put('/api/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const item = db.items.find((i) => i.id === req.params.id && i.weddingId === req.wedding!.id);
    if (!item) {
      res.status(404).json({ error: 'Item tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (b.eventType) item.eventType = normalizeEventScope(b.eventType, item.eventType || 'wedding');
    if (typeof b.name === 'string' && b.name.trim()) item.name = b.name.trim();
    if (b.category) item.category = b.category;
    if (b.description !== undefined) item.description = String(b.description || '');
    if (b.quantity !== undefined) item.quantity = Math.max(1, Number(b.quantity) || 1);
    if (b.estimatedPrice !== undefined) item.estimatedPrice = Math.max(0, Number(b.estimatedPrice) || 0);
    if (b.actualPrice !== undefined) item.actualPrice = Math.max(0, Number(b.actualPrice) || 0);
    if (b.productUrl !== undefined) item.productUrl = sanitizeHttpUrl(b.productUrl);
    if (b.referenceImage !== undefined) item.referenceImage = sanitizeHttpUrl(b.referenceImage);
    if (b.purchaseStatus) item.purchaseStatus = b.purchaseStatus;
    if (b.assignedPerson !== undefined) item.assignedPerson = String(b.assignedPerson || '');
    if (b.notes !== undefined) item.notes = String(b.notes || '');
    item.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ item });
  });

  app.delete('/api/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.items.findIndex((i) => i.id === req.params.id && i.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item tidak ditemukan.' });
      return;
    }
    db.items.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── WEDDING DOCUMENTS ────────────────────────────────────────
  app.get('/api/documents', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ documents: db.documents.filter((d) => d.weddingId === req.wedding!.id) });
  });

  app.post('/api/documents/apply-template', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const existing = new Set(
      db.documents.filter((d) => d.weddingId === wid).map((d) => d.name.trim().toLowerCase()),
    );
    const now = new Date().toISOString();
    const created: WeddingDocument[] = [];
    for (const seed of createDocumentTemplate(wid)) {
      if (existing.has(seed.name.toLowerCase())) continue;
      created.push({ ...seed, id: `doc-${crypto.randomUUID()}`, createdAt: now, updatedAt: now });
      existing.add(seed.name.toLowerCase());
    }
    db.documents.unshift(...created);
    saveDatabase(db);
    res.json({ addedCount: created.length, documents: db.documents.filter((d) => d.weddingId === wid) });
  });

  app.post('/api/documents', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama dokumen wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const doc: WeddingDocument = {
      id: `doc-${crypto.randomUUID()}`,
      weddingId: req.wedding!.id,
      name: b.name.trim(),
      documentType: b.documentType || 'KUA / Civil',
      owner: String(b.owner || 'Saya & Pasangan'),
      issueDate: b.issueDate || undefined,
      expirationDate: b.expirationDate || undefined,
      submissionDeadline: b.submissionDeadline || undefined,
      status: b.status || 'Pending',
      fileUrl: sanitizeHttpUrl(b.fileUrl),
      fileName: b.fileName ? String(b.fileName) : undefined,
      notes: String(b.notes || ''),
      createdAt: now,
      updatedAt: now,
    };
    db.documents.unshift(doc);
    saveDatabase(db);
    res.status(201).json({ document: doc });
  });

  app.put('/api/documents/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const doc = db.documents.find((d) => d.id === req.params.id && d.weddingId === req.wedding!.id);
    if (!doc) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (typeof b.name === 'string' && b.name.trim()) doc.name = b.name.trim();
    if (b.documentType) doc.documentType = b.documentType;
    if (b.owner !== undefined) doc.owner = String(b.owner || '');
    if (b.issueDate !== undefined) doc.issueDate = b.issueDate || undefined;
    if (b.expirationDate !== undefined) doc.expirationDate = b.expirationDate || undefined;
    if (b.submissionDeadline !== undefined) doc.submissionDeadline = b.submissionDeadline || undefined;
    if (b.status) doc.status = b.status;
    if (b.fileUrl !== undefined) doc.fileUrl = sanitizeHttpUrl(b.fileUrl);
    if (b.fileName !== undefined) doc.fileName = b.fileName ? String(b.fileName) : undefined;
    if (b.notes !== undefined) doc.notes = String(b.notes || '');
    doc.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ document: doc });
  });

  app.delete('/api/documents/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.documents.findIndex((d) => d.id === req.params.id && d.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    db.documents.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ── EVENT RUNDOWN (ENGAGEMENT & WEDDING) ─────────────────────
  app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const events = db.events
      .filter((e) => e.weddingId === req.wedding!.id)
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    res.json({ events });
  });

  app.post('/api/events', requireAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !b.name.trim()) {
      res.status(400).json({ error: 'Nama sesi rundown wajib diisi.' });
      return;
    }
    const db = loadDatabase();
    const now = new Date().toISOString();
    const wid = req.wedding!.id;
    const eventType = normalizeEventScope(b.eventType, 'wedding');
    const vendor = b.relatedVendorId ? db.vendors.find((v) => v.id === b.relatedVendorId && v.weddingId === wid) : undefined;
    const fallbackDate =
      eventType === 'engagement'
        ? req.wedding!.engagementDate || todayJakartaISO()
        : req.wedding!.weddingDate || todayJakartaISO();

    const event: RundownEvent = {
      id: `evt-${crypto.randomUUID()}`,
      weddingId: wid,
      eventType,
      name: b.name.trim(),
      date: b.date || fallbackDate,
      startTime: b.startTime || '08:00',
      endTime: b.endTime || '09:00',
      location: String(b.location || ''),
      pic: String(b.pic || ''),
      relatedVendorId: vendor?.id,
      relatedVendorName: vendor?.name,
      description: String(b.description || ''),
      notes: b.notes ? String(b.notes) : undefined,
      status: b.status || 'Scheduled',
      createdAt: now,
      updatedAt: now,
    };
    db.events.push(event);
    saveDatabase(db);
    res.status(201).json({ event });
  });

  app.put('/api/events/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const wid = req.wedding!.id;
    const event = db.events.find((e) => e.id === req.params.id && e.weddingId === wid);
    if (!event) {
      res.status(404).json({ error: 'Acara tidak ditemukan.' });
      return;
    }
    const b = req.body ?? {};
    if (b.eventType) event.eventType = normalizeEventScope(b.eventType, event.eventType);
    if (typeof b.name === 'string' && b.name.trim()) event.name = b.name.trim();
    if (b.date) event.date = b.date;
    if (b.startTime) event.startTime = b.startTime;
    if (b.endTime) event.endTime = b.endTime;
    if (b.location !== undefined) event.location = String(b.location || '');
    if (b.pic !== undefined) event.pic = String(b.pic || '');
    if (b.relatedVendorId !== undefined) {
      const vendor = b.relatedVendorId ? db.vendors.find((v) => v.id === b.relatedVendorId && v.weddingId === wid) : undefined;
      event.relatedVendorId = vendor?.id;
      event.relatedVendorName = vendor?.name;
    }
    if (b.description !== undefined) event.description = String(b.description || '');
    if (b.notes !== undefined) event.notes = String(b.notes || '') || undefined;
    if (b.status) event.status = b.status;
    event.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ event });
  });

  app.delete('/api/events/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.events.findIndex((e) => e.id === req.params.id && e.weddingId === req.wedding!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Acara tidak ditemukan.' });
      return;
    }
    db.events.splice(idx, 1);
    saveDatabase(db);
    res.json({ ok: true });
  });

    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
    });

    app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
      const status =
        typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`Unhandled API error on ${req.method} ${req.originalUrl}:`, err);
      if (!res.headersSent) {
        // The detail lets the client toast name the actual cause, so a failure
        // on Vercel can be diagnosed without digging through function logs.
        res.status(status >= 400 && status < 600 ? status : 500).json({
          error: 'Terjadi kesalahan pada server.',
          detail,
          path: `${req.method} ${req.path}`,
        });
      }
    });

    return app;
  })().catch((err) => {
    apiAppPromise = null;
    throw err;
  });

  return apiAppPromise;
}

async function startServer(): Promise<void> {
  const app = await createApiApp();

  // ── VITE / STATIC FRONTEND ───────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serasi Couple Journey Planner listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Server boot error:', err);
    process.exit(1);
  });
}
