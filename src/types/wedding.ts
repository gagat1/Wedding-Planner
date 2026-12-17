export type EventScope = 'engagement' | 'wedding';
export type VendorEventAssociation = 'engagement' | 'wedding' | 'both';
export type InspirationEventScope = 'engagement' | 'wedding' | 'general';

export type EngagementEventType =
  | 'Intimate Family Gathering'
  | 'Traditional Engagement'
  | 'Formal Engagement'
  | 'Engagement Party'
  | 'Engagement with Decoration';

export type TaskCategory =
  | 'Perencanaan'
  | 'Konsep & Dekorasi'
  | 'Anggaran'
  | 'Venue'
  | 'Dekorasi'
  | 'Catering'
  | 'Busana'
  | 'MUA'
  | 'Dokumentasi'
  | 'Cincin & Seserahan'
  | 'Undangan'
  | 'Tamu'
  | 'Administrasi'
  | 'Hiburan'
  | 'Transportasi'
  | 'Perlengkapan'
  | 'Vendor'
  | 'Rundown'
  | 'Hari Acara'
  | 'Lain-lain';

export type TaskStatus =
  | 'Belum dimulai'
  | 'Sedang dikerjakan'
  | 'Selesai'
  | 'Terlambat';

export type TaskPriority = 'Tinggi' | 'Sedang' | 'Rendah';

export type EngagementBudgetCategory =
  | 'Venue/tempat'
  | 'Dekorasi'
  | 'Catering/konsumsi'
  | 'Pakaian'
  | 'Cincin atau perlengkapan simbolis'
  | 'Seserahan'
  | 'Dokumentasi'
  | 'Transportasi'
  | 'Lain-lain';

export type WeddingBudgetCategory =
  | 'Venue'
  | 'Catering'
  | 'Dekorasi'
  | 'MUA'
  | 'Busana pengantin'
  | 'Dokumentasi'
  | 'Cincin'
  | 'Undangan'
  | 'Administrasi'
  | 'Hiburan'
  | 'Transportasi dan akomodasi'
  | 'Souvenir'
  | 'Kebutuhan keluarga'
  | 'Dana cadangan'
  | 'Lain-lain';

export type BudgetCategory = EngagementBudgetCategory | WeddingBudgetCategory;

export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid';

export type InspirationCategory =
  | 'Dekorasi'
  | 'Busana & Kebaya'
  | 'Venue'
  | 'Cincin & Mahar'
  | 'Seserahan'
  | 'MUA & Rambut'
  | 'Undangan & Souvenir'
  | 'Dokumentasi'
  | 'Catering & Kue'
  | 'Lain-lain';

export type InspirationStatus = 'Ide' | 'Dipertimbangkan' | 'Dipilih';

export type SourcePlatform = 'Pinterest' | 'Instagram' | 'TikTok' | 'Website' | 'Upload';

export type VendorCategory =
  | 'Venue'
  | 'Catering'
  | 'Dekorasi'
  | 'Fotografer'
  | 'Videografer'
  | 'MUA'
  | 'Busana'
  | 'Cincin'
  | 'Undangan'
  | 'Souvenir'
  | 'Hiburan'
  | 'Transportasi';

export type VendorStatus =
  | 'Prospect'
  | 'Contacted'
  | 'Quotation Received'
  | 'Negotiating'
  | 'Shortlisted'
  | 'Booked'
  | 'Rejected';

export type RsvpStatus = 'Pending' | 'Attending' | 'Not Attending';
export type InvitationStatus = 'Not Sent' | 'Sent' | 'Delivered';
export type GuestSide = 'Bride' | 'Groom' | 'Both';

export type PurchaseStatus = 'Not Bought' | 'Ordered' | 'Purchased' | 'Wrapped';
export type DocumentStatus = 'Pending' | 'In Progress' | 'Submitted' | 'Verified';
export type EventStatus = 'Scheduled' | 'Confirmed' | 'In Progress' | 'Completed';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  themePreference: 'sage' | 'champagne' | 'olive';
  createdAt: string;
  updatedAt: string;
}

export interface Wedding {
  id: string;
  ownerId: string;
  brideName: string;
  groomName: string;
  couplePhoto?: string;

  // Engagement profile fields
  engagementName?: string;
  engagementTargetMonth?: string;
  engagementStatus?: string;
  engagementDate?: string; // YYYY-MM-DD or ''
  engagementStartTime?: string;
  engagementEndTime?: string;
  engagementVenue?: string;
  engagementAddress?: string;
  engagementEventType?: EngagementEventType;
  engagementTheme?: string;
  engagementDressCode?: string;
  engagementExpectedGuests?: number;
  engagementGroomGuests?: number;
  engagementBrideGuests?: number;
  engagementNotes?: string;
  estimatedEngagementBudget: number;

  // Wedding profile fields
  weddingName?: string;
  weddingTargetMonth?: string;
  weddingStatus?: string;
  weddingDate: string; // YYYY-MM-DD or '' if unset
  akadDate?: string;
  receptionDate?: string;
  akadLocation?: string;
  receptionLocation?: string;
  estimatedGuestCount: number;
  weddingTheme?: string;
  weddingDressCode?: string;
  weddingNotes?: string;
  weddingColorPalette: string[];
  estimatedTotalBudget: number;
  currency: 'IDR';
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WeddingMember {
  id: string;
  weddingId: string;
  userId?: string;
  email: string;
  name: string;
  role: 'Owner' | 'Partner' | 'Viewer';
  relationLabel?: string;
  status: 'Active' | 'Invited';
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  weddingId: string;
  title: string;
  description: string;
  date?: string;
  targetLabel?: string;
  phase: 'engagement_planning' | 'engagement_day' | 'wedding_planning' | 'wedding_day' | 'custom';
  eventType?: EventScope;
  status: 'Completed' | 'In Progress' | 'Upcoming';
  isCustom: boolean;
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  weddingId: string;
  eventType: EventScope;
  title: string;
  category: TaskCategory;
  phaseLabel?: string;
  description: string;
  deadline: string; // YYYY-MM-DD
  isDateTbd?: boolean;
  deadlineDisplay?: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignedPerson: string; // 'Saya' | 'Pasangan' | 'Bersama' | custom
  reminderEnabled?: boolean;
  reminderDate?: string;
  isRecurring?: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetItem {
  id: string;
  weddingId: string;
  eventType: EventScope;
  name: string;
  category: BudgetCategory;
  plannedAmount: number;
  actualAmount: number;
  paymentStatus: PaymentStatus;
  paymentDate?: string;
  vendorId?: string;
  vendorName?: string;
  notes: string;
  receiptUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseItem {
  id: string;
  weddingId: string;
  eventType: EventScope;
  budgetId?: string;
  name: string;
  category: BudgetCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: 'Bank Transfer' | 'Virtual Account' | 'QRIS' | 'Cash' | 'Credit Card';
  vendorId?: string;
  vendorName?: string;
  isPaid: boolean;
  receiptImage?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface InspirationMedia {
  id: string;
  inspirationId: string;
  url: string;
  caption?: string;
  createdAt: string;
}

export interface Inspiration {
  id: string;
  weddingId: string;
  title: string;
  category: InspirationCategory;
  eventScopes: InspirationEventScope[];
  collectionName?: string;
  coverImage: string;
  media: InspirationMedia[];
  referenceUrl?: string;
  sourcePlatform: SourcePlatform;
  description: string;
  dominantColors: string[];
  estimatedBudget: number;
  relatedVendorId?: string;
  relatedVendorName?: string;
  relatedVendorIds: string[];
  relatedVendorNames: string[];
  personalRating: number; // 1-5
  tags: string[];
  status: InspirationStatus;
  isFavorite: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface VendorPayment {
  id: string;
  weddingId: string;
  vendorId: string;
  eventType?: EventScope;
  label: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  receiptUrl?: string;
  notes: string;
  createdAt: string;
}

export interface Vendor {
  id: string;
  weddingId: string;
  name: string;
  category: VendorCategory;
  eventAssociation: VendorEventAssociation;
  logoUrl?: string;
  coverImage?: string;
  portfolioUrls: string[];
  contactPerson: string;
  whatsappNumber: string;
  email: string;
  address: string;
  instagramUrl?: string;
  websiteUrl?: string;
  portfolioUrl?: string;
  quotationPrice: number;
  negotiatedPrice: number;
  bookingDate?: string;
  dpAmount: number;
  contractUrl?: string;
  packageDetails: string;
  paymentTerms: string;
  status: VendorStatus;
  notes: string;
  payments: VendorPayment[];
  createdAt: string;
  updatedAt: string;
}

export interface VendorComparisonCriterion {
  id: string;
  comparisonId: string;
  name: string;
  weight: number; // percentage 0-100, total must equal 100
  isPriceCriterion?: boolean;
}

export interface VendorComparisonScore {
  id: string;
  comparisonId: string;
  vendorId: string;
  criterionId: string;
  rating: number; // 1-5
  notes: string;
  evidenceUrl?: string;
  evidenceImage?: string;
}

export interface VendorComparisonItem {
  id: string;
  comparisonId: string;
  vendorId: string;
  quotedPrice: number;
  negotiatedPrice?: number;
  packageSummary: string;
  facilities: string;
  paymentTerms: string;
}

export interface VendorComparison {
  id: string;
  weddingId: string;
  name: string;
  category: VendorCategory;
  relatedEvent: VendorEventAssociation;
  maxBudget: number;
  comparisonDate: string;
  status: 'Draft' | 'Active' | 'Finalized';
  finalSelectedVendorId?: string;
  selectionReason?: string;
  notes: string;
  items: VendorComparisonItem[];
  criteria: VendorComparisonCriterion[];
  scores: VendorComparisonScore[];
  createdAt: string;
  updatedAt: string;
}

export interface Guest {
  id: string;
  weddingId: string;
  eventType: EventScope;
  name: string;
  category: 'Family' | 'Close Friend' | 'Colleague' | 'VIP' | 'Neighbor' | 'Other';
  side: GuestSide;
  phone: string;
  address: string;
  invitationQty: number;
  attendeesCount: number;
  invitationStatus: InvitationStatus;
  rsvpStatus: RsvpStatus;
  tableNumber: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaharSeserahanItem {
  id: string;
  weddingId: string;
  eventType?: EventScope;
  name: string;
  category: 'Mahar' | 'Seserahan Bride' | 'Seserahan Groom' | 'Box & Wrapping';
  description: string;
  quantity: number;
  estimatedPrice: number;
  actualPrice: number;
  productUrl?: string;
  referenceImage?: string;
  purchaseStatus: PurchaseStatus;
  assignedPerson: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WeddingDocument {
  id: string;
  weddingId: string;
  name: string;
  documentType: 'KUA / Civil' | 'Venue Contract' | 'Vendor Agreement' | 'Health & Lab' | 'Identity' | 'Other';
  owner: string;
  issueDate?: string;
  expirationDate?: string;
  submissionDeadline?: string;
  status: DocumentStatus;
  fileUrl?: string;
  fileName?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface RundownEvent {
  id: string;
  weddingId: string;
  eventType: EventScope;
  name: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location: string;
  pic: string;
  relatedVendorId?: string;
  relatedVendorName?: string;
  description: string;
  notes?: string;
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEntry {
  id: string;
  weddingId: string;
  eventType?: EventScope | 'journey';
  type: 'expense' | 'vendor' | 'task' | 'inspiration' | 'guest' | 'comparison' | 'milestone';
  title: string;
  detail: string;
  timestamp: string;
}

export interface UpcomingPaymentItem {
  id: string;
  kind: 'expense' | 'vendor';
  eventType: EventScope | 'both';
  title: string;
  subtitle: string;
  amount: number;
  dueDate?: string;
}

export interface DashboardSummary {
  wedding: Wedding;
  engagementDaysRemaining: number | null;
  weddingDaysRemaining: number | null;
  daysRemaining: number;
  tasks: {
    total: number;
    completed: number;
    pending: number;
    overdue: number;
    progressPercent: number;
    engagementTotal: number;
    engagementCompleted: number;
    engagementProgressPercent: number;
    weddingTotal: number;
    weddingCompleted: number;
    weddingProgressPercent: number;
    upcoming: TaskItem[];
    nearDeadline: TaskItem[];
    overdueList: TaskItem[];
  };
  budget: {
    estimatedEngagementBudget: number;
    estimatedTotalBudget: number;
    engagementPlanned: number;
    engagementActual: number;
    weddingPlanned: number;
    weddingActual: number;
    totalPlanned: number;
    totalActual: number;
    remaining: number;
    paidAmount: number;
    unpaidAmount: number;
    unpaidVendorRemaining: number;
    utilizationPercent: number;
    engagementUtilizationPercent: number;
    weddingUtilizationPercent: number;
    unpaidExpensesCount: number;
  };
  upcomingVendorPayments: UpcomingPaymentItem[];
  counts: {
    inspirations: number;
    vendors: number;
    bookedVendors: number;
    guestsInvited: number;
    guestsAttending: number;
  };
  recentActivities: ActivityEntry[];
}
