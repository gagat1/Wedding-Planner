import type {
  DocumentStatus,
  GuestSide,
  InvitationStatus,
  PaymentStatus,
  RsvpStatus,
  VendorStatus,
} from '../types/wedding.ts';

/** Label tampilan berbahasa Indonesia untuk nilai enum yang disimpan dalam bahasa Inggris. */
export const VENDOR_STATUS_LABEL: Record<VendorStatus, string> = {
  Prospect: 'Calon',
  Contacted: 'Sudah Dihubungi',
  'Quotation Received': 'Penawaran Masuk',
  Negotiating: 'Negosiasi',
  Shortlisted: 'Kandidat',
  Booked: 'Booked',
  Rejected: 'Ditolak',
};

export const GUEST_SIDE_LABEL: Record<GuestSide, string> = {
  Bride: 'Mempelai Wanita',
  Groom: 'Mempelai Pria',
  Both: 'Bersama',
};

export const GUEST_CATEGORY_LABEL: Record<string, string> = {
  Family: 'Keluarga',
  'Close Friend': 'Sahabat',
  Colleague: 'Rekan Kerja',
  VIP: 'VIP',
  Neighbor: 'Tetangga',
  Other: 'Lainnya',
};

export const INVITATION_STATUS_LABEL: Record<InvitationStatus, string> = {
  'Not Sent': 'Belum Dikirim',
  Sent: 'Terkirim',
  Delivered: 'Diterima',
};

export const RSVP_STATUS_LABEL: Record<RsvpStatus, string> = {
  Pending: 'Menunggu',
  Attending: 'Hadir',
  'Not Attending': 'Tidak Hadir',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  Unpaid: 'Belum Bayar',
  Partial: 'DP / Cicilan',
  Paid: 'Lunas',
};

export const MILESTONE_STATUS_LABEL: Record<string, string> = {
  Completed: 'Selesai',
  'In Progress': 'Berjalan',
  Upcoming: 'Akan Datang',
};

export const DOCUMENT_STATUS_TEXT: Record<DocumentStatus, string> = {
  Pending: 'Belum Diurus',
  'In Progress': 'Sedang Diurus',
  Submitted: 'Sudah Diserahkan',
  Verified: 'Terverifikasi',
};

export function labelOf(map: Record<string, string>, value: string | undefined | null): string {
  if (!value) return '';
  return map[value] ?? value;
}
