import Icon from './Icon.jsx';
import Spinner from './Spinner.jsx';

const VARIANTS = {
  primary:
    'bg-primary text-on-primary hover:bg-primary-tint disabled:opacity-60 shadow-sm',
  secondary:
    'border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-high disabled:opacity-60',
  ghost: 'text-on-surface-variant hover:bg-surface-container-high disabled:opacity-60',
  danger: 'bg-error text-on-error hover:bg-error/90 disabled:opacity-60 shadow-sm',
};

/** Pill button matching the design reference. */
export default function Button({
  as: Comp = 'button',
  variant = 'primary',
  icon,
  iconFilled = false,
  busy = false,
  className = '',
  children,
  ...rest
}) {
  return (
    <Comp
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-label-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...(Comp === 'button' ? { type: rest.type ?? 'button' } : {})}
      {...rest}
    >
      {busy ? <Spinner size={16} /> : icon ? <Icon name={icon} filled={iconFilled} size={18} /> : null}
      {children}
    </Comp>
  );
}
