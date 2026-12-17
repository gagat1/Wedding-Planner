import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'md:max-w-xl',
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
      <div
        className="fixed inset-0 bg-[#393737]/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 w-full ${maxWidthClass} bg-[#FFFFFF] rounded-t-3xl md:rounded-3xl shadow-[0_4px_20px_rgba(0,0,0,0.08)] flex flex-col max-h-[90dvh] overflow-hidden`}
      >
        <div className="md:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#393737]/15" />
        </div>

        <div className="flex items-start justify-between gap-4 px-5 pt-3 pb-3 md:pt-5 border-b border-[#393737]/10 shrink-0">
          <div className="min-w-0">
            <h2 className="font-editorial text-xl md:text-2xl text-[#393737] truncate">{title}</h2>
            {subtitle && <p className="text-xs text-[#89847D] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[#89847D] hover:text-[#393737] hover:bg-[#F8F6F1] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-[#393737]/10 bg-[#F8F6F1]/70 pb-safe shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
