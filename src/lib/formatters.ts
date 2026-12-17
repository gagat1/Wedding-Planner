import type { Vendor, VendorComparison } from '../types/wedding.ts';

export function formatIDR(amount: number | undefined | null): string {
  const num = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatCompactIDR(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `Rp ${(amount / 1_000_000_000).toFixed(1).replace(/\.0$/, '')} M`;
  }
  if (amount >= 1_000_000) {
    return `Rp ${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')} jt`;
  }
  if (amount >= 1_000) {
    return `Rp ${Math.round(amount / 1_000)} rb`;
  }
  return formatIDR(amount);
}

export function formatDateID(
  dateStr?: string | null,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  if (!dateStr) return '—';
  const parsed = dateStr.length === 10 ? new Date(`${dateStr}T12:00:00+07:00`) : new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    ...options,
  }).format(parsed);
}

export function todayJakartaISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function daysUntilJakarta(targetDateISO?: string): number {
  if (!targetDateISO) return 0;
  const todayStr = todayJakartaISO();
  const today = new Date(`${todayStr}T00:00:00+07:00`).getTime();
  const target = new Date(`${targetDateISO}T00:00:00+07:00`).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - today) / (1000 * 60 * 60 * 24)));
}

export function daysUntilJakartaNullable(targetDateISO?: string | null): number | null {
  if (!targetDateISO || !targetDateISO.trim()) return null;
  const todayStr = todayJakartaISO();
  const today = new Date(`${todayStr}T00:00:00+07:00`).getTime();
  const target = new Date(`${targetDateISO}T00:00:00+07:00`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.max(0, Math.ceil((target - today) / (1000 * 60 * 60 * 24)));
}

export function isTaskOverdue(
  task: { status: string; deadline?: string; isDateTbd?: boolean },
  todayISO = todayJakartaISO(),
): boolean {
  if (task.status === 'Selesai') return false;
  if (task.isDateTbd) return false;
  if (!task.deadline || !task.deadline.trim()) return false;
  return task.deadline < todayISO;
}

export function getEffectiveTaskStatus(
  task: { status: string; deadline?: string; isDateTbd?: boolean },
  todayISO = todayJakartaISO(),
): 'Belum dimulai' | 'Sedang dikerjakan' | 'Selesai' | 'Terlambat' {
  if (task.status === 'Selesai') return 'Selesai';
  if (isTaskOverdue(task, todayISO)) return 'Terlambat';
  if (task.status === 'Sedang dikerjakan') return 'Sedang dikerjakan';
  return 'Belum dimulai';
}

export function formatTaskDeadline(task: {
  deadline?: string;
  isDateTbd?: boolean;
  deadlineDisplay?: string;
}): string {
  if (task.isDateTbd && task.deadlineDisplay) return task.deadlineDisplay;
  if (!task.deadline) return task.deadlineDisplay || 'Menunggu tanggal ditentukan';
  return formatDateID(task.deadline);
}

export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatWhatsAppUrl(phone?: string | null, coupleLabel?: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 8) return null;
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  const text = coupleLabel
    ? `?text=${encodeURIComponent(`Halo, kami ${coupleLabel} ingin menanyakan ketersediaan untuk acara pernikahan kami.`)}`
    : '';
  return `https://wa.me/${normalized}${text}`;
}

export interface CalculatedVendorResult {
  vendorId: string;
  vendorName: string;
  quotedPrice: number;
  weightedScore: number; // out of 5.00
  normalizedPriceScore: number; // 1-5 based on budget & price
  breakdown: {
    criterionId: string;
    criterionName: string;
    weight: number;
    effectiveRating: number;
    weightedPoints: number;
  }[];
  isWithinBudget: boolean;
}

export function normalizePriceToRating(quotedPrice: number, maxBudget: number): number {
  if (!maxBudget || maxBudget <= 0 || !quotedPrice || quotedPrice <= 0) return 3;
  const ratio = quotedPrice / maxBudget;
  if (ratio <= 0.75) return 5;
  if (ratio <= 0.9) return 4.5;
  if (ratio <= 1.0) return 4;
  if (ratio <= 1.15) return 3;
  if (ratio <= 1.3) return 2;
  return 1;
}

export function calculateComparisonResults(
  comparison: VendorComparison,
  vendors: Vendor[],
): CalculatedVendorResult[] {
  return comparison.items
    .map((item) => {
      const vendor = vendors.find((v) => v.id === item.vendorId);
      const priceScore = normalizePriceToRating(item.quotedPrice, comparison.maxBudget);

      let totalWeighted = 0;
      const breakdown = comparison.criteria.map((criterion) => {
        const stored = comparison.scores.find(
          (s) => s.vendorId === item.vendorId && s.criterionId === criterion.id,
        );
        const manualRating = stored?.rating ?? 0;
        const effectiveRating =
          criterion.isPriceCriterion && manualRating === 0
            ? priceScore
            : manualRating > 0
              ? manualRating
              : 0;
        const weightedPoints = (effectiveRating * criterion.weight) / 100;
        totalWeighted += weightedPoints;
        return {
          criterionId: criterion.id,
          criterionName: criterion.name,
          weight: criterion.weight,
          effectiveRating,
          weightedPoints,
        };
      });

      return {
        vendorId: item.vendorId,
        vendorName: vendor?.name ?? 'Unknown Vendor',
        quotedPrice: item.quotedPrice,
        weightedScore: Number(totalWeighted.toFixed(2)),
        normalizedPriceScore: priceScore,
        breakdown,
        isWithinBudget: comparison.maxBudget <= 0 || item.quotedPrice <= comparison.maxBudget,
      };
    })
    .sort((a, b) => b.weightedScore - a.weightedScore);
}
