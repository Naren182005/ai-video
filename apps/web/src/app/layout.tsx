import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { ThemeScript } from '@/components/Theme';
import { RouteProgress } from '@/components/RouteProgress';
import { getCurrentUser } from '@/lib/auth';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'CineKart: Short Dramas', template: '%s · CineKart' },
  description: 'Stream serialized short dramas from local creators.',
};
export const viewport: Viewport = { themeColor: '#0c0b0e' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await getCurrentUser().catch(() => ({ user: null, profile: null }));

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-screen bg-night text-[#f4efe6] antialiased">
        <a className="skip-link" href="#page-content">Skip to content</a>
        <RouteProgress />
        <SiteHeader user={user} profile={profile} />
        <div id="page-content" tabIndex={-1} className="outline-none">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
