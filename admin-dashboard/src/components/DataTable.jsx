import { EmptyState } from './states.jsx';

/**
 * Table card matching the design reference.
 *
 * columns: [{ key, header, render?(row), align?: 'left'|'right'|'center', headerClassName?, cellClassName? }]
 * rows:    array of records
 * rowKey:  (row) => string   (defaults to row.id)
 * loading: boolean           → skeleton rows
 * empty:   { icon, title, description, action }  → shown when !loading && rows.length === 0
 * footer:  node              → rendered below the table (e.g. <Pagination />)
 * onRowClick: (row) => void
 */
export default function DataTable({
  columns,
  rows = [],
  rowKey = (r) => r.id,
  loading = false,
  empty,
  footer,
  onRowClick,
}) {
  const alignClass = (a) =>
    a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left';

  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
      <div className="custom-scrollbar overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-container-low">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`whitespace-nowrap px-6 py-3 text-label-md font-medium uppercase tracking-wider text-on-surface-variant ${alignClass(
                    col.align,
                  )} ${col.headerClassName ?? ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    {columns.map((col) => (
                      <td key={col.key} className="px-6 py-4">
                        <div className="h-4 w-24 animate-pulse rounded bg-surface-container-high" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`group transition-colors hover:bg-surface-container-low ${
                      onRowClick ? 'cursor-pointer' : ''
                    }`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-6 py-4 text-body-md text-on-surface ${alignClass(
                          col.align,
                        )} ${col.cellClassName ?? ''}`}
                      >
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {!loading && rows.length === 0 && (
        <div className="border-t border-outline-variant p-8">
          <EmptyState
            className="border-0 bg-transparent p-0"
            icon={empty?.icon}
            title={empty?.title ?? 'Nothing here yet'}
            description={empty?.description}
            action={empty?.action}
          />
        </div>
      )}

      {footer && <div className="border-t border-outline-variant">{footer}</div>}
    </div>
  );
}
