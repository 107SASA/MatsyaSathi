import { useList } from './useList.js';

/** All categories as `[{ value, label }]` for select / multi-select controls. */
export function useCategoryOptions() {
  const { items, loading } = useList('/categories', { pageSize: 100 });
  return {
    loading,
    categories: items,
    options: items.map((c) => ({ value: c.id, label: c.name })),
  };
}

/** All doctors (incl. inactive) as `[{ value, label }]`. */
export function useDoctorOptions() {
  const { items, loading } = useList('/doctors', { status: 'all', pageSize: 100 });
  return {
    loading,
    doctors: items,
    options: items.map((d) => ({ value: d.id, label: d.name })),
  };
}

/** Farmers for enquiry filters as `[{ value, label }]`. */
export function useFarmerOptions() {
  const { items, loading } = useList('/farmers', { pageSize: 100 });
  return {
    loading,
    farmers: items,
    options: items.map((f) => ({
      value: f.id,
      label: f.phone ? `${f.name} (${f.phone})` : f.name,
    })),
  };
}
