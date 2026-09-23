import { apiFetch } from "../lib/api";

export type WeatherSnapshot = {
  available: boolean;
  temperatureC?: number;
  condition?: string;
  icon?: string;
  hint?: string;
  locationLabel: string;
  resolvedName?: string;
  message?: string;
};

export function getMyWeather() {
  return apiFetch<WeatherSnapshot>("/geo/weather");
}
