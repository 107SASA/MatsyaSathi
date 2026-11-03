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

// India Post still files many offices under pre-rename district names
// (e.g. "East Midnapore" for Purba Medinipur), so compare on a canonical form.
const WORD_SWAPS = {
  purba: 'east',
  paschim: 'west',
  pashchim: 'west',
  uttar: 'north',
  dakshin: 'south',
  dakshina: 'south',
  medinipur: 'midnapore',
  midnapur: 'midnapore',
  bardhaman: 'burdwan',
  barddhaman: 'burdwan',
  haora: 'howrah',
  hugli: 'hooghly',
  darjiling: 'darjeeling',
  maldah: 'malda',
  puruliya: 'purulia',
  koch: 'cooch',
  bihar: 'behar',
};

const DISTRICT_ALIASES = {
  'east burdwan': ['burdwan'],
  'west burdwan': ['burdwan'],
  jhargram: ['west midnapore'],
  kalimpong: ['darjeeling'],
  alipurduar: ['jalpaiguri'],
  gurugram: ['gurgaon'],
  nuh: ['mewat'],
  prayagraj: ['allahabad'],
  ayodhya: ['faizabad'],
  bengaluru: ['bangalore'],
  'bengaluru urban': ['bangalore'],
  'bengaluru rural': ['bangalore rural'],
  mysuru: ['mysore'],
  belagavi: ['belgaum'],
  kalaburagi: ['gulbarga'],
  vijayapura: ['bijapur'],
  ballari: ['bellary'],
  shivamogga: ['shimoga'],
  tumakuru: ['tumkur'],
  chikkamagaluru: ['chikmagalur'],
  'dakshina kannada': ['south kannada', 'dakshina kannada'],
  thoothukudi: ['tuticorin'],
  kanchipuram: ['kancheepuram'],
  puducherry: ['pondicherry'],
  'ysr kadapa': ['cuddapah', 'kadapa'],
  'sri potti sriramulu nellore': ['nellore'],
};

function canonical(s) {
  return fold(s)
    .split(' ')
    .map((w) => WORD_SWAPS[w] || w)
    .join(' ');
}

function districtKeys(district) {
  const base = canonical(district);
  if (!base) return [];
  return [base, ...(DISTRICT_ALIASES[base] || DISTRICT_ALIASES[fold(district)] || [])];
}

function sameDistrict(officeField, keys) {
  const f = canonical(officeField);
  if (!f) return false;
  return keys.some((k) => f === k || f.includes(k) || k.includes(f));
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
    const keys = districtKeys(district);
    const inState = offices.filter((office) => samePlace(office.State, state));
    const inDistrict = inState.filter(
      (office) =>
        sameDistrict(office.District, keys) ||
        sameDistrict(office.Block, keys) ||
        sameDistrict(office.Division, keys),
    );
    // Districts carved out recently may not exist in India Post's data yet;
    // fall back to same-state matches rather than showing the farmer nothing.
    const picked = inDistrict.length ? inDistrict : inState;
    const fromApi = [];
    for (const office of picked) {
      fromApi.push(office.Name);
      if (office.Block && office.Block !== 'NA') fromApi.push(office.Block);
    }
    return { items: uniqueNames([...fromApi, ...seed]).slice(0, 12) };
  } catch {
    return { items: uniqueNames(seed).slice(0, 12) };
  } finally {
    clearTimeout(timer);
  }
}
