'use client';

import { useEffect, useState } from 'react';

const KEY = 'ck-theme';

/** Runs in <head> before first paint so a saved dark choice never flashes light. Light is the default. */
export function ThemeScript() {
  const js = `try{if(localStorage.getItem('${KEY}')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}

/** Sun / moon switch for the whole site, remembered on this device. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    // Follow the page itself, so every toggle (header, footer) shows the same state whichever one was pressed.
    const read = () => setDark(document.documentElement.dataset.theme === 'dark');
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  const flip = () => {
    const next = !dark;
    setDark(next);
    if (next) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(KEY, next ? 'dark' : 'light'); } catch { /* storage blocked: still switches for this visit */ }
  };
  return (
    <button type="button" onClick={flip} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'}
      className={`relative grid size-10 place-items-center overflow-hidden rounded-full transition hover:bg-fg/10 ${className}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden className={`absolute transition duration-500 ${dark ? 'rotate-90 scale-0 opacity-0' : 'scale-100 opacity-100'}`}>
        <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden className={`absolute transition duration-500 ${dark ? 'scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'}`}>
        <path d="M20.5 14.5A8.5 8.5 0 019.5 3.5a8.5 8.5 0 1011 11z" />
      </svg>
    </button>
  );
}
