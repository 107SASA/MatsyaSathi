import { useState } from 'react';

import Icon from './Icon.jsx';

/** Free-text tag input (used for a doctor's languages). Enter or comma commits. */
export default function ChipsInput({ label, value = [], onChange, error, hint, placeholder }) {
  const [draft, setDraft] = useState('');

  const add = (raw) => {
    const t = raw.trim();
    if (!t) return;
    if (!value.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...value, t]);
    setDraft('');
  };

  const remove = (t) => onChange(value.filter((v) => v !== t));

  return (
    <div className="flex flex-col gap-1">
      {label && <span className="text-label-md font-medium text-on-surface">{label}</span>}
      <div
        className={`flex flex-wrap items-center gap-1.5 rounded-lg border bg-surface-container-lowest px-2 py-1.5 focus-within:ring-2 focus-within:ring-primary ${
          error ? 'border-error' : 'border-outline-variant'
        }`}
      >
        {value.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full bg-primary-fixed px-2 py-0.5 text-label-md text-on-primary-fixed-variant"
          >
            {t}
            <button type="button" onClick={() => remove(t)} className="hover:text-error">
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(draft);
            } else if (e.key === 'Backspace' && !draft && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => add(draft)}
          placeholder={value.length ? '' : placeholder}
          className="min-w-[6rem] flex-1 bg-transparent px-1 py-1 text-body-md outline-none placeholder:text-on-surface-variant/60"
        />
      </div>
      {error ? (
        <p className="text-label-md text-error">{error}</p>
      ) : hint ? (
        <p className="text-label-md text-on-surface-variant">{hint}</p>
      ) : null}
    </div>
  );
}
