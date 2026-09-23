/**
 * Dependency-free CSS bar chart.
 *   data: [{ label, value }]
 */
export default function BarChart({ data = [], height = 240, valueSuffix = '' }) {
  const values = data.map((d) => Number(d.value) || 0);
  const max = Math.max(1, ...values);
  const plotH = Math.max(80, height - 56);

  if (data.length === 0) {
    return (
      <div
        className="grid place-items-center rounded-lg border border-outline-variant/60 bg-surface text-body-md text-on-surface-variant"
        style={{ height }}
      >
        No data for this period
      </div>
    );
  }

  return (
    <div
      className="flex items-end gap-1.5 overflow-hidden rounded-lg border border-outline-variant/60 bg-surface px-3 pb-2 pt-6"
      style={{ height }}
    >
      {data.map((d, i) => {
        const value = values[i];
        const barH = value > 0 ? Math.max(4, Math.round((value / max) * plotH)) : 0;
        return (
          <div
            key={`${d.label}-${i}`}
            className="group relative flex min-w-0 flex-1 flex-col items-center justify-end"
            style={{ height: plotH + 22 }}
          >
            <span className="mb-1 text-[10px] font-medium text-on-surface">
              {value}
              {valueSuffix}
            </span>
            <div
              title={`${d.label}: ${value}${valueSuffix}`}
              className="w-full max-w-12 rounded-t bg-primary/80 transition-colors group-hover:bg-primary"
              style={{ height: barH }}
            />
            <span className="mt-1 w-full truncate text-center text-[10px] text-on-surface-variant">
              {d.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
