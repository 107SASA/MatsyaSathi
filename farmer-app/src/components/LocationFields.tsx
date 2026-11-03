import { useEffect, useMemo, useState } from "react";
import { GeoAutocomplete } from "./GeoAutocomplete";
import { searchVillages } from "../api/geo";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import {
  filterDistricts,
  filterStates,
  isValidDistrict,
  isValidState,
  resolveDistrict,
  resolveState,
} from "../data/indiaGeo";

export type LocationValue = {
  state: string;
  district: string;
  village: string;
};

function fold(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function listed(value: string, items: string[]) {
  const q = fold(value);
  return items.some((i) => fold(i) === q);
}

type Props = {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  submitted?: boolean;
  onValidityChange?: (ok: boolean) => void;
  /** Previously saved values stay accepted even if they predate the geo list. */
  initial?: LocationValue;
};

export function LocationFields({ value, onChange, submitted, onValidityChange, initial }: Props) {
  const { state, district, village } = value;
  const stateOk = isValidState(state) || (!!initial && fold(state) === fold(initial.state) && !!state.trim());
  const districtOk =
    isValidDistrict(state, district) ||
    (!!initial && fold(district) === fold(initial.district) && fold(state) === fold(initial.state) && !!district.trim());

  const stateSuggestions = useMemo(() => filterStates(state), [state]);
  const districtSuggestions = useMemo(
    () => (stateOk ? filterDistricts(state, district) : []),
    [state, district, stateOk],
  );

  const [villageItems, setVillageItems] = useState<string[]>([]);
  const villageOk =
    village.trim().length > 0 &&
    districtOk &&
    (listed(village, villageItems) ||
      fold(village) === fold(district) ||
      (!!initial && fold(village) === fold(initial.village)));

  useEffect(() => {
    onValidityChange?.(stateOk && districtOk && villageOk);
  }, [districtOk, onValidityChange, stateOk, villageOk]);

  const set = (patch: Partial<LocationValue>) => onChange({ ...value, ...patch });

  const stateError = submitted
    ? !state.trim()
      ? "State is required"
      : stateOk
        ? undefined
        : "Not a valid Indian state. Pick one from the list."
    : undefined;

  const districtError = submitted
    ? !stateOk
      ? "Select a valid state first"
      : !district.trim()
        ? "District is required"
        : districtOk
          ? undefined
          : "Not a valid district for this state."
    : undefined;

  const villageError = submitted
    ? !districtOk
      ? "Select a valid district first"
      : !village.trim()
        ? "Village / locality is required"
        : villageOk
          ? undefined
          : "Not a recognised village in this district. Pick one from the list."
    : undefined;

  return (
    <>
      <GeoAutocomplete
        label="State"
        value={state}
        onChangeText={(t) => set({ state: t, district: "", village: "" })}
        suggestions={stateSuggestions}
        icon="map"
        placeholder="Start typing your state"
        error={stateError}
        emptyMessage="Not a valid Indian state. Pick one from the list."
      />
      <GeoAutocomplete
        label="District"
        value={district}
        onChangeText={(t) => set({ district: t, village: "" })}
        suggestions={districtSuggestions}
        icon="location-city"
        placeholder={stateOk ? "Start typing your district" : "Select a state first"}
        disabled={!stateOk}
        error={districtError}
        emptyMessage="Not a valid district for this state."
      />
      <VillageSuggest
        stateName={state}
        districtName={district}
        enabled={districtOk}
        value={village}
        onChangeText={(t) => set({ village: t })}
        onItems={setVillageItems}
        error={villageError}
      />
    </>
  );
}

export function resolveLocation(value: LocationValue): LocationValue | null {
  const state = resolveState(value.state);
  const district = state ? resolveDistrict(state, value.district) : null;
  const village = value.village.trim();
  if (!state || !district || !village) return null;
  return { state, district, village };
}

function VillageSuggest({
  stateName,
  districtName,
  enabled,
  value,
  onChangeText,
  onItems,
  error,
}: {
  stateName: string;
  districtName: string;
  enabled: boolean;
  value: string;
  onChangeText: (t: string) => void;
  onItems: (items: string[]) => void;
  error?: string;
}) {
  const debounced = useDebouncedValue(value, 280);
  const [items, setItems] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  // Treat the debounce gap as loading so "no match" never flashes before the search runs.
  const pending = enabled && value.trim() !== debounced.trim() && value.trim().length >= 2;

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      onItems([]);
      setLoading(false);
      return;
    }
    const q = debounced.trim();
    if (q.length < 2) {
      const seed = districtName ? [districtName] : [];
      setItems(seed);
      onItems(seed);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void searchVillages({ state: stateName, district: districtName, q })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        onItems(res.items);
      })
      .catch(() => {
        if (cancelled) return;
        const fallback = [districtName].filter((n) =>
          n.toLowerCase().includes(q.toLowerCase()),
        );
        setItems(fallback);
        onItems(fallback);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, districtName, enabled, onItems, stateName]);

  return (
    <GeoAutocomplete
      label="Village / Locality"
      value={value}
      onChangeText={onChangeText}
      suggestions={enabled ? items : []}
      icon="place"
      placeholder={enabled ? "Start typing your village" : "Select a district first"}
      disabled={!enabled}
      error={error}
      loading={loading || pending}
      emptyMessage="No matching village in this district. Pick one from the list."
    />
  );
}
