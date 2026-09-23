import Icon from './Icon.jsx';

const TONES = {
  primary: 'bg-primary-container text-on-primary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  error: 'bg-error-container text-on-error-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
};

const DELTA = {
  up: 'text-tertiary',
  down: 'text-error',
  flat: 'text-on-surface-variant',
};

/** Bento stat card used on the Dashboard and Reports screens. */
export default function MetricCard({ label, value, icon, tone = 'primary', delta, deltaDir = 'flat', loading }) {
  return (
    <div className="relative flex h-32 flex-col justify-between overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest p-5 shadow-sm">
      <div className="z-10 flex items-start justify-between">
        <span className="text-title-md text-on-surface-variant">{label}</span>
        <span className={`grid h-7 w-7 place-items-center rounded-full ${TONES[tone]}`}>
          <Icon name={icon} size={16} />
        </span>
      </div>
      <div className="z-10">
        {loading ? (
          <div className="h-7 w-16 animate-pulse rounded bg-surface-container-high" />
        ) : (
          <span className="text-headline-md font-bold text-on-surface">{value}</span>
        )}
        {delta && <span className={`ml-2 text-label-md ${DELTA[deltaDir]}`}>{delta}</span>}
      </div>
      <div className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full bg-primary opacity-5" />
    </div>
  );
}
