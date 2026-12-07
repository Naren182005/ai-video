import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/components/Providers';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { ThemeScript } from '@/components/Theme';
import { RouteProgress } from '@/components/RouteProgress';
import { api } from '@/lib/api';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'CineKart: book movie tickets in 3D', template: '%s · CineKart' },
  description: 'Pick your seat in a 3D theatre and see the screen from it before you book.',
};
export const viewport: Viewport = { themeColor: '#f6f1e9' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const cities = await api.cities().catch(() => []);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-screen antialiased">
        <Providers>
          <a className="skip-link" href="#page-content">Skip to content</a>
          <RouteProgress />
          <SiteHeader cities={cities} />
          <div id="page-content" tabIndex={-1} className="outline-none">{children}</div>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
