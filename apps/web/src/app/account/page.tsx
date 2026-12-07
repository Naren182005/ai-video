import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountView } from './AccountView';

export const metadata: Metadata = { title: 'Your account' };

export default function AccountPage() {
  return (
    <main id="main-content" className="min-h-[70vh]">
      <Suspense>
        <AccountView />
      </Suspense>
    </main>
  );
}
