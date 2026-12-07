/**
 * DEVELOPMENT ONLY. Fills demo films with artwork: a poster and backdrop when missing, five gallery stills, and a trailer
 * (MP4 files found in .scratch/media/trailers/<slug>.mp4). The images are procedurally generated illustrations, not film stills.
 *   pnpm --filter @cinekart/api build && node apps/api/dist/src/cli/seed-media.js
 */
import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

function loadLocalEnv(): void {
  for (let dir = __dirname; dir !== dirname(dir); dir = dirname(dir)) {
    const file = join(dir, '.env');
    if (existsSync(file)) return process.loadEnvFile(file);
  }
}
loadLocalEnv();

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const rnd = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

type Mood = 'space' | 'city' | 'stadium' | 'hills' | 'fog' | 'peaks';
const moodOf = (genres: string[]): Mood =>
  genres.includes('Sci-Fi') ? 'space' : genres.some((g) => ['Romance', 'Drama', 'Musical'].includes(g)) ? 'city' : genres.includes('Sports') ? 'stadium' : genres.some((g) => ['Animation', 'Family', 'Comedy'].includes(g)) ? 'hills' : genres.some((g) => ['Thriller', 'Mystery'].includes(g)) ? 'fog' : 'peaks';

/** One cinematic frame as SVG. `variant` changes time of day, framing and the focal element. */
function art(w: number, h: number, title: string, genres: string[], variant: number): string {
  const hue = (hash(title) + variant * 23) % 360;
  const r = rnd(hash(title) * 97 + variant * 31 + 11);
  const mood = moodOf(genres);
  const night = variant % 3 === 1;
  const sky0 = night ? `hsl(${hue} 55% 9%)` : `hsl(${hue} 70% 62%)`;
  const sky1 = night ? `hsl(${(hue + 40) % 360} 60% 22%)` : `hsl(${(hue + 40) % 360} 80% 82%)`;
  const hor = h * (0.58 + (variant % 4) * 0.04);
  const sunX = w * (0.2 + r() * 0.6), sunY = hor - h * (0.12 + r() * 0.22), sunR = h * (0.08 + r() * 0.07);
  let shapes = '';
  // stars
  if (night || mood === 'space') for (let i = 0; i < 90; i++) shapes += `<circle cx="${r() * w}" cy="${r() * hor}" r="${0.6 + r() * 1.6}" fill="#fff" opacity="${0.3 + r() * 0.7}"/>`;
  // sun or moon or planet
  shapes += mood === 'space'
    ? `<circle cx="${sunX}" cy="${sunY}" r="${sunR * 2.2}" fill="url(#planet)"/><ellipse cx="${sunX}" cy="${sunY}" rx="${sunR * 3.6}" ry="${sunR * 0.55}" fill="none" stroke="hsla(${hue} 80% 80% / .5)" stroke-width="${h * 0.006}" transform="rotate(-18 ${sunX} ${sunY})"/>`
    : `<circle cx="${sunX}" cy="${sunY}" r="${sunR * 2.4}" fill="url(#glow)"/><circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${night ? '#f4f1e6' : '#fff6d6'}"/>`;
  // light shafts
  for (let i = 0; i < 5; i++) { const a = r() * 0.8 - 0.4; shapes += `<polygon points="${sunX},${sunY} ${sunX + Math.tan(a - 0.05) * h},${h} ${sunX + Math.tan(a + 0.05) * h},${h}" fill="#fff" opacity="${night ? 0.04 : 0.09}"/>`; }
  const layer = (base: number, amp: number, dark: number, freq: number, jag = false) => {
    let d = `M0 ${h} L0 ${base}`;
    const step = w / 60; const ph = r() * 9;
    for (let x = 0; x <= w + step; x += step) d += ` L${x} ${base - (Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 2.7 + ph * 2) * amp * 0.4 + (jag ? r() * amp * 0.5 : 0))}`;
    return `<path d="${d} L${w} ${h} Z" fill="hsl(${hue} ${night ? 40 : 35}% ${dark}%)"/>`;
  };
  if (mood === 'city' || mood === 'stadium') {
    shapes += layer(hor, h * 0.02, night ? 7 : 28, 0.003);
    for (let i = 0, x = 0; x < w; i++) { const bw = w * (0.025 + r() * 0.05), bh = h * (0.08 + r() * (mood === 'city' ? 0.34 : 0.14)); shapes += `<rect x="${x}" y="${hor - bh + h * 0.02}" width="${bw}" height="${bh + h * 0.4}" fill="hsl(${hue} 35% ${night ? 5 : 14}%)"/>`; if (night) for (let k = 0; k < bh / (h * 0.03); k++) if (r() > 0.55) shapes += `<rect x="${x + bw * (0.15 + r() * 0.6)}" y="${hor - bh + h * 0.04 + k * h * 0.03}" width="${bw * 0.12}" height="${h * 0.012}" fill="#ffd27a" opacity="${0.5 + r() * 0.5}"/>`; x += bw + w * 0.004; }
  } else if (mood === 'hills') {
    shapes += layer(hor, h * 0.05, night ? 20 : 52, 0.004) + layer(hor + h * 0.08, h * 0.06, night ? 14 : 42, 0.0055) + layer(hor + h * 0.17, h * 0.05, night ? 9 : 32, 0.007);
  } else if (mood === 'space') {
    shapes += layer(hor + h * 0.05, h * 0.07, night ? 8 : 24, 0.004, true) + layer(hor + h * 0.16, h * 0.06, night ? 5 : 16, 0.006, true);
  } else {
    shapes += layer(hor - h * 0.06, h * 0.09, night ? 16 : 46, 0.0035, true) + layer(hor + h * 0.05, h * 0.08, night ? 10 : 34, 0.0045, true) + layer(hor + h * 0.17, h * 0.06, night ? 6 : 22, 0.006, true);
  }
  if (mood === 'fog') shapes += `<rect x="0" y="${hor - h * 0.1}" width="${w}" height="${h * 0.35}" fill="url(#fog)"/>`;
  // lone figure for a focal point
  const fx = w * (0.3 + r() * 0.4), fy = h * 0.84;
  shapes += `<g fill="hsl(${hue} 30% 4%)"><ellipse cx="${fx}" cy="${fy - h * 0.07}" rx="${h * 0.012}" ry="${h * 0.014}"/><path d="M${fx - h * 0.02} ${fy} L${fx - h * 0.012} ${fy - h * 0.058} Q${fx} ${fy - h * 0.066} ${fx + h * 0.012} ${fy - h * 0.058} L${fx + h * 0.02} ${fy} Z"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky0}"/><stop offset="1" stop-color="${sky1}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="planet" cx=".35" cy=".35"><stop offset="0" stop-color="hsl(${(hue + 20) % 360} 80% 75%)"/><stop offset="1" stop-color="hsl(${(hue + 300) % 360} 60% 25%)"/></radialGradient>
<linearGradient id="fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".6" stop-color="#cfd6e4" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${variant + 3}"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .22 0"/></filter>
</defs><rect width="${w}" height="${h}" fill="url(#sky)"/>${shapes}<rect width="${w}" height="${h}" filter="url(#grain)" opacity=".6"/><rect width="${w}" height="${h}" fill="url(#vig)"/></svg>`;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo media is for development only.');
  const sharp = (await import('sharp')).default;
  const { createDb, movies, movieMedia } = await import('@cinekart/db');
  const { eq } = await import('drizzle-orm');
  const { randomUUID } = await import('node:crypto');
  const { loadEnv } = await import('../config/env');
  const { StorageService } = await import('../common/storage.service');
  const env = loadEnv();
  const storage = new StorageService(env);
  await storage.onModuleInit();
  const { db, close } = createDb({ url: env.DATABASE_URL, max: 1 });
  const root = join(__dirname, '../../../../../.scratch/media/trailers');
  try {
    const films = await db.select().from(movies);
    const media = await db.select().from(movieMedia);
    let made = 0;
    for (const m of films) {
      const have = (k: string) => media.filter((x) => x.movieId === m.id && x.kind === k).length;
      const put = async (kind: 'poster' | 'backdrop' | 'still' | 'trailer', buf: Buffer, mime: string, ext: string, sort = 0) => {
        const key = `movies/${m.id}/${kind}-${randomUUID().slice(0, 8)}.${ext}`;
        await storage.put(key, buf, mime, buf.length);
        await db.insert(movieMedia).values({ movieId: m.id, kind, sourceKey: key, sortOrder: sort, ...(kind === 'trailer' ? { hlsKey: key, transcodeStatus: 'ready' as const } : {}), meta: { sizeBytes: buf.length, mime, generated: true } });
        made++;
      };
      const jpg = (svg: string) => sharp(Buffer.from(svg)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
      if (!have('poster')) await put('poster', await jpg(art(800, 1200, m.title, m.genres, 0)), 'image/jpeg', 'jpg');
      if (!have('backdrop')) await put('backdrop', await jpg(art(1920, 1080, m.title, m.genres, 2)), 'image/jpeg', 'jpg');
      if (!have('still')) for (let i = 0; i < 5; i++) await put('still', await jpg(art(1600, 900, m.title, m.genres, i + 1)), 'image/jpeg', 'jpg', i);
      const file = join(root, `${m.slug}.mp4`);
      if (!have('trailer') && existsSync(file)) await put('trailer', readFileSync(file), 'video/mp4', 'mp4');
    }
    console.log(`Uploaded ${made} media files for ${films.length} films.`);
  } finally {
    await close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
