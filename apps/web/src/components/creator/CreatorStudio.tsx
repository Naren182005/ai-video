'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Episode, Profile, Series, VideoSource } from '@/lib/types';

export interface SeriesWithEpisodes extends Series {
  episodes: Episode[];
}

interface CreatorStudioProps {
  profile: Profile;
  initialSeries: SeriesWithEpisodes[];
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function CreatorStudio({ profile, initialSeries }: CreatorStudioProps) {
  const router = useRouter();
  const [seriesList, setSeriesList] = useState<SeriesWithEpisodes[]>(initialSeries);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    initialSeries[0]?.id ?? ''
  );

  // New Series form state
  const [seriesTitle, setSeriesTitle] = useState('');
  const [seriesDesc, setSeriesDesc] = useState('');
  const [seriesThumb, setSeriesThumb] = useState('');
  const [seriesBusy, setSeriesBusy] = useState(false);
  const [seriesMsg, setSeriesMsg] = useState<string | null>(null);

  // New Episode form state
  const [epNumber, setEpNumber] = useState<number>(() => {
    const first = initialSeries[0];
    return first ? first.episodes.length + 1 : 1;
  });
  const [epTitle, setEpTitle] = useState('');
  const [epPrice, setEpPrice] = useState<number>(20);
  const [videoSource, setVideoSource] = useState<VideoSource>('url');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [epBusy, setEpBusy] = useState(false);
  const [epMsg, setEpMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isFreeEpisode = epNumber <= 2;

  const handleSelectSeries = (id: string) => {
    setSelectedSeriesId(id);
    const found = seriesList.find((s) => s.id === id);
    if (found) {
      const maxEp = found.episodes.reduce((m, e) => Math.max(m, e.episode_number), 0);
      setEpNumber(maxEp + 1);
    }
    setEpMsg(null);
    setError(null);
  };

  const handleCreateSeries = async (e: FormEvent) => {
    e.preventDefault();
    setSeriesBusy(true);
    setError(null);
    setSeriesMsg(null);

    try {
      const supabase = createClient();
      const { data, error: insertErr } = await supabase
        .from('series')
        .insert({
          creator_id: profile.id,
          title: seriesTitle.trim(),
          description: seriesDesc.trim(),
          thumbnail_url: seriesThumb.trim(),
          status: 'pending',
        })
        .select('*')
        .single();

      if (insertErr) throw insertErr;

      const created: SeriesWithEpisodes = { ...(data as Series), episodes: [] };
      setSeriesList((prev) => [created, ...prev]);
      setSelectedSeriesId(created.id);
      setEpNumber(1);
      setSeriesTitle('');
      setSeriesDesc('');
      setSeriesThumb('');
      setSeriesMsg('Series created and submitted for admin approval (pending).');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create series.');
    } finally {
      setSeriesBusy(false);
    }
  };

  const handleAddEpisode = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSeriesId) {
      setError('Please create or select a series first.');
      return;
    }

    setEpBusy(true);
    setError(null);
    setEpMsg(null);

    try {
      const supabase = createClient();
      let finalVideoUrl = videoUrl.trim();

      if (videoSource === 'storage') {
        if (!videoFile) {
          throw new Error('Please choose a short video file (MP4/WebM, max 50MB).');
        }
        const ext = videoFile.name.split('.').pop()?.toLowerCase() || 'mp4';
        const objectPath = `${profile.id}/${selectedSeriesId}/ep-${epNumber}-${Date.now()}.${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from('videos')
          .upload(objectPath, videoFile, {
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadErr) throw uploadErr;
        finalVideoUrl = objectPath;
      } else if (!finalVideoUrl) {
        throw new Error('Please paste a video URL (YouTube unlisted, Google Drive, or MP4).');
      }

      const { data, error: epErr } = await supabase
        .from('episodes')
        .insert({
          series_id: selectedSeriesId,
          episode_number: epNumber,
          title: epTitle.trim(),
          video_url: finalVideoUrl,
          video_source: videoSource,
          price_bdt: isFreeEpisode ? 0 : Math.max(0, Number(epPrice) || 0),
          is_free: isFreeEpisode,
          status: 'pending',
        })
        .select('*')
        .single();

      if (epErr) throw epErr;

      const createdEp = data as Episode;
      setSeriesList((prev) =>
        prev.map((s) =>
          s.id === selectedSeriesId
            ? {
                ...s,
                episodes: [...s.episodes, createdEp].sort(
                  (a, b) => a.episode_number - b.episode_number
                ),
              }
            : s
        )
      );

      setEpNumber((n) => n + 1);
      setEpTitle('');
      setVideoUrl('');
      setVideoFile(null);
      setEpMsg(`Episode ${createdEp.episode_number} uploaded as pending.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add episode.');
    } finally {
      setEpBusy(false);
    }
  };

  const selectedSeries = seriesList.find((s) => s.id === selectedSeriesId) ?? null;

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="rounded-2xl border border-brand/40 bg-brand/10 px-4 py-3 text-sm text-brand">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create Series Card */}
        <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
          <h2 className="font-display text-xl font-bold text-white">1. Create New Series</h2>
          <p className="mt-1 text-xs text-white/60">
            New series start as <span className="text-amber-300">pending</span> until approved by an admin.
          </p>

          {seriesMsg && (
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {seriesMsg}
            </div>
          )}

          <form onSubmit={handleCreateSeries} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                Series Title
              </label>
              <input
                type="text"
                required
                value={seriesTitle}
                onChange={(e) => setSeriesTitle(e.target.value)}
                placeholder="e.g., Midnight Rickshaw"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                Description
              </label>
              <textarea
                rows={3}
                required
                value={seriesDesc}
                onChange={(e) => setSeriesDesc(e.target.value)}
                placeholder="Short synopsis of your drama..."
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                Thumbnail URL
              </label>
              <input
                type="url"
                required
                value={seriesThumb}
                onChange={(e) => setSeriesThumb(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-gold focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={seriesBusy}
              className="w-full rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand/90 disabled:opacity-50"
            >
              {seriesBusy ? 'Creating...' : 'Create Series'}
            </button>
          </form>
        </section>

        {/* Add Episode Card */}
        <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
          <h2 className="font-display text-xl font-bold text-white">2. Add Episode</h2>
          <p className="mt-1 text-xs text-white/60">
            Episodes 1 &amp; 2 are automatically <span className="text-emerald-300">Free</span>. Episode 3+ require an unlock price in BDT.
          </p>

          {epMsg && (
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {epMsg}
            </div>
          )}

          <form onSubmit={handleAddEpisode} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                Target Series
              </label>
              <select
                value={selectedSeriesId}
                onChange={(e) => handleSelectSeries(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-night px-3.5 py-2.5 text-sm text-white focus:border-gold focus:outline-none"
              >
                {seriesList.length === 0 && <option value="">Create a series first</option>}
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                  Episode #
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={epNumber}
                  onChange={(e) => setEpNumber(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white focus:border-gold focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                  Price (BDT)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isFreeEpisode}
                  value={isFreeEpisode ? 0 : epPrice}
                  onChange={(e) => setEpPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white disabled:opacity-50 focus:border-gold focus:outline-none"
                />
              </div>
            </div>

            {isFreeEpisode && (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                Episode {epNumber} will be marked FREE automatically (Ep 1–2 rule).
              </p>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                Episode Title
              </label>
              <input
                type="text"
                required
                value={epTitle}
                onChange={(e) => setEpTitle(e.target.value)}
                placeholder="e.g., The Last Fare"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                Video Source
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVideoSource('url')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    videoSource === 'url'
                      ? 'border-gold bg-gold/15 text-gold'
                      : 'border-white/15 text-white/70 hover:border-white/30'
                  }`}
                >
                  Paste Video URL
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSource('storage')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    videoSource === 'storage'
                      ? 'border-gold bg-gold/15 text-gold'
                      : 'border-white/15 text-white/70 hover:border-white/30'
                  }`}
                >
                  Upload Short Clip
                </button>
              </div>
            </div>

            {videoSource === 'url' ? (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                  Video URL (YouTube unlisted, Google Drive, or direct MP4)
                </label>
                <input
                  type="url"
                  required
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or https://.../ep.mp4"
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-gold focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-white/60">
                  Short Video File (MP4/WebM, max 50MB)
                </label>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                  className="mt-1.5 w-full rounded-xl border border-dashed border-white/25 bg-black/30 px-3 py-2.5 text-xs text-white/80 file:mr-3 file:rounded-full file:border-0 file:bg-white/15 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={epBusy || !selectedSeriesId}
              className="w-full rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-night transition hover:bg-gold/90 disabled:opacity-50"
            >
              {epBusy ? 'Uploading...' : 'Add Episode'}
            </button>
          </form>
        </section>
      </div>

      {/* Creator's Series & Episodes List */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
        <h2 className="font-display text-xl font-bold text-white">Your Series &amp; Episodes</h2>
        {seriesList.length === 0 ? (
          <p className="mt-4 text-sm text-white/55">No series uploaded yet. Create your first one above.</p>
        ) : (
          <div className="mt-5 space-y-5">
            {seriesList.map((s) => (
              <div
                key={s.id}
                className={`rounded-2xl border p-4 transition ${
                  s.id === selectedSeries?.id
                    ? 'border-gold/40 bg-black/30'
                    : 'border-white/10 bg-black/20'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-display text-lg font-bold text-white">{s.title}</h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          STATUS_BADGE[s.status] ?? ''
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-white/60">{s.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectSeries(s.id)}
                    className="rounded-full border border-white/20 px-3 py-1 text-xs font-medium text-white/80 hover:border-gold hover:text-gold"
                  >
                    + Add Episode
                  </button>
                </div>

                {s.episodes.length > 0 ? (
                  <ul className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10 bg-black/20">
                    {s.episodes.map((ep) => (
                      <li key={ep.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-white/50">EP {ep.episode_number}</span>
                          <span className="font-medium text-white">{ep.title}</span>
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-white/60">
                            {ep.video_source}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={ep.is_free ? 'font-semibold text-emerald-300' : 'font-semibold text-gold'}>
                            {ep.is_free ? 'FREE' : `৳${ep.price_bdt}`}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              STATUS_BADGE[ep.status] ?? ''
                            }`}
                          >
                            {ep.status}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-white/45">No episodes added yet.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
