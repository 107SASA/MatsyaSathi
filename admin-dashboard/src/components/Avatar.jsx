import { useEffect, useMemo, useState } from 'react';
import { initials } from '../lib/format.js';
import { imageCandidates, withCacheBust } from '../lib/imageUrl.js';

const TONES = [
  'bg-primary-fixed text-on-primary-fixed-variant',
  'bg-secondary-fixed text-on-secondary-fixed-variant',
  'bg-tertiary-fixed text-on-tertiary-fixed-variant',
];

function InitialsMark({ name, size, className }) {
  const tone = TONES[(name?.charCodeAt(0) ?? 0) % TONES.length];
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full border border-outline-variant text-title-md font-semibold ${tone} ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {initials(name)}
    </span>
  );
}

/** Circular initials avatar (falls back from an image when `src` is given). */
export default function Avatar({ name, src, version, size = 40, className = '' }) {
  const candidates = useMemo(
    () => imageCandidates(src).map((u) => withCacheBust(u, version)),
    [src, version],
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [src, version]);

  const uri = candidates[index];
  if (uri) {
    return (
      <img
        key={uri}
        src={uri}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setIndex((i) => i + 1)}
        className={`shrink-0 rounded-full border border-outline-variant object-cover ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return <InitialsMark name={name} size={size} className={className} />;
}
