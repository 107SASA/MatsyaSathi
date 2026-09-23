import { notFound } from '../../lib/httpError.js';
import { resolveFarmerFromToken } from '../farmers/farmers.service.js';

const TTL_MS = 20 * 60 * 1000;
const cache = new Map();

function fold(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function samePlace(a, b) {
  const fa = fold(a);
  const fb = fold(b);
  if (!fa || !fb) return false;
  return fa === fb || fa.includes(fb) || fb.includes(fa);
}

async function fetchJson(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'MatsyaSathi/1.0' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** WMO weather interpretation codes → farmer-facing copy + Material icon. */
export function describeWeather(code, isDay = true) {
  const n = Number(code);
  if (n === 0) {
    return { condition: isDay ? 'Clear sky' : 'Clear night', icon: isDay ? 'wb-sunny' : 'nights-stay' };
  }
  if (n <= 3) return { condition: 'Partly cloudy', icon: 'wb-cloudy' };
  if (n === 45 || n === 48) return { condition: 'Foggy', icon: 'cloud' };
  if (n >= 51 && n <= 57) return { condition: 'Drizzle', icon: 'grain' };
  if (n >= 61 && n <= 67) return { condition: 'Rain', icon: 'grain' };
  if (n >= 71 && n <= 77) return { condition: 'Snow', icon: 'ac-unit' };
  if (n >= 80 && n <= 82) return { condition: 'Rain showers', icon: 'grain' };
  if (n === 85 || n === 86) return { condition: 'Snow showers', icon: 'ac-unit' };
  if (n >= 95) return { condition: 'Thunderstorm', icon: 'flash-on' };
  return { condition: 'Cloudy', icon: 'cloud' };
}

function rainHint(hourly) {
  if (!hourly?.time || !hourly.precipitation_probability) return 'No rain expected in the next few hours';
  const now = Date.now();
  for (let i = 0; i < hourly.time.length; i += 1) {
    const at = new Date(hourly.time[i]).getTime();
    if (at < now) continue;
    const chance = Number(hourly.precipitation_probability[i] || 0);
    if (chance >= 40) {
      const hour = new Date(hourly.time[i]).toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      });
      return chance >= 70 ? `Rain expected around ${hour}` : `Possible rain around ${hour}`;
    }
    if (at - now > 12 * 60 * 60 * 1000) break;
  }
  return 'No rain expected in the next few hours';
}

async function geocode({ village, district, state }) {
  const names = [village, `${village} ${district}`, district, state].filter(
    (n, i, arr) => n && fold(n).length >= 2 && arr.indexOf(n) === i,
  );

  for (const name of names) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      name,
    )}&count=10&country=IN&language=en`;
    const payload = await fetchJson(url);
    const results = Array.isArray(payload?.results) ? payload.results : [];
    const match =
      results.find((r) => samePlace(r.admin2, district) && samePlace(r.admin1, state)) ||
      results.find((r) => samePlace(r.name, village) && samePlace(r.admin1, state)) ||
      results.find((r) => samePlace(r.admin1, state) && samePlace(r.admin2, district)) ||
      results.find((r) => samePlace(r.admin1, state)) ||
      (name === village || name === district ? results[0] : null);
    if (match?.latitude != null && match?.longitude != null) {
      return {
        latitude: match.latitude,
        longitude: match.longitude,
        resolvedName: match.name,
      };
    }
  }
  return null;
}

async function forecast(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,weather_code,precipitation,is_day',
    hourly: 'precipitation_probability',
    forecast_days: '1',
    timezone: 'Asia/Kolkata',
  });
  return fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`);
}

/**
 * Current weather for a farmer's onboarded village / district / state.
 * Open-Meteo is free and needs no API key.
 */
export async function weatherForLocation({ village, district, state }) {
  const key = [fold(village), fold(district), fold(state)].join('|');
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  const place = await geocode({ village, district, state });
  if (!place) {
    return {
      available: false,
      locationLabel: [village, district, state].filter(Boolean).join(', '),
      message: 'Could not place this village on the map yet.',
    };
  }

  const data = await forecast(place.latitude, place.longitude);
  const current = data?.current;
  if (!current || current.temperature_2m == null) {
    return {
      available: false,
      locationLabel: [village, district, state].filter(Boolean).join(', '),
      message: 'Weather is temporarily unavailable.',
    };
  }

  const { condition, icon } = describeWeather(current.weather_code, current.is_day === 1);
  const value = {
    available: true,
    temperatureC: Math.round(current.temperature_2m),
    condition,
    icon,
    hint: rainHint(data.hourly),
    locationLabel: [village, district].filter(Boolean).join(', ') || state,
    resolvedName: place.resolvedName,
  };
  cache.set(key, { expires: Date.now() + TTL_MS, value });
  return value;
}

export async function weatherForFarmer(user) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }
  return weatherForLocation({
    village: farmer.village,
    district: farmer.district,
    state: farmer.state,
  });
}
