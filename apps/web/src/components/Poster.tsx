const KNOWN: Record<string, string> = {
  'Orbit of Ashes': '/orbit-of-ashes.webp',
  'Monsoon Letters': '/monsoon-letters.webp',
  'The Last Over': '/the-last-over.webp',
};

const hash = (s: string) => {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

/** Poster image, or generated art: every film without artwork still gets its own distinct, printed-looking cover. */
export function Poster({ title, url, genres = [], className = '' }: { title: string; url: string | null; genres?: string[]; className?: string }) {
  const source = url || KNOWN[title];
  if (source) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={source} alt={`${title} poster`} className={`object-cover ${className}`} loading="lazy" decoding="async" draggable={false} />;
  }
  const h = hash(title);
  const hue = h % 360;
  const hue2 = (hue + 40 + (h % 50)) % 360;
  const shape = h % 3; // sun, mountains, or rays
  const words = title.split(' ');
  return (
    <div role="img" aria-label={`${title} poster`} className={`grain relative isolate overflow-hidden ${className}`} style={{ background: `linear-gradient(165deg, hsl(${hue} 70% 62%), hsl(${hue2} 65% 30%))` }}>
      <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
        {shape === 0 && (<><circle cx="140" cy="96" r="52" fill={`hsl(${hue} 90% 88%)`} opacity=".85" /><circle cx="140" cy="96" r="70" fill="none" stroke="#fff" strokeOpacity=".25" /></>)}
        {shape === 1 && (<><path d="M0 230 L55 140 L95 200 L140 120 L200 220 V300 H0Z" fill={`hsl(${hue2} 60% 18%)`} opacity=".7" /><path d="M0 260 L70 190 L120 240 L200 180 V300 H0Z" fill={`hsl(${hue2} 60% 12%)`} opacity=".8" /><circle cx="48" cy="70" r="26" fill={`hsl(${hue} 90% 90%)`} opacity=".8" /></>)}
        {shape === 2 && [0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M100 250 L${-20 + i * 40} 0 L${10 + i * 40} 0Z`} fill="#fff" opacity={0.06 + (i % 3) * 0.04} />)}
        <rect x="0" y="0" width="200" height="300" fill="url(#vig)" />
        <defs><radialGradient id="vig" cx="50%" cy="40%" r="75%"><stop offset="55%" stopColor="#000" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity=".5" /></radialGradient></defs>
      </svg>
      <div className="relative flex h-full flex-col justify-end p-4 text-white">
        {genres[0] && <span className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] opacity-80">{genres[0]}</span>}
        <span className="font-display text-2xl font-bold leading-[1.02] drop-shadow">{words.length > 3 ? `${words.slice(0, 3).join(' ')}…` : title}</span>
      </div>
    </div>
  );
}

/** Wide backdrop for hero banners: the real image when uploaded, otherwise the same generated look. */
export function Backdrop({ title, url, className = '' }: { title: string; url: string | null; className?: string }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className={`object-cover ${className}`} draggable={false} decoding="async" />;
  }
  const h = hash(title);
  const hue = h % 360;
  const hue2 = (hue + 60) % 360;
  return (
    <div aria-hidden className={`grain overflow-hidden ${className}`} style={{ background: `radial-gradient(60% 80% at 80% 20%, hsl(${hue2} 75% 60% / .9), transparent 60%), radial-gradient(70% 90% at 10% 90%, hsl(${hue} 70% 40% / .95), transparent 65%), linear-gradient(135deg, hsl(${hue} 55% 22%), hsl(${hue2} 50% 14%))` }} />
  );
}
