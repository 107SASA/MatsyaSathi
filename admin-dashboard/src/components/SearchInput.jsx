import { useEffect, useState } from 'react';

import Icon from './Icon.jsx';

/** Debounced search box. `value` is the committed query; `onChange` fires ~350ms after typing stops. */
export default function SearchInput({ value = '', onChange, placeholder = 'Search…', className = '' }) {
  const [text, setText] = useState(value);

  // Keep in sync when the parent resets filters.
  useEffect(() => setText(value), [value]);

  useEffect(() => {
    const id = setTimeout(() => {
      if (text !== value) onChange(text);
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <div
      className={`relative flex items-center ${className}`}
    >
      <Icon
        name="search"
        size={18}
        className="pointer-events-none absolute left-3 text-on-surface-variant"
      />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-full border border-outline-variant bg-surface-container-low py-2 pl-10 pr-8 text-body-md text-on-surface outline-none focus:border-primary focus:ring-2 focus:ring-primary"
      />
      {text && (
        <button
          type="button"
          onClick={() => setText('')}
          className="absolute right-2 text-on-surface-variant hover:text-on-surface"
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}
