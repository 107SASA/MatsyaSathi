import { useState } from 'react';

import Button from './Button.jsx';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import { getApiErrorMessage } from '../lib/apiError.js';

/**
 * Are-you-sure gate for a destructive action. `onConfirm` may be async; a thrown
 * error (e.g. a 409 "still referenced") is shown inline and the dialog stays open.
 *
 *   <ConfirmDialog
 *     open={!!target} onClose={() => setTarget(null)}
 *     title="Delete category?" message={`"${target?.name}" will be removed.`}
 *     confirmLabel="Delete" danger
 *     onConfirm={async () => { await api.delete(`/categories/${target.id}`); refetch(); }}
 *   />
 */
export default function ConfirmDialog({
  open,
  onClose,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const handleConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={handleConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
            danger ? 'bg-error-container text-on-error-container' : 'bg-primary-fixed text-primary'
          }`}
        >
          <Icon name={danger ? 'warning' : 'help'} />
        </span>
        <div className="space-y-2">
          <p className="text-body-md text-on-surface">{message}</p>
          {error && (
            <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
              {error}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
