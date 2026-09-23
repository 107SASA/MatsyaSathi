import { useEffect, useRef } from 'react';

import Icon from './Icon.jsx';

/**
 * Centered dialog matching the design reference (blurred backdrop, header /
 * scrollable body / footer). Closes on Esc and backdrop click.
 *
 *   <Modal open={open} onClose={close} title="Add Doctor" footer={<>…</>}>
 *     …form…
 *   </Modal>
 */
export default function Modal({ open, onClose, title, children, footer, size = 'lg' }) {
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    // focus the first focusable control in the panel
    const t = setTimeout(() => {
      panelRef.current
        ?.querySelector('input, select, textarea, button')
        ?.focus();
    }, 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      clearTimeout(t);
    };
  }, [open, onClose]);

  if (!open) return null;

  const maxW = size === 'xl' ? 'max-w-2xl' : size === 'md' ? 'max-w-md' : 'max-w-lg';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-[90vh] w-full ${maxW} flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-xl`}
      >
        <div className="flex items-center justify-between border-b border-outline-variant bg-surface px-6 py-4">
          <h2 className="text-title-lg text-on-surface">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="flex justify-end gap-3 border-t border-outline-variant bg-surface px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
