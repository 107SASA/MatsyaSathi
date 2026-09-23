import Button from './Button.jsx';
import Icon from './Icon.jsx';
import Spinner from './Spinner.jsx';

/** Full-panel loading state. */
export function LoadingState({ label = 'Loading…', className = '' }) {
  return (
    <div
      className={`grid place-items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-12 text-on-surface-variant ${className}`}
    >
      <Spinner size={24} />
      <p className="text-body-md">{label}</p>
    </div>
  );
}

/** Empty result state (also used as the DataTable `empty` prop). */
export function EmptyState({ icon = 'inbox', title, description, action, className = '' }) {
  return (
    <div
      className={`grid place-items-center gap-2 rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-12 text-center ${className}`}
    >
      <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
        <Icon name={icon} />
      </span>
      <p className="text-title-md text-on-surface">{title}</p>
      {description && <p className="max-w-sm text-body-md text-on-surface-variant">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Error state with a retry button. */
export function ErrorState({ message, onRetry, className = '' }) {
  return (
    <div
      className={`grid place-items-center gap-3 rounded-xl border border-error-container bg-error-container/30 p-12 text-center ${className}`}
    >
      <span className="grid h-12 w-12 place-items-center rounded-full bg-error-container text-on-error-container">
        <Icon name="error" />
      </span>
      <p className="text-body-md text-on-error-container">{message}</p>
      {onRetry && (
        <Button variant="secondary" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
