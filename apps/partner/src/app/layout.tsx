import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ThemeScript } from '@cinekart/ui';
import { Providers } from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = { title: { default: 'CineKart Partner', template: '%s · CineKart Partner' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
