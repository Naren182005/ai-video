'use client';

import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';

const KNOWN: Record<string, string> = {
  'Orbit of Ashes': '/orbit-of-ashes.webp',
  'Monsoon Letters': '/monsoon-letters.webp',
  'The Last Over': '/the-last-over.webp',
};

export const titleHue = (s: string) => {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
};

/** Rough RGB → HSL, enough to rank pixels by how vivid they are. */
function hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/**
 * Samples the poster and returns its most characterful hue: the weighted centre of the vivid, mid-light pixels
 * (so a near-black poster with one orange sun reads as orange, not brown). Same-origin or CORS images only;
 * anything else falls back to a hue derived from the title, so every film still gets its own colour.
 */
function usePosterHue(title: string, url: string | null): number {
  const fallback = titleHue(title);
  const [hue, setHue] = useState(fallback);
  const src = url || KNOWN[title];
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 48; c.height = 72;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, 48, 72);
        const px = g.getImageData(0, 0, 48, 72).data;
        let x = 0, y = 0, w = 0;
        for (let i = 0; i < px.length; i += 4) {
          const [h, s, l] = hsl(px[i]!, px[i + 1]!, px[i + 2]!);
          const weight = s * s * (1 - Math.abs(l - 0.5) * 2);
          if (weight < 0.05) continue;
          x += Math.cos((h * Math.PI) / 180) * weight;
          y += Math.sin((h * Math.PI) / 180) * weight;
          w += weight;
        }
        if (w > 1) setHue(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
      } catch { /* tainted canvas: keep the title hue */ }
    };
    img.src = src;
  }, [src]);
  return hue;
}

/**
 * Wraps a film's page in its own palette. Everything inside can use var(--amb) (vivid), var(--amb-soft)
 * (glow) and var(--amb-deep) (shadowed background), so each film's page carries the colour of its poster.
 */
export function AmbientRoot({ title, posterUrl, className = '', children }: { title: string; posterUrl: string | null; className?: string; children: ReactNode }) {
  const h = Math.round(usePosterHue(title, posterUrl));
  const vars = {
    '--amb': `hsl(${h} 88% 62%)`,
    '--amb-soft': `hsl(${h} 90% 60% / 0.28)`,
    '--amb-deep': `hsl(${h} 45% 9%)`,
    transition: '--amb 1s, --amb-soft 1s, --amb-deep 1s',
  } as CSSProperties;
  return <div className={className} style={vars}>{children}</div>;
}
