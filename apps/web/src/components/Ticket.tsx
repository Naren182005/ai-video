'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** Scannable QR of the booking code. Rendered client-side as an SVG data URL. */
export function TicketQR({ code, size = 120 }: { code: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(`cinekart:${code}`, { margin: 1, width: size * 2, color: { dark: '#2b2118', light: '#ffffff' } }).then((u) => live && setSrc(u), () => {});
    return () => { live = false; };
  }, [code, size]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} width={size} height={size} alt={`QR code for booking ${code}`} className="rounded-lg" /> : <div className="skeleton" style={{ width: size, height: size }} />;
}

/** Google-calendar friendly .ics download. */
export function calendarHref(title: string, where: string, startIso: string, minutes = 150) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const s = new Date(startIso);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CineKart//EN', 'BEGIN:VEVENT', `UID:${f(s)}-${title.replace(/\W/g, '')}@cinekart`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s)}`, `DTEND:${f(new Date(s.getTime() + minutes * 60000))}`, `SUMMARY:${title}`, `LOCATION:${where}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}
