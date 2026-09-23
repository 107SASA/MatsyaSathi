import Icon from './Icon.jsx';

/**
 * Checkbox list for picking many options (a doctor's categories).
 * options: [{ value, label }]   value: string[]
 */
export default function MultiSelect({ label, options = [], value = [], onChange, error, hint }) {
  const toggle = (v) =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div className="flex flex-col gap-1">
      {label && <span className="text-label-md font-medium text-on-surface">{label}</span>}
      <div
        className={`max-h-40 overflow-y-auto rounded-lg border bg-surface-container-lowest p-1 ${
          error ? 'border-error' : 'border-outline-variant'
        }`}
      >
        {options.length === 0 && (
          <p className="px-2 py-1.5 text-body-md text-on-surface-variant">No options available.</p>
        )}
        {options.map((opt) => {
          const checked = value.includes(opt.value);
          return (
            <button
              type="button"
              key={opt.value}
              onClick={() => toggle(opt.value)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body-md hover:bg-surface-container-low"
            >
              <span
                className={`grid h-4 w-4 place-items-center rounded border ${
                  checked ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant'
                }`}
              >
                {checked && <Icon name="check" size={12} />}
              </span>
              {opt.label}
            </button>
          );
        })}
      </div>
      {error ? (
        <p className="text-label-md text-error">{error}</p>
      ) : hint ? (
        <p className="text-label-md text-on-surface-variant">{hint}</p>
      ) : null}
    </div>
  );
}
