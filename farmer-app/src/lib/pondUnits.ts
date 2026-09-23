/** Pond-size units. Values are stored in acres on the server. */

export type PondUnitId = "acre" | "hectare" | "decimal" | "cent" | "guntha" | "sqm";

export type PondUnit = {
  id: PondUnitId;
  label: string;
  /** Multiply the entered figure by this to get acres. */
  toAcres: number;
};

export const POND_UNITS: PondUnit[] = [
  { id: "acre", label: "Acres", toAcres: 1 },
  { id: "hectare", label: "Hectares", toAcres: 2.47105 },
  { id: "decimal", label: "Decimal", toAcres: 0.01 },
  { id: "cent", label: "Cents", toAcres: 0.01 },
  { id: "guntha", label: "Guntha", toAcres: 0.025 },
  { id: "sqm", label: "Sq. metres", toAcres: 1 / 4046.8564224 },
];

export function unitById(id: PondUnitId): PondUnit {
  return POND_UNITS.find((u) => u.id === id) ?? POND_UNITS[0];
}

export function toStoredAcres(raw: string, unit: PondUnit): number {
  const n = Number(String(raw).replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n * unit.toAcres;
}

export function fromStoredAcres(acres: number, unit: PondUnit): string {
  if (!Number.isFinite(acres) || acres <= 0) return "";
  const n = acres / unit.toAcres;
  const rounded = n >= 100 ? n.toFixed(1) : n.toFixed(2);
  return rounded.replace(/\.?0+$/, "") || String(n);
}
