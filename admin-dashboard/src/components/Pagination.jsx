import Icon from './Icon.jsx';

/** "Showing X–Y of Z" + Prev / numbered / Next, driven by the list envelope. */
export default function Pagination({ meta, onPageChange }) {
  if (!meta) return null;
  const { page, pageSize, total, totalPages } = meta;
  if (!total) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  // A small window of page numbers around the current page.
  const pages = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, start + 4);
  for (let p = start; p <= end; p += 1) pages.push(p);

  const go = (p) => {
    if (p >= 1 && p <= totalPages && p !== page) onPageChange(p);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest px-6 py-3">
      <p className="text-body-md text-on-surface-variant">
        Showing <span className="font-semibold text-on-surface">{from}</span>–
        <span className="font-semibold text-on-surface">{to}</span> of{' '}
        <span className="font-semibold text-on-surface">{total}</span>
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => go(page - 1)}
          disabled={page <= 1}
          className="grid h-8 w-8 place-items-center rounded-md text-on-surface-variant hover:bg-surface-container-high disabled:opacity-40"
        >
          <Icon name="chevron_left" size={18} />
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => go(p)}
            className={`grid h-8 min-w-8 place-items-center rounded-md px-2 text-label-md font-medium transition-colors ${
              p === page
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:bg-surface-container-high'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          onClick={() => go(page + 1)}
          disabled={page >= totalPages}
          className="grid h-8 w-8 place-items-center rounded-md text-on-surface-variant hover:bg-surface-container-high disabled:opacity-40"
        >
          <Icon name="chevron_right" size={18} />
        </button>
      </div>
    </div>
  );
}
