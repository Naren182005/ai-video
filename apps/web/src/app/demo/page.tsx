import type { Metadata } from 'next';
import { createSampleLayout } from '@cinekart/seat-geometry';
import type { SeatStatus } from '@cinekart/contracts';
import { SeatExperience } from '@/components/SeatExperience';

export const metadata: Metadata = { title: '3D hall demo' };

/** Deterministic pseudo-random so the demo hall looks the same on every load. */
function demoAvailability(keys: string[]): Record<string, Exclude<SeatStatus, 'available'>> {
  const out: Record<string, Exclude<SeatStatus, 'available'>> = {};
  for (const key of keys) {
    let h = 0;
    for (const ch of key) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
    const r = (h % 100) / 100;
    if (r < 0.2) out[key] = 'sold';
    else if (r < 0.26) out[key] = 'held';
  }
  return out;
}

const DEMO_PRICES = { standard: 22000, premium: 32000, recliner: 65000, couple: 60000, wheelchair: 22000, companion: 22000 };

/** Works without the API or database. Add ?video=<https url to an .m3u8 or .mp4 with CORS enabled> to test playback. */
export default async function DemoPage({ searchParams }: { searchParams: Promise<{ video?: string }> }) {
  const { video } = await searchParams;
  const layout = createSampleLayout();
  const keys = layout.rows.flatMap((r) => r.seats.map((s) => s.id));

  return (
    <SeatExperience
      title="Orbit of Ashes"
      subtitle="Demo hall · Audi 1 · 178 seats"
      layout={layout}
      prices={DEMO_PRICES}
      unavailable={demoAvailability(keys)}
      videoSrc={video && /^https?:\/\//.test(video) ? video : null}
    />
  );
}
