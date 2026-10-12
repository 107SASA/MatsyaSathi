import { useMemo, useState } from 'react';

import { useList } from '../../hooks/useList.js';
import { formatPhone } from '../../lib/format.js';
import Button from '../Button.jsx';
import Icon from '../Icon.jsx';
import Modal from '../Modal.jsx';
import Pagination from '../Pagination.jsx';
import SearchInput from '../SearchInput.jsx';
import { ErrorState, LoadingState } from '../states.jsx';

// Same names as Farmer Management: registered app users vs the pre-registered
// roster (imported, not yet signed up).
const KINDS = [
  { id: 'farmer', label: 'Registered', path: '/whatsapp-broadcasts/farmers' },
  { id: 'contact', label: 'Pre-registered', path: '/whatsapp-broadcasts/contacts' },
];

/** Key for the shared selection Map: registered and pre-registered ids never collide. */
export const pickKey = (kind, id) => `${kind}:${id}`;

function detailOf(kind, item) {
  if (kind === 'contact') return [formatPhone(item.phone), item.source].filter(Boolean).join(' · ');
  return `${formatPhone(item.phone)} · ${[item.village, item.district, item.state].filter(Boolean).join(', ')}`;
}

/**
 * Pick individual farmers for a broadcast, registered and pre-registered.
 * `selected` is a Map pickKey -> { kind, id, name, ... } so the composer can
 * show names without refetching. Opted-out people are shown but can't be picked.
 */
export default function FarmerPicker({ open, onClose, selected, onChange }) {
  const [kind, setKind] = useState('farmer');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const active = KINDS.find((k) => k.id === kind);
  const params = useMemo(() => ({ page, pageSize: 15, ...(q ? { q } : {}) }), [q, page]);
  const { items, meta, loading, error, refetch } = useList(active.path, params, { enabled: open });

  const counts = useMemo(() => {
    const c = { farmer: 0, contact: 0 };
    for (const v of selected.values()) c[v.kind] += 1;
    return c;
  }, [selected]);

  const switchKind = (next) => {
    setKind(next);
    setQ('');
    setPage(1);
  };

  const toggle = (item) => {
    const key = pickKey(kind, item.id);
    const next = new Map(selected);
    if (next.has(key)) next.delete(key);
    else next.set(key, { ...item, kind });
    onChange(next);
  };

  const pickable = items.filter((f) => !f.optedOut);
  const allOnPage = pickable.length > 0 && pickable.every((f) => selected.has(pickKey(kind, f.id)));
  const togglePage = () => {
    const next = new Map(selected);
    for (const f of pickable) {
      const key = pickKey(kind, f.id);
      if (allOnPage) next.delete(key);
      else next.set(key, { ...f, kind });
    }
    onChange(next);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Select farmers"
      size="xl"
      footer={
        <>
          <span className="mr-auto text-label-lg text-on-surface-variant">
            {counts.farmer} registered · {counts.contact} pre-registered selected
          </span>
          <Button variant="secondary" onClick={() => onChange(new Map())} disabled={!selected.size}>
            Clear
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="inline-flex rounded-full border border-outline-variant bg-surface-container-low p-1">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => switchKind(k.id)}
              className={`rounded-full px-4 py-1.5 text-label-lg font-medium transition-colors ${
                kind === k.id
                  ? 'bg-primary-container text-on-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              {k.label}
              {counts[k.id] > 0 && <span className="ml-1.5 opacity-80">({counts[k.id]})</span>}
            </button>
          ))}
        </div>
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder={kind === 'contact' ? 'Search name or phone…' : 'Search name, phone or village…'}
        />
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : loading && !items.length ? (
          <LoadingState />
        ) : (
          <div className="overflow-hidden rounded-lg border border-outline-variant">
            <label className="flex cursor-pointer items-center gap-3 border-b border-outline-variant bg-surface-container-low px-3 py-2 text-label-md text-on-surface-variant">
              <input type="checkbox" checked={allOnPage} onChange={togglePage} disabled={!pickable.length} />
              Select all on this page
            </label>
            <ul className="max-h-[360px] divide-y divide-outline-variant overflow-y-auto">
              {items.map((f) => (
                <li key={f.id}>
                  <label
                    className={`flex items-center gap-3 px-3 py-2 ${
                      f.optedOut ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-surface-container-low'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(pickKey(kind, f.id))}
                      disabled={f.optedOut}
                      onChange={() => toggle(f)}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body-md text-on-surface">{f.name}</p>
                      <p className="truncate text-label-md text-on-surface-variant">{detailOf(kind, f)}</p>
                    </div>
                    {f.optedOut && (
                      <span className="flex items-center gap-1 text-label-md text-on-surface-variant">
                        <Icon name="do_not_disturb_on" size={14} /> Opted out
                      </span>
                    )}
                  </label>
                </li>
              ))}
              {!items.length && (
                <li className="px-3 py-8 text-center text-body-md text-on-surface-variant">No farmers found.</li>
              )}
            </ul>
          </div>
        )}
        <Pagination meta={meta} onPageChange={setPage} />
      </div>
    </Modal>
  );
}
