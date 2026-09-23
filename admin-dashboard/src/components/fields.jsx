import { useId } from 'react';

import Icon from './Icon.jsx';

const CONTROL =
  'w-full rounded-lg border bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface outline-none transition-colors placeholder:text-on-surface-variant/60 focus:ring-2 focus:ring-primary disabled:opacity-60';

function borderClass(error) {
  return error ? 'border-error' : 'border-outline-variant focus:border-primary';
}

function Wrap({ id, label, error, hint, required, children }) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={id} className="text-label-md font-medium text-on-surface">
          {label}
          {required && <span className="ml-0.5 text-error">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-label-md text-error">{error}</p>
      ) : hint ? (
        <p className="text-label-md text-on-surface-variant">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({ label, error, hint, required, className = '', ...rest }) {
  const id = useId();
  return (
    <Wrap id={id} label={label} error={error} hint={hint} required={required}>
      <input id={id} className={`${CONTROL} ${borderClass(error)} ${className}`} {...rest} />
    </Wrap>
  );
}

export function TextAreaField({ label, error, hint, required, rows = 3, className = '', ...rest }) {
  const id = useId();
  return (
    <Wrap id={id} label={label} error={error} hint={hint} required={required}>
      <textarea
        id={id}
        rows={rows}
        className={`${CONTROL} resize-y ${borderClass(error)} ${className}`}
        {...rest}
      />
    </Wrap>
  );
}

export function SelectField({ label, error, hint, required, children, className = '', ...rest }) {
  const id = useId();
  return (
    <Wrap id={id} label={label} error={error} hint={hint} required={required}>
      <div className="relative">
        <select
          id={id}
          className={`${CONTROL} cursor-pointer appearance-none pr-9 ${borderClass(error)} ${className}`}
          {...rest}
        >
          {children}
        </select>
        <Icon
          name="arrow_drop_down"
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-on-surface-variant"
        />
      </div>
    </Wrap>
  );
}
