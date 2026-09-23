import { apiFetch } from "../lib/api";

export function searchVillages(params: {
  state: string;
  district: string;
  q: string;
}) {
  return apiFetch<{ items: string[] }>("/geo/villages", {
    auth: true,
    query: params,
  });
}
