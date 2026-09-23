import Icon from './Icon.jsx';

const VARIANTS = {
  success: 'bg-tertiary-fixed text-on-tertiary-fixed-variant',
  error: 'bg-error-container text-on-error-container',
  neutral: 'bg-surface-container-high text-on-surface-variant border border-outline-variant',
  info: 'bg-primary-fixed text-on-primary-fixed-variant',
};

const DOT = {
  success: 'bg-tertiary-container',
  error: 'bg-error',
  neutral: 'bg-outline',
  info: 'bg-primary',
};

export default function StatusBadge({ variant = 'neutral', icon, children }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-label-md font-medium ${VARIANTS[variant]}`}
    >
      {icon ? (
        <Icon name={icon} size={14} />
      ) : (
        <span className={`h-1.5 w-1.5 rounded-full ${DOT[variant]}`} />
      )}
      {children}
    </span>
  );
}
