import { ADMIN_MODULES, HIDDEN_MODULES } from '../auth/permissions.js';

export default function PermissionChecks({ locked, selected, onToggle }) {
  return (
    <div>
      <h4 className="mb-3 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
        Module Access
      </h4>
      <p className="mb-4 text-body-md text-on-surface-variant">
        Users with this role only see the ticked sections in the sidebar.
      </p>
      <div className="space-y-3">
        {ADMIN_MODULES.filter((mod) => !HIDDEN_MODULES.has(mod.key)).map((mod) => {
          const checked = locked || selected.includes(mod.key);
          return (
            <label key={mod.key} className="group flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 rounded border-outline-variant text-primary focus:ring-primary disabled:opacity-60"
                checked={checked}
                disabled={locked}
                onChange={() => onToggle(mod.key)}
              />
              <span className="flex flex-col">
                <span className="text-body-md text-on-surface group-hover:text-primary">{mod.label}</span>
                <span className="text-label-md text-on-surface-variant">{mod.description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
