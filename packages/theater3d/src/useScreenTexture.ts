import { useEffect, useState } from 'react';
import { CanvasTexture, LinearFilter, SRGBColorSpace, VideoTexture, type Texture } from 'three';

export interface ScreenMedia {
  texture: Texture;
  /** Whether the audio is currently unmuted. */
  muted: boolean;
  setMuted: (muted: boolean) => void;
  /** 'playing' once frames are flowing; 'blocked' if the browser refused autoplay. */
  status: 'loading' | 'playing' | 'blocked' | 'error' | 'idle';
}

/**
 * Plays a self-hosted video (HLS or MP4) onto a WebGL texture. YouTube embeds cannot be used here:
 * browsers do not expose cross-origin iframes as textures, which is why trailers are transcoded to HLS.
 * With no source, an animated idle loop renders instead so the screen is never a black void.
 */
export function useScreenTexture(src: string | null | undefined): ScreenMedia {
  const [state, setState] = useState<Omit<ScreenMedia, 'setMuted'>>(() => ({
    texture: blankTexture(),
    muted: true,
    status: 'idle',
  }));
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!src) {
      const idle = idleTexture();
      setVideo(null);
      setState({ texture: idle, muted: true, status: 'idle' });
      return () => idle.dispose();
    }

    const el = document.createElement('video');
    el.crossOrigin = 'anonymous';
    el.muted = true; // required for autoplay; the viewer unmutes with one tap
    el.loop = true;
    el.playsInline = true;
    el.preload = 'auto';

    const texture = new VideoTexture(el);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;

    let hls: { destroy: () => void } | null = null;
    let disposed = false;
    setVideo(el);
    setState({ texture, muted: true, status: 'loading' });

    const play = () =>
      el.play().then(
        () => !disposed && setState((s) => ({ ...s, status: 'playing' })),
        () => !disposed && setState((s) => ({ ...s, status: 'blocked' })),
      );

    (async () => {
      if (/\.m3u8($|\?)/.test(src) && !el.canPlayType('application/vnd.apple.mpegurl')) {
        const { default: Hls } = await import('hls.js');
        if (disposed) return;
        if (!Hls.isSupported()) return setState((s) => ({ ...s, status: 'error' }));
        const instance = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 20 });
        hls = instance;
        instance.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) setState((s) => ({ ...s, status: 'error' }));
        });
        instance.loadSource(src);
        instance.attachMedia(el);
        instance.on(Hls.Events.MANIFEST_PARSED, () => void play());
      } else {
        el.src = src; // MP4, or HLS on Safari
        void play();
      }
    })();

    return () => {
      disposed = true;
      hls?.destroy();
      el.pause();
      el.removeAttribute('src');
      el.load();
      texture.dispose();
    };
  }, [src]);

  const setMuted = (muted: boolean) => {
    if (video) {
      video.muted = muted;
      if (!muted) void video.play();
    }
    setState((s) => ({ ...s, muted }));
  };

  return { ...state, setMuted };
}

/** A black placeholder for the first render, replaced as soon as the effect picks a source. */
function blankTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  return new CanvasTexture(canvas);
}

/** A slow-moving gradient with a wordmark, used when a movie has no trailer. */
function idleTexture(): Texture & { dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 428;
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  let raf = 0;
  const draw = (t: number) => {
    const phase = (t / 6000) % 1;
    const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    g.addColorStop(0, `hsl(${230 + Math.sin(phase * Math.PI * 2) * 30} 60% 14%)`);
    g.addColorStop(1, `hsl(${290 + Math.cos(phase * Math.PI * 2) * 30} 55% 22%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '600 72px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CineKart', canvas.width / 2, canvas.height / 2 + 10);
    ctx.font = '400 26px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('Your show starts soon', canvas.width / 2, canvas.height / 2 + 56);
    texture.needsUpdate = true;
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  const baseDispose = texture.dispose.bind(texture);
  texture.dispose = () => {
    cancelAnimationFrame(raf);
    baseDispose();
  };
  return texture;
}
