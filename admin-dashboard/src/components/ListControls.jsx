import { useEffect, useRef, useState } from 'react';

import Button from './Button.jsx';
import Icon from './Icon.jsx';
import SearchInput from './SearchInput.jsx';

/**
 * Search + a single Filters button. Extra filters live in the popover so the
 * list header stays uncluttered (Farmers / Doctors).
 *
 * `inline`: the filters open as a full-width panel in the page flow (pushing
 * content down) instead of a floating popover - for narrow columns such as
 * the WhatsApp inbox list.
 */
export default function ListControls({
  search,
  onSearch,
  searchPlaceholder = 'Search…',
  filterCount = 0,
  onReset,
  inline = false,
  children,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      // Inline panels close only from the Filters button / Esc: they sit in the
      // page, so clicks around them are ordinary page clicks.
      if (inline) return;
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, inline]);

  const panel = (
    <>
      <div className="space-y-3">{children}</div>
      {filterCount > 0 && onReset ? (
        <Button
          variant="ghost"
          icon="refresh"
          className="mt-3 w-full"
          onClick={() => {
            onReset();
            setOpen(false);
          }}
        >
          Reset filters
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="mb-lg flex flex-wrap items-center gap-3">
      <SearchInput
        value={search}
        onChange={onSearch}
        placeholder={searchPlaceholder}
        className="min-w-[220px] flex-1 sm:max-w-md"
      />
      <div className="relative" ref={rootRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-label-md font-medium text-on-surface hover:bg-surface-container-low ${
            inline && open
              ? 'border-primary bg-surface-container-low'
              : 'border-outline-variant bg-surface-container-lowest'
          }`}
        >
          <Icon name="filter_list" size={18} />
          Filters
          {filterCount > 0 ? (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] text-on-primary">
              {filterCount}
            </span>
          ) : null}
        </button>
        {open && !inline ? (
          <div className="absolute right-0 z-20 mt-2 w-80 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-lg">
            {panel}
          </div>
        ) : null}
      </div>
      {open && inline ? (
        <div className="basis-full rounded-xl border border-outline-variant bg-surface-container-low p-3">
          {panel}
        </div>
      ) : null}
    </div>
  );
}
