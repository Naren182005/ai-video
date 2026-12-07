'use client';

import { useAuth } from '@cinekart/auth-client';
import { Card, ChangePasswordForm, PageHeader } from '@cinekart/ui';

export default function SecurityPage() {
  const { client, user } = useAuth();
  return (
    <>
      <PageHeader title="My security" subtitle={`Signed in as ${user?.email}`} />
      <div className="space-y-6">
        <ChangePasswordForm onSubmit={async (c, n) => void (await client.changePassword(c, n))} />
        <Card className="max-w-md text-sm text-fg/60">
          Two-factor sign-in is required for every admin. To move to a new phone, ask a super admin to use <strong>Reset access</strong> on the Admin team page.
        </Card>
      </div>
    </>
  );
}
