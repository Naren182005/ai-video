import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import type { Profile, UserRole } from '@/lib/types';

export interface AuthContext {
  user: { id: string; email?: string } | null;
  profile: Profile | null;
}

export async function getCurrentUser(): Promise<AuthContext> {
  if (!isSupabaseConfigured()) {
    return { user: null, profile: null };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, profile: null };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  return {
    user: { id: user.id, email: user.email },
    profile: (profile as Profile | null) ?? null,
  };
}

export async function requireRole(allowed: UserRole[]): Promise<{
  user: { id: string; email?: string };
  profile: Profile;
}> {
  const { user, profile } = await getCurrentUser();
  if (!user || !profile) {
    redirect('/login');
  }
  if (!allowed.includes(profile.role)) {
    redirect('/');
  }
  return { user, profile };
}
