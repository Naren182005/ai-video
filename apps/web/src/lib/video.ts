import { createAdminClient } from '@/lib/supabase/server';
import type { Episode } from '@/lib/types';

export type EmbedKind = 'video' | 'iframe';

export interface PlayableResult {
  unlocked: boolean;
  playableUrl: string | null;
  embedKind: EmbedKind | null;
}

function normalizeExternalUrl(rawUrl: string): { url: string; kind: EmbedKind } {
  const trimmed = rawUrl.trim();

  // YouTube watch / shorts / youtu.be -> embed URL
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/
  );
  if (ytMatch?.[1]) {
    return {
      url: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0&playsinline=1`,
      kind: 'iframe',
    };
  }

  // Google Drive share URL -> preview iframe
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveMatch?.[1]) {
    return {
      url: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
      kind: 'iframe',
    };
  }

  // Direct MP4 / WebM / media URL
  return { url: trimmed, kind: 'video' };
}

/**
 * Abstracts video hosting (pasted URLs, Supabase Storage signed URLs,
 * or future Cloudflare Stream / R2) behind a single server-side check.
 */
export async function getPlayableUrl(
  episode: Episode,
  user: { id: string } | null
): Promise<PlayableResult> {
  const isFree = episode.is_free || episode.episode_number <= 2;

  let hasAccess = isFree;

  if (!hasAccess && user) {
    const admin = createAdminClient();
    const { data: unlock } = await admin
      .from('unlocks')
      .select('id')
      .eq('user_id', user.id)
      .eq('episode_id', episode.id)
      .maybeSingle();

    if (unlock) {
      hasAccess = true;
    }
  }

  if (!hasAccess) {
    return { unlocked: false, playableUrl: null, embedKind: null };
  }

  if (episode.video_source === 'storage') {
    const admin = createAdminClient();
    const { data, error } = await admin.storage
      .from('videos')
      .createSignedUrl(episode.video_url, 60 * 60); // 1 hour signed URL

    if (error || !data?.signedUrl) {
      return { unlocked: true, playableUrl: null, embedKind: null };
    }

    return {
      unlocked: true,
      playableUrl: data.signedUrl,
      embedKind: 'video',
    };
  }

  const normalized = normalizeExternalUrl(episode.video_url);
  return {
    unlocked: true,
    playableUrl: normalized.url,
    embedKind: normalized.kind,
  };
}
