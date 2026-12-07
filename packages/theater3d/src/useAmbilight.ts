import { useEffect, useRef, type MutableRefObject } from 'react';
import { Color, type Texture } from 'three';

/**
 * The average colour of what is on screen, sampled a few times a second from a tiny offscreen canvas.
 * It drives the light that spills from the screen onto the room. If the video is cross-origin and
 * the browser refuses to read pixels, the colour stays at a calm blue-white instead of failing.
 */
export function useAmbilight(texture: Texture): MutableRefObject<{ color: Color; level: number }> {
  const out = useRef({ color: new Color('#8fa4d8'), level: 0.5 });
  useEffect(() => {
    const probe = document.createElement('canvas');
    probe.width = 24;
    probe.height = 10;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    let blocked = false;
    const tick = () => {
      const img = texture.image as CanvasImageSource & { readyState?: number };
      if (blocked || !img || (typeof img.readyState === 'number' && img.readyState < 2)) return;
      try {
        ctx.drawImage(img, 0, 0, 24, 10);
        const d = ctx.getImageData(0, 0, 24, 10).data;
        let r = 0, g = 0, b = 0;
        const n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) { r += d[i]!; g += d[i + 1]!; b += d[i + 2]!; }
        r /= n * 255; g /= n * 255; b /= n * 255;
        out.current.color.setRGB(r, g, b);
        out.current.level = Math.min(1, (r + g + b) / 3 * 2.2);
      } catch {
        blocked = true; // tainted canvas: keep the default
      }
    };
    const id = setInterval(tick, 350);
    return () => clearInterval(id);
  }, [texture]);
  return out;
}
