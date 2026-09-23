import Icon from './Icon.jsx';

/**
 * The rounded filter/controls bar from the design reference. Put a search input
 * and any number of <SelectField>s in `children`; pass `onReset` to show Reset.
 */
export default function FilterBar({ children, onReset, showReset = false }) {
  return (
    <div className="mb-lg flex flex-wrap items-end gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm">
      <div className="mr-auto flex items-center gap-2 self-center text-on-surface-variant">
        <Icon name="filter_list" size={20} />
        <span className="text-label-md font-medium">Filters</span>
      </div>
      {children}
      {showReset && onReset && (
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-1 self-center text-label-md font-medium text-primary hover:text-primary-container"
        >
          <Icon name="refresh" size={16} />
          Reset
        </button>
      )}
    </div>
  );
}
