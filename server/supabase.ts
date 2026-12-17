import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityEntry,
  BudgetItem,
  ExpenseItem,
  Guest,
  Inspiration,
  InspirationMedia,
  MaharSeserahanItem,
  Milestone,
  RundownEvent,
  TaskItem,
  Vendor,
  VendorComparison,
  VendorComparisonCriterion,
  VendorComparisonItem,
  VendorComparisonScore,
  VendorPayment,
  Wedding,
  WeddingDocument,
  WeddingMember,
} from '../src/types/wedding.ts';
import type { DatabaseState, StoredUser } from './store.ts';

const STORAGE_BUCKET = 'serasi-uploads';

let warnedInvalidUrl = false;

/**
 * Normalizes SUPABASE_URL as people commonly paste it: wrapped in quotes,
 * without the https:// scheme, as a bare project ref, or with /rest/v1 or a
 * dashboard path appended. Returns '' (Supabase disabled) when the value still
 * isn't a usable URL, instead of letting createClient() throw on every write.
 */
function getSupabaseUrl(): string {
  let raw = (process.env.SUPABASE_URL || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!raw) return '';

  // Bare project ref, e.g. "abcdefghijklmnopqrst"
  if (/^[a-z0-9]{15,40}$/i.test(raw)) {
    raw = `https://${raw}.supabase.co`;
  } else if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }

  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
    // Dashboard links look like https://supabase.com/dashboard/project/<ref>/...
    const dashboardRef = url.hostname.endsWith('supabase.com')
      ? url.pathname.match(/\/project\/([a-z0-9]+)/i)?.[1]
      : undefined;
    if (dashboardRef) return `https://${dashboardRef}.supabase.co`;
    return url.origin;
  } catch {
    if (!warnedInvalidUrl) {
      warnedInvalidUrl = true;
      console.error(
        'SUPABASE_URL is not a valid URL; Supabase persistence is disabled. ' +
          'Expected something like https://<project-ref>.supabase.co',
      );
    }
    return '';
  }
}

export function getSupabaseConfigIssue(): string | null {
  if (!(process.env.SUPABASE_URL || '').trim()) return 'SUPABASE_URL belum diisi.';
  if (!getSupabaseUrl()) return 'SUPABASE_URL tidak valid (contoh: https://<project-ref>.supabase.co).';
  if (!getSupabaseSecretKey()) return 'SUPABASE_SERVICE_ROLE_KEY belum diisi.';
  return null;
}

function getSupabaseSecretKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseSecretKey());
}

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!clientInstance) {
    try {
      clientInstance = createClient(getSupabaseUrl(), getSupabaseSecretKey(), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } catch (err) {
      console.error('Failed to create Supabase client; persistence disabled:', err);
      return null;
    }
  }
  return clientInstance;
}

export async function uploadToSupabaseStorage(
  safeFileName: string,
  buffer: Buffer,
  mimeType: string,
): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const objectPath = `uploads/${safeFileName}`;
  const { error } = await client.storage.from(STORAGE_BUCKET).upload(objectPath, buffer, {
    contentType: mimeType,
    upsert: true,
  });
  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }
  const { data } = client.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath);
  return data.publicUrl;
}

type TableName =
  | 'users'
  | 'weddings'
  | 'wedding_members'
  | 'milestones'
  | 'tasks'
  | 'vendors'
  | 'vendor_payments'
  | 'budgets'
  | 'expenses'
  | 'inspirations'
  | 'inspiration_media'
  | 'vendor_comparisons'
  | 'vendor_comparison_items'
  | 'vendor_comparison_criteria'
  | 'vendor_comparison_scores'
  | 'guests'
  | 'mahar_seserahan_items'
  | 'wedding_documents'
  | 'rundown_events'
  | 'activities';

const UPSERT_ORDER: TableName[] = [
  'users',
  'weddings',
  'wedding_members',
  'milestones',
  'tasks',
  'vendors',
  'vendor_payments',
  'budgets',
  'expenses',
  'inspirations',
  'inspiration_media',
  'vendor_comparisons',
  'vendor_comparison_items',
  'vendor_comparison_criteria',
  'vendor_comparison_scores',
  'guests',
  'mahar_seserahan_items',
  'wedding_documents',
  'rundown_events',
  'activities',
];

const DELETE_ORDER: TableName[] = [...UPSERT_ORDER].reverse();

type RowRecord = Record<string, unknown> & { id: string };
type TableRowsMap = Record<TableName, RowRecord[]>;

function nullable(v: string | undefined | null): string | null {
  if (v === undefined || v === null) return null;
  const trimmed = String(v).trim();
  return trimmed ? trimmed : null;
}

function optStr(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v);
  return s ? s : undefined;
}

function toSupabaseTables(state: DatabaseState): TableRowsMap {
  const users: RowRecord[] = state.users.map((u) => ({
    id: u.id,
    email: u.email,
    full_name: u.fullName,
    avatar_url: nullable(u.avatarUrl),
    theme_preference: u.themePreference,
    password_hash: u.passwordHash,
    password_salt: u.passwordSalt,
    reset_code: nullable(u.resetCode),
    reset_expires_at: u.resetExpiresAt ?? null,
    created_at: u.createdAt,
    updated_at: u.updatedAt,
  }));

  const weddings: RowRecord[] = state.weddings.map((w) => ({
    id: w.id,
    owner_id: w.ownerId,
    bride_name: w.brideName,
    groom_name: w.groomName,
    couple_photo: nullable(w.couplePhoto),
    engagement_name: w.engagementName ?? 'Lamaran Kami',
    engagement_target_month: w.engagementTargetMonth ?? 'Januari 2027',
    engagement_status: w.engagementStatus ?? 'Persiapan',
    engagement_date: w.engagementDate ?? '',
    engagement_start_time: w.engagementStartTime ?? '',
    engagement_end_time: w.engagementEndTime ?? '',
    engagement_venue: w.engagementVenue ?? '',
    engagement_address: w.engagementAddress ?? '',
    engagement_event_type: w.engagementEventType ?? null,
    engagement_theme: w.engagementTheme ?? '',
    engagement_dress_code: w.engagementDressCode ?? '',
    engagement_expected_guests: w.engagementExpectedGuests ?? 0,
    engagement_groom_guests: w.engagementGroomGuests ?? 0,
    engagement_bride_guests: w.engagementBrideGuests ?? 0,
    engagement_notes: w.engagementNotes ?? '',
    estimated_engagement_budget: w.estimatedEngagementBudget ?? 0,
    wedding_name: w.weddingName ?? 'Hari Pernikahan Kami',
    wedding_target_month: w.weddingTargetMonth ?? 'Mei 2027',
    wedding_status: w.weddingStatus ?? 'Persiapan',
    wedding_date: w.weddingDate ?? '',
    akad_date: w.akadDate ?? '',
    reception_date: w.receptionDate ?? '',
    akad_location: w.akadLocation ?? '',
    reception_location: w.receptionLocation ?? '',
    estimated_guest_count: w.estimatedGuestCount ?? 0,
    wedding_theme: w.weddingTheme ?? '',
    wedding_dress_code: w.weddingDressCode ?? '',
    wedding_notes: w.weddingNotes ?? '',
    wedding_color_palette: w.weddingColorPalette ?? ['#F8F6F1', '#EAE3D8', '#9AA895', '#5C6D57'],
    estimated_total_budget: w.estimatedTotalBudget ?? 0,
    currency: w.currency || 'IDR',
    onboarding_completed: Boolean(w.onboardingCompleted),
    created_at: w.createdAt,
    updated_at: w.updatedAt,
  }));

  const wedding_members: RowRecord[] = state.weddingMembers.map((m) => ({
    id: m.id,
    wedding_id: m.weddingId,
    user_id: nullable(m.userId),
    email: m.email,
    name: m.name,
    role: m.role,
    relation_label: nullable(m.relationLabel),
    status: m.status,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  }));

  const milestones: RowRecord[] = state.milestones.map((ms) => ({
    id: ms.id,
    wedding_id: ms.weddingId,
    title: ms.title,
    description: ms.description || '',
    date: nullable(ms.date),
    target_label: nullable(ms.targetLabel),
    phase: ms.phase,
    event_type: ms.eventType ?? null,
    status: ms.status,
    is_custom: Boolean(ms.isCustom),
    order_index: ms.orderIndex ?? 0,
    created_at: ms.createdAt,
    updated_at: ms.updatedAt,
  }));

  const tasks: RowRecord[] = state.tasks.map((t) => ({
    id: t.id,
    wedding_id: t.weddingId,
    event_type: t.eventType,
    title: t.title,
    category: t.category,
    phase_label: nullable(t.phaseLabel),
    description: t.description || '',
    deadline: t.deadline || '',
    is_date_tbd: Boolean(t.isDateTbd),
    deadline_display: nullable(t.deadlineDisplay),
    priority: t.priority,
    status: t.status,
    assigned_person: t.assignedPerson || 'Bersama',
    reminder_enabled: Boolean(t.reminderEnabled),
    reminder_date: nullable(t.reminderDate),
    is_recurring: Boolean(t.isRecurring),
    notes: t.notes || '',
    created_at: t.createdAt,
    updated_at: t.updatedAt,
  }));

  const vendors: RowRecord[] = [];
  const vendor_payments: RowRecord[] = [];
  for (const v of state.vendors) {
    vendors.push({
      id: v.id,
      wedding_id: v.weddingId,
      name: v.name,
      category: v.category,
      event_association: v.eventAssociation,
      logo_url: nullable(v.logoUrl),
      cover_image: nullable(v.coverImage),
      portfolio_urls: v.portfolioUrls || [],
      contact_person: v.contactPerson || '',
      whatsapp_number: v.whatsappNumber || '',
      email: v.email || '',
      address: v.address || '',
      instagram_url: nullable(v.instagramUrl),
      website_url: nullable(v.websiteUrl),
      portfolio_url: nullable(v.portfolioUrl),
      quotation_price: v.quotationPrice || 0,
      negotiated_price: v.negotiatedPrice || 0,
      booking_date: nullable(v.bookingDate),
      dp_amount: v.dpAmount || 0,
      contract_url: nullable(v.contractUrl),
      package_details: v.packageDetails || '',
      payment_terms: v.paymentTerms || '',
      status: v.status,
      notes: v.notes || '',
      created_at: v.createdAt,
      updated_at: v.updatedAt,
    });
    for (const p of v.payments || []) {
      vendor_payments.push({
        id: p.id,
        wedding_id: p.weddingId || v.weddingId,
        vendor_id: v.id,
        event_type: p.eventType ?? null,
        label: p.label,
        amount: p.amount || 0,
        payment_date: p.paymentDate,
        payment_method: p.paymentMethod || 'Bank Transfer',
        receipt_url: nullable(p.receiptUrl),
        notes: p.notes || '',
        created_at: p.createdAt,
      });
    }
  }

  const budgets: RowRecord[] = state.budgets.map((b) => ({
    id: b.id,
    wedding_id: b.weddingId,
    event_type: b.eventType,
    name: b.name,
    category: b.category,
    planned_amount: b.plannedAmount || 0,
    actual_amount: b.actualAmount || 0,
    payment_status: b.paymentStatus,
    payment_date: nullable(b.paymentDate),
    vendor_id: nullable(b.vendorId),
    vendor_name: nullable(b.vendorName),
    notes: b.notes || '',
    receipt_url: nullable(b.receiptUrl),
    created_at: b.createdAt,
    updated_at: b.updatedAt,
  }));

  const expenses: RowRecord[] = state.expenses.map((e) => ({
    id: e.id,
    wedding_id: e.weddingId,
    event_type: e.eventType,
    budget_id: nullable(e.budgetId),
    name: e.name,
    category: e.category,
    amount: e.amount || 0,
    date: e.date,
    payment_method: e.paymentMethod,
    vendor_id: nullable(e.vendorId),
    vendor_name: nullable(e.vendorName),
    is_paid: Boolean(e.isPaid),
    receipt_image: nullable(e.receiptImage),
    notes: e.notes || '',
    created_at: e.createdAt,
    updated_at: e.updatedAt,
  }));

  const inspirations: RowRecord[] = [];
  const inspiration_media: RowRecord[] = [];
  for (const ins of state.inspirations) {
    inspirations.push({
      id: ins.id,
      wedding_id: ins.weddingId,
      title: ins.title,
      category: ins.category,
      event_scopes: ins.eventScopes || ['wedding'],
      collection_name: nullable(ins.collectionName),
      cover_image: ins.coverImage || '',
      reference_url: nullable(ins.referenceUrl),
      source_platform: ins.sourcePlatform,
      description: ins.description || '',
      dominant_colors: ins.dominantColors || [],
      estimated_budget: ins.estimatedBudget || 0,
      related_vendor_id: nullable(ins.relatedVendorId),
      related_vendor_name: nullable(ins.relatedVendorName),
      related_vendor_ids: ins.relatedVendorIds || [],
      related_vendor_names: ins.relatedVendorNames || [],
      personal_rating: ins.personalRating ?? 3,
      tags: ins.tags || [],
      status: ins.status,
      is_favorite: Boolean(ins.isFavorite),
      notes: ins.notes || '',
      created_at: ins.createdAt,
      updated_at: ins.updatedAt,
    });
    for (const m of ins.media || []) {
      inspiration_media.push({
        id: m.id,
        inspiration_id: ins.id,
        url: m.url,
        caption: nullable(m.caption),
        created_at: m.createdAt,
      });
    }
  }

  const vendor_comparisons: RowRecord[] = [];
  const vendor_comparison_items: RowRecord[] = [];
  const vendor_comparison_criteria: RowRecord[] = [];
  const vendor_comparison_scores: RowRecord[] = [];
  for (const c of state.comparisons) {
    vendor_comparisons.push({
      id: c.id,
      wedding_id: c.weddingId,
      name: c.name,
      category: c.category,
      related_event: c.relatedEvent,
      max_budget: c.maxBudget || 0,
      comparison_date: c.comparisonDate,
      status: c.status,
      final_selected_vendor_id: nullable(c.finalSelectedVendorId),
      selection_reason: nullable(c.selectionReason),
      notes: c.notes || '',
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    });
    for (const it of c.items || []) {
      vendor_comparison_items.push({
        id: it.id,
        comparison_id: c.id,
        vendor_id: it.vendorId,
        quoted_price: it.quotedPrice || 0,
        negotiated_price: it.negotiatedPrice ?? null,
        package_summary: it.packageSummary || '',
        facilities: it.facilities || '',
        payment_terms: it.paymentTerms || '',
      });
    }
    for (const cr of c.criteria || []) {
      vendor_comparison_criteria.push({
        id: cr.id,
        comparison_id: c.id,
        name: cr.name,
        weight: cr.weight,
        is_price_criterion: Boolean(cr.isPriceCriterion),
      });
    }
    for (const sc of c.scores || []) {
      vendor_comparison_scores.push({
        id: sc.id,
        comparison_id: c.id,
        vendor_id: sc.vendorId,
        criterion_id: sc.criterionId,
        rating: sc.rating || 0,
        notes: sc.notes || '',
        evidence_url: nullable(sc.evidenceUrl),
        evidence_image: nullable(sc.evidenceImage),
      });
    }
  }

  const guests: RowRecord[] = state.guests.map((g) => ({
    id: g.id,
    wedding_id: g.weddingId,
    event_type: g.eventType,
    name: g.name,
    category: g.category,
    side: g.side,
    phone: g.phone || '',
    address: g.address || '',
    invitation_qty: g.invitationQty || 1,
    attendees_count: g.attendeesCount ?? 1,
    invitation_status: g.invitationStatus,
    rsvp_status: g.rsvpStatus,
    table_number: g.tableNumber || '',
    notes: g.notes || '',
    created_at: g.createdAt,
    updated_at: g.updatedAt,
  }));

  const mahar_seserahan_items: RowRecord[] = state.items.map((it) => ({
    id: it.id,
    wedding_id: it.weddingId,
    event_type: it.eventType ?? null,
    name: it.name,
    category: it.category,
    description: it.description || '',
    quantity: it.quantity || 1,
    estimated_price: it.estimatedPrice || 0,
    actual_price: it.actualPrice || 0,
    product_url: nullable(it.productUrl),
    reference_image: nullable(it.referenceImage),
    purchase_status: it.purchaseStatus,
    assigned_person: it.assignedPerson || 'Pasangan',
    notes: it.notes || '',
    created_at: it.createdAt,
    updated_at: it.updatedAt,
  }));

  const wedding_documents: RowRecord[] = state.documents.map((d) => ({
    id: d.id,
    wedding_id: d.weddingId,
    name: d.name,
    document_type: d.documentType,
    owner: d.owner || 'Saya & Pasangan',
    issue_date: nullable(d.issueDate),
    expiration_date: nullable(d.expirationDate),
    submission_deadline: nullable(d.submissionDeadline),
    status: d.status,
    file_url: nullable(d.fileUrl),
    file_name: nullable(d.fileName),
    notes: d.notes || '',
    created_at: d.createdAt,
    updated_at: d.updatedAt,
  }));

  const rundown_events: RowRecord[] = state.events.map((ev) => ({
    id: ev.id,
    wedding_id: ev.weddingId,
    event_type: ev.eventType,
    name: ev.name,
    date: ev.date || '',
    start_time: ev.startTime || '',
    end_time: ev.endTime || '',
    location: ev.location || '',
    pic: ev.pic || '',
    related_vendor_id: nullable(ev.relatedVendorId),
    related_vendor_name: nullable(ev.relatedVendorName),
    description: ev.description || '',
    notes: nullable(ev.notes),
    status: ev.status,
    created_at: ev.createdAt,
    updated_at: ev.updatedAt,
  }));

  const activities: RowRecord[] = state.activities.map((a) => ({
    id: a.id,
    wedding_id: a.weddingId,
    event_type: a.eventType ?? null,
    type: a.type,
    title: a.title,
    detail: a.detail || '',
    timestamp: a.timestamp,
  }));

  return {
    users,
    weddings,
    wedding_members,
    milestones,
    tasks,
    vendors,
    vendor_payments,
    budgets,
    expenses,
    inspirations,
    inspiration_media,
    vendor_comparisons,
    vendor_comparison_items,
    vendor_comparison_criteria,
    vendor_comparison_scores,
    guests,
    mahar_seserahan_items,
    wedding_documents,
    rundown_events,
    activities,
  };
}

let lastSnapshot: Record<TableName, Map<string, string>> | null = null;
let syncQueue: Promise<void> = Promise.resolve();

function buildSnapshot(tables: TableRowsMap): Record<TableName, Map<string, string>> {
  const snap = {} as Record<TableName, Map<string, string>>;
  for (const name of UPSERT_ORDER) {
    const map = new Map<string, string>();
    for (const row of tables[name]) {
      map.set(row.id, JSON.stringify(row));
    }
    snap[name] = map;
  }
  return snap;
}

export async function loadStateFromSupabase(): Promise<DatabaseState | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const queries = await Promise.all([
    client.from('users').select('*'),
    client.from('weddings').select('*'),
    client.from('wedding_members').select('*'),
    client.from('milestones').select('*').order('order_index', { ascending: true }),
    client.from('tasks').select('*'),
    client.from('vendors').select('*'),
    client.from('vendor_payments').select('*'),
    client.from('budgets').select('*'),
    client.from('expenses').select('*'),
    client.from('inspirations').select('*'),
    client.from('inspiration_media').select('*'),
    client.from('vendor_comparisons').select('*'),
    client.from('vendor_comparison_items').select('*'),
    client.from('vendor_comparison_criteria').select('*'),
    client.from('vendor_comparison_scores').select('*'),
    client.from('guests').select('*'),
    client.from('mahar_seserahan_items').select('*'),
    client.from('wedding_documents').select('*'),
    client.from('rundown_events').select('*'),
    client.from('activities').select('*').order('timestamp', { ascending: false }),
  ]);

  const err = queries.find((q) => q.error)?.error;
  if (err) {
    throw new Error(`Supabase read failed: ${err.message}`);
  }

  const [
    uRows,
    wRows,
    mRows,
    msRows,
    tRows,
    vRows,
    vpRows,
    bRows,
    eRows,
    iRows,
    imRows,
    vcRows,
    vciRows,
    vccRows,
    vcsRows,
    gRows,
    msItemRows,
    docRows,
    evRows,
    actRows,
  ] = queries.map((q) => (q.data ?? []) as Record<string, unknown>[]);

  if (uRows.length === 0 || wRows.length === 0) {
    lastSnapshot = null;
    return null;
  }

  const users: StoredUser[] = uRows.map((r) => ({
    id: String(r.id),
    email: String(r.email),
    fullName: String(r.full_name),
    avatarUrl: optStr(r.avatar_url),
    themePreference: (r.theme_preference as StoredUser['themePreference']) || 'sage',
    passwordHash: String(r.password_hash),
    passwordSalt: String(r.password_salt),
    resetCode: optStr(r.reset_code),
    resetExpiresAt: r.reset_expires_at != null ? Number(r.reset_expires_at) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const weddings: Wedding[] = wRows.map((r) => ({
    id: String(r.id),
    ownerId: String(r.owner_id),
    brideName: String(r.bride_name),
    groomName: String(r.groom_name),
    couplePhoto: optStr(r.couple_photo),
    engagementName: optStr(r.engagement_name) || 'Lamaran Kami',
    engagementTargetMonth: optStr(r.engagement_target_month) || 'Januari 2027',
    engagementStatus: optStr(r.engagement_status) || 'Persiapan',
    engagementDate: String(r.engagement_date ?? ''),
    engagementStartTime: String(r.engagement_start_time ?? ''),
    engagementEndTime: String(r.engagement_end_time ?? ''),
    engagementVenue: String(r.engagement_venue ?? ''),
    engagementAddress: String(r.engagement_address ?? ''),
    engagementEventType: r.engagement_event_type as Wedding['engagementEventType'],
    engagementTheme: String(r.engagement_theme ?? ''),
    engagementDressCode: String(r.engagement_dress_code ?? ''),
    engagementExpectedGuests: Number(r.engagement_expected_guests ?? 0),
    engagementGroomGuests: Number(r.engagement_groom_guests ?? 0),
    engagementBrideGuests: Number(r.engagement_bride_guests ?? 0),
    engagementNotes: String(r.engagement_notes ?? ''),
    estimatedEngagementBudget: Number(r.estimated_engagement_budget ?? 0),
    weddingName: optStr(r.wedding_name) || 'Hari Pernikahan Kami',
    weddingTargetMonth: optStr(r.wedding_target_month) || 'Mei 2027',
    weddingStatus: optStr(r.wedding_status) || 'Persiapan',
    weddingDate: String(r.wedding_date ?? ''),
    akadDate: String(r.akad_date ?? ''),
    receptionDate: String(r.reception_date ?? ''),
    akadLocation: String(r.akad_location ?? ''),
    receptionLocation: String(r.reception_location ?? ''),
    estimatedGuestCount: Number(r.estimated_guest_count ?? 0),
    weddingTheme: String(r.wedding_theme ?? ''),
    weddingDressCode: String(r.wedding_dress_code ?? ''),
    weddingNotes: String(r.wedding_notes ?? ''),
    weddingColorPalette: Array.isArray(r.wedding_color_palette)
      ? (r.wedding_color_palette as string[])
      : ['#F8F6F1', '#EAE3D8', '#9AA895', '#5C6D57'],
    estimatedTotalBudget: Number(r.estimated_total_budget ?? 0),
    currency: 'IDR',
    onboardingCompleted: Boolean(r.onboarding_completed),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const weddingMembers: WeddingMember[] = mRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    userId: optStr(r.user_id),
    email: String(r.email),
    name: String(r.name),
    role: (r.role as WeddingMember['role']) || 'Partner',
    relationLabel: optStr(r.relation_label),
    status: (r.status as WeddingMember['status']) || 'Active',
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const milestones: Milestone[] = msRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    title: String(r.title),
    description: String(r.description ?? ''),
    date: optStr(r.date),
    targetLabel: optStr(r.target_label),
    phase: (r.phase as Milestone['phase']) || 'custom',
    eventType: r.event_type ? (r.event_type as Milestone['eventType']) : undefined,
    status: (r.status as Milestone['status']) || 'Upcoming',
    isCustom: Boolean(r.is_custom),
    orderIndex: Number(r.order_index ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const tasks: TaskItem[] = tRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: (r.event_type as TaskItem['eventType']) || 'wedding',
    title: String(r.title),
    category: (r.category as TaskItem['category']) || 'Lain-lain',
    phaseLabel: optStr(r.phase_label),
    description: String(r.description ?? ''),
    deadline: String(r.deadline ?? ''),
    isDateTbd: Boolean(r.is_date_tbd),
    deadlineDisplay: optStr(r.deadline_display),
    priority: (r.priority as TaskItem['priority']) || 'Sedang',
    status: (r.status as TaskItem['status']) || 'Belum dimulai',
    assignedPerson: String(r.assigned_person ?? 'Bersama'),
    reminderEnabled: Boolean(r.reminder_enabled),
    reminderDate: optStr(r.reminder_date),
    isRecurring: Boolean(r.is_recurring),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const paymentsByVendor = new Map<string, VendorPayment[]>();
  for (const r of vpRows) {
    const vid = String(r.vendor_id);
    const list = paymentsByVendor.get(vid) || [];
    list.push({
      id: String(r.id),
      weddingId: String(r.wedding_id),
      vendorId: vid,
      eventType: r.event_type ? (r.event_type as VendorPayment['eventType']) : undefined,
      label: String(r.label),
      amount: Number(r.amount ?? 0),
      paymentDate: String(r.payment_date),
      paymentMethod: String(r.payment_method ?? 'Bank Transfer'),
      receiptUrl: optStr(r.receipt_url),
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at),
    });
    paymentsByVendor.set(vid, list);
  }

  const vendors: Vendor[] = vRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    name: String(r.name),
    category: r.category as Vendor['category'],
    eventAssociation: (r.event_association as Vendor['eventAssociation']) || 'wedding',
    logoUrl: optStr(r.logo_url),
    coverImage: optStr(r.cover_image),
    portfolioUrls: Array.isArray(r.portfolio_urls) ? (r.portfolio_urls as string[]) : [],
    contactPerson: String(r.contact_person ?? ''),
    whatsappNumber: String(r.whatsapp_number ?? ''),
    email: String(r.email ?? ''),
    address: String(r.address ?? ''),
    instagramUrl: optStr(r.instagram_url),
    websiteUrl: optStr(r.website_url),
    portfolioUrl: optStr(r.portfolio_url),
    quotationPrice: Number(r.quotation_price ?? 0),
    negotiatedPrice: Number(r.negotiated_price ?? 0),
    bookingDate: optStr(r.booking_date),
    dpAmount: Number(r.dp_amount ?? 0),
    contractUrl: optStr(r.contract_url),
    packageDetails: String(r.package_details ?? ''),
    paymentTerms: String(r.payment_terms ?? ''),
    status: (r.status as Vendor['status']) || 'Prospect',
    notes: String(r.notes ?? ''),
    payments: paymentsByVendor.get(String(r.id)) || [],
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const budgets: BudgetItem[] = bRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: (r.event_type as BudgetItem['eventType']) || 'wedding',
    name: String(r.name),
    category: r.category as BudgetItem['category'],
    plannedAmount: Number(r.planned_amount ?? 0),
    actualAmount: Number(r.actual_amount ?? 0),
    paymentStatus: (r.payment_status as BudgetItem['paymentStatus']) || 'Unpaid',
    paymentDate: optStr(r.payment_date),
    vendorId: optStr(r.vendor_id),
    vendorName: optStr(r.vendor_name),
    notes: String(r.notes ?? ''),
    receiptUrl: optStr(r.receipt_url),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const expenses: ExpenseItem[] = eRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: (r.event_type as ExpenseItem['eventType']) || 'wedding',
    budgetId: optStr(r.budget_id),
    name: String(r.name),
    category: r.category as ExpenseItem['category'],
    amount: Number(r.amount ?? 0),
    date: String(r.date),
    paymentMethod: (r.payment_method as ExpenseItem['paymentMethod']) || 'Bank Transfer',
    vendorId: optStr(r.vendor_id),
    vendorName: optStr(r.vendor_name),
    isPaid: Boolean(r.is_paid),
    receiptImage: optStr(r.receipt_image),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const mediaByInsp = new Map<string, InspirationMedia[]>();
  for (const r of imRows) {
    const iid = String(r.inspiration_id);
    const list = mediaByInsp.get(iid) || [];
    list.push({
      id: String(r.id),
      inspirationId: iid,
      url: String(r.url),
      caption: optStr(r.caption),
      createdAt: String(r.created_at),
    });
    mediaByInsp.set(iid, list);
  }

  const inspirations: Inspiration[] = iRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    title: String(r.title),
    category: r.category as Inspiration['category'],
    eventScopes: Array.isArray(r.event_scopes)
      ? (r.event_scopes as Inspiration['eventScopes'])
      : ['wedding'],
    collectionName: optStr(r.collection_name),
    coverImage: String(r.cover_image ?? ''),
    media: mediaByInsp.get(String(r.id)) || [],
    referenceUrl: optStr(r.reference_url),
    sourcePlatform: (r.source_platform as Inspiration['sourcePlatform']) || 'Upload',
    description: String(r.description ?? ''),
    dominantColors: Array.isArray(r.dominant_colors) ? (r.dominant_colors as string[]) : [],
    estimatedBudget: Number(r.estimated_budget ?? 0),
    relatedVendorId: optStr(r.related_vendor_id),
    relatedVendorName: optStr(r.related_vendor_name),
    relatedVendorIds: Array.isArray(r.related_vendor_ids) ? (r.related_vendor_ids as string[]) : [],
    relatedVendorNames: Array.isArray(r.related_vendor_names) ? (r.related_vendor_names as string[]) : [],
    personalRating: Number(r.personal_rating ?? 3),
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    status: (r.status as Inspiration['status']) || 'Ide',
    isFavorite: Boolean(r.is_favorite),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const itemsByComp = new Map<string, VendorComparisonItem[]>();
  for (const r of vciRows) {
    const cid = String(r.comparison_id);
    const list = itemsByComp.get(cid) || [];
    list.push({
      id: String(r.id),
      comparisonId: cid,
      vendorId: String(r.vendor_id),
      quotedPrice: Number(r.quoted_price ?? 0),
      negotiatedPrice: r.negotiated_price != null ? Number(r.negotiated_price) : undefined,
      packageSummary: String(r.package_summary ?? ''),
      facilities: String(r.facilities ?? ''),
      paymentTerms: String(r.payment_terms ?? ''),
    });
    itemsByComp.set(cid, list);
  }

  const criteriaByComp = new Map<string, VendorComparisonCriterion[]>();
  for (const r of vccRows) {
    const cid = String(r.comparison_id);
    const list = criteriaByComp.get(cid) || [];
    list.push({
      id: String(r.id),
      comparisonId: cid,
      name: String(r.name),
      weight: Number(r.weight ?? 0),
      isPriceCriterion: Boolean(r.is_price_criterion),
    });
    criteriaByComp.set(cid, list);
  }

  const scoresByComp = new Map<string, VendorComparisonScore[]>();
  for (const r of vcsRows) {
    const cid = String(r.comparison_id);
    const list = scoresByComp.get(cid) || [];
    list.push({
      id: String(r.id),
      comparisonId: cid,
      vendorId: String(r.vendor_id),
      criterionId: String(r.criterion_id),
      rating: Number(r.rating ?? 0),
      notes: String(r.notes ?? ''),
      evidenceUrl: optStr(r.evidence_url),
      evidenceImage: optStr(r.evidence_image),
    });
    scoresByComp.set(cid, list);
  }

  const comparisons: VendorComparison[] = vcRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    name: String(r.name),
    category: r.category as VendorComparison['category'],
    relatedEvent: (r.related_event as VendorComparison['relatedEvent']) || 'wedding',
    maxBudget: Number(r.max_budget ?? 0),
    comparisonDate: String(r.comparison_date),
    status: (r.status as VendorComparison['status']) || 'Active',
    finalSelectedVendorId: optStr(r.final_selected_vendor_id),
    selectionReason: optStr(r.selection_reason),
    notes: String(r.notes ?? ''),
    items: itemsByComp.get(String(r.id)) || [],
    criteria: criteriaByComp.get(String(r.id)) || [],
    scores: scoresByComp.get(String(r.id)) || [],
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const guests: Guest[] = gRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: (r.event_type as Guest['eventType']) || 'wedding',
    name: String(r.name),
    category: (r.category as Guest['category']) || 'Family',
    side: (r.side as Guest['side']) || 'Both',
    phone: String(r.phone ?? ''),
    address: String(r.address ?? ''),
    invitationQty: Number(r.invitation_qty ?? 1),
    attendeesCount: Number(r.attendees_count ?? 1),
    invitationStatus: (r.invitation_status as Guest['invitationStatus']) || 'Not Sent',
    rsvpStatus: (r.rsvp_status as Guest['rsvpStatus']) || 'Pending',
    tableNumber: String(r.table_number ?? ''),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const items: MaharSeserahanItem[] = msItemRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: r.event_type ? (r.event_type as MaharSeserahanItem['eventType']) : undefined,
    name: String(r.name),
    category: (r.category as MaharSeserahanItem['category']) || 'Seserahan Bride',
    description: String(r.description ?? ''),
    quantity: Number(r.quantity ?? 1),
    estimatedPrice: Number(r.estimated_price ?? 0),
    actualPrice: Number(r.actual_price ?? 0),
    productUrl: optStr(r.product_url),
    referenceImage: optStr(r.reference_image),
    purchaseStatus: (r.purchase_status as MaharSeserahanItem['purchaseStatus']) || 'Not Bought',
    assignedPerson: String(r.assigned_person ?? 'Pasangan'),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const documents: WeddingDocument[] = docRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    name: String(r.name),
    documentType: (r.document_type as WeddingDocument['documentType']) || 'KUA / Civil',
    owner: String(r.owner ?? 'Saya & Pasangan'),
    issueDate: optStr(r.issue_date),
    expirationDate: optStr(r.expiration_date),
    submissionDeadline: optStr(r.submission_deadline),
    status: (r.status as WeddingDocument['status']) || 'Pending',
    fileUrl: optStr(r.file_url),
    fileName: optStr(r.file_name),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const events: RundownEvent[] = evRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: (r.event_type as RundownEvent['eventType']) || 'wedding',
    name: String(r.name),
    date: String(r.date ?? ''),
    startTime: String(r.start_time ?? ''),
    endTime: String(r.end_time ?? ''),
    location: String(r.location ?? ''),
    pic: String(r.pic ?? ''),
    relatedVendorId: optStr(r.related_vendor_id),
    relatedVendorName: optStr(r.related_vendor_name),
    description: String(r.description ?? ''),
    notes: optStr(r.notes),
    status: (r.status as RundownEvent['status']) || 'Scheduled',
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const activities: ActivityEntry[] = actRows.map((r) => ({
    id: String(r.id),
    weddingId: String(r.wedding_id),
    eventType: r.event_type ? (r.event_type as ActivityEntry['eventType']) : undefined,
    type: r.type as ActivityEntry['type'],
    title: String(r.title),
    detail: String(r.detail ?? ''),
    timestamp: String(r.timestamp),
  }));

  const state: DatabaseState = {
    seedVersion: 2,
    users,
    weddings,
    weddingMembers,
    milestones,
    tasks,
    budgets,
    expenses,
    inspirations,
    vendors,
    comparisons,
    guests,
    items,
    documents,
    events,
    activities,
  };

  lastSnapshot = buildSnapshot(toSupabaseTables(state));
  return state;
}

async function applyDiffToSupabase(client: SupabaseClient, state: DatabaseState): Promise<void> {
  const nextTables = toSupabaseTables(state);
  const prevSnap = lastSnapshot;

  for (const table of UPSERT_ORDER) {
    const rows = nextTables[table];
    const prevMap = prevSnap?.[table];
    const dirtyRows = prevMap
      ? rows.filter((row) => prevMap.get(row.id) !== JSON.stringify(row))
      : rows;

    for (let i = 0; i < dirtyRows.length; i += 200) {
      const chunk = dirtyRows.slice(i, i + 200);
      const { error } = await client.from(table).upsert(chunk, { onConflict: 'id' });
      if (error) {
        throw new Error(`Supabase upsert error on ${table}: ${error.message}`);
      }
    }
  }

  if (prevSnap) {
    for (const table of DELETE_ORDER) {
      const nextIds = new Set(nextTables[table].map((r) => r.id));
      const deletedIds: string[] = [];
      for (const oldId of prevSnap[table].keys()) {
        if (!nextIds.has(oldId)) deletedIds.push(oldId);
      }
      for (let i = 0; i < deletedIds.length; i += 200) {
        const chunk = deletedIds.slice(i, i + 200);
        const { error } = await client.from(table).delete().in('id', chunk);
        if (error) {
          throw new Error(`Supabase delete error on ${table}: ${error.message}`);
        }
      }
    }
  }

  lastSnapshot = buildSnapshot(nextTables);
}

let pendingSyncError: Error | null = null;

export function enqueueSupabaseSync(state: DatabaseState): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return Promise.resolve();
  // Deep clone to snapshot state cleanly for async queue
  const snapshotCopy = structuredClone(state);
  syncQueue = syncQueue
    .then(() => applyDiffToSupabase(client, snapshotCopy))
    .catch((err) => {
      console.error('Supabase sync error:', err);
      pendingSyncError = err instanceof Error ? err : new Error(String(err));
      // The failed rows were never written, so the snapshot no longer matches
      // Supabase: forget it so the next sync upserts everything again.
      lastSnapshot = null;
    });
  return syncQueue;
}

export function flushSupabaseSync(): Promise<void> {
  return syncQueue;
}

/**
 * Waits for queued writes and returns (then clears) the error of any write
 * that failed since the last call, so the caller can report it instead of
 * the change silently disappearing on the next reload.
 */
export async function flushSupabaseSyncAndTakeError(): Promise<Error | null> {
  await syncQueue;
  const err = pendingSyncError;
  pendingSyncError = null;
  return err;
}
