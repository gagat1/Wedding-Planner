import { BottomSheet } from './BottomSheet.tsx';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
  destructive?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Hapus',
  loading = false,
  destructive = true,
}: ConfirmDialogProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      maxWidthClass="md:max-w-md"
      footer={
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="min-h-[44px] px-5 rounded-full border border-[#393737]/15 text-sm font-medium text-[#393737] hover:bg-[#EAE3D8]/40 transition-colors whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`min-h-[44px] px-6 rounded-full text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              destructive
                ? 'bg-[#8F4A42] hover:bg-[#7A3D36]'
                : 'bg-[var(--accent-primary)] hover:opacity-90'
            }`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      }
    >
      <p className="text-sm text-[#393737]/85 leading-relaxed">{description}</p>
    </BottomSheet>
  );
}
