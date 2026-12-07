'use client';

import { useState } from 'react';
import { Check, LiveIcon, Play, Share2 } from './Icon';
import { openTrailer } from './Media';
import { WatchlistButton } from './WatchlistButton';

/** Secondary hero actions: watch the trailer, save to the list, share. */
export function MovieActions({ slug, title, trailerUrl, soon }: { slug: string; title: string; trailerUrl: string | null; soon: boolean }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href.split('#')[0]!;
    if (navigator.share) return void navigator.share({ title, url }).catch(() => undefined);
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const pill = 'inline-flex h-12 items-center gap-2 rounded-full border border-white/35 px-5 font-semibold backdrop-blur transition hover:bg-white/10 [&_*:not(.keep-dark)]:!text-white';
  return (
    <>
      {trailerUrl && (
        <button onClick={openTrailer} className={pill}>
          <span className="grid size-6 place-items-center rounded-full bg-white"><Play size={12} fill="currentColor" className="keep-dark text-night" aria-hidden /></span>
          Watch trailer
        </button>
      )}
      <span className={pill}><WatchlistButton slug={slug} label={soon ? 'remind' : 'save'} /></span>
      <button onClick={share} className={pill} aria-live="polite">
        {copied ? <><Check size={16} aria-hidden /> Link copied</> : <><LiveIcon icon={Share2} size={16} /> Share</>}
      </button>
    </>
  );
}
