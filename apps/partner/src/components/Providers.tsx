'use client';

import { AuthProvider } from '@cinekart/auth-client';
import type { ReactNode } from 'react';

const OPTIONS = { baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000', audience: 'partner' as const };

export function Providers({ children }: { children: ReactNode }) {
  return <AuthProvider options={OPTIONS}>{children}</AuthProvider>;
}
