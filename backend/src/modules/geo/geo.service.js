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

function uniqueNames(names) {
  const seen = new Set();
  const out = [];
  for (const raw of names) {
    const name = String(raw || '').trim();
    const key = fold(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * Localities for a district, filtered as the farmer types.
 * India Post's public post-office search is the source of village / locality names.
 */
export async function searchVillages({ state, district, q }) {
  const query = String(q || '').trim();
  const seed = [];
  if (district && (fold(district).includes(fold(query)) || fold(query).includes(fold(district)))) {
    seed.push(district);
  }
  if (query.length < 2) return { items: uniqueNames(seed).slice(0, 12) };

  const url = `https://api.postalpincode.in/postoffice/${encodeURIComponent(query)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);

  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'MatsyaSathi/1.0' },
    });
    if (!res.ok) return { items: uniqueNames(seed).slice(0, 12) };
    const payload = await res.json();
    const offices = Array.isArray(payload?.[0]?.PostOffice) ? payload[0].PostOffice : [];
    const fromApi = [];
    for (const office of offices) {
      if (!samePlace(office.State, state)) continue;
      const inDistrict =
        samePlace(office.District, district) ||
        samePlace(office.Block, district) ||
        samePlace(office.Division, district);
      if (!inDistrict) continue;
      fromApi.push(office.Name, office.Block, office.Region);
    }
    return { items: uniqueNames([...fromApi, ...seed]).slice(0, 12) };
  } catch {
    return { items: uniqueNames(seed).slice(0, 12) };
  } finally {
    clearTimeout(timer);
  }
}
