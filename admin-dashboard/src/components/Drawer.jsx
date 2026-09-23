import { useEffect } from 'react';

import Icon from './Icon.jsx';

/** Right-side slide-over panel for read-only detail views. */
export default function Drawer({ open, onClose, title, children, wide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside className={`absolute right-0 top-0 flex h-full w-full flex-col border-l border-outline-variant bg-surface-container-lowest shadow-xl ${wide ? 'max-w-lg' : 'max-w-md'}`}>
        <div className="flex items-center justify-between border-b border-outline-variant px-6 py-4">
          <h2 className="text-title-lg text-on-surface">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-on-surface-variant hover:bg-surface-container-high"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </aside>
    </div>
  );
}

export function DetailRow({ label, children }) {
  return (
    <div className="flex justify-between gap-4 border-b border-outline-variant/60 py-2 text-body-md last:border-0">
      <span className="text-on-surface-variant">{label}</span>
      <span className="text-right font-medium text-on-surface">{children ?? '—'}</span>
    </div>
  );
}
