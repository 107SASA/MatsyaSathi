/**
 * Section page title + description with an optional right-aligned action slot.
 */
export default function PageHeader({ title, description, children }) {
  return (
    <div className="mb-lg flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-headline-lg font-semibold text-on-surface">{title}</h1>
        {description && (
          <p className="mt-1 text-body-md text-on-surface-variant">{description}</p>
        )}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
