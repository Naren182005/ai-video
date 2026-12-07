'use client';

import { ArrowLeft, X, SkeletonDetail } from '@cinekart/ui';

import { useAuth } from '@cinekart/auth-client';
import { CERTIFICATES, FORMATS, type AdminMovieDetail } from '@cinekart/contracts';
import { Alert, Button, Card, ChipGroup, Field, PageHeader, Select, TextArea, useApi, useToast } from '@cinekart/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface Form {
  title: string;
  synopsis: string;
  runtimeMin: string;
  certificate: string;
  languages: string;
  genres: string;
  formats: string[];
  releaseDate: string;
  status: string;
}
const EMPTY: Form = { title: '', synopsis: '', runtimeMin: '120', certificate: 'UA 13+', languages: '', genres: '', formats: ['2D'], releaseDate: '', status: 'draft' };
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function MovieEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const { client, user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const canEdit = user?.adminRole === 'content' || user?.adminRole === 'super_admin';

  const { data, error, setData } = useApi(() => (isNew ? Promise.resolve(null) : client.request<AdminMovieDetail>(`/admin/movies/${id}`)), [client, id, isNew]);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm({
      title: data.title, synopsis: data.synopsis ?? '', runtimeMin: String(data.runtimeMin), certificate: data.certificate, languages: data.languages.join(', '),
      genres: data.genres.join(', '), formats: data.formats, releaseDate: data.releaseDate ?? '', status: data.status,
    });
  }, [data]);

  if (error) return <Alert>{messageOf(error)}</Alert>;
  if (!isNew && !data) return <SkeletonDetail />;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setFormError(null);
    const body = {
      title: form.title, synopsis: form.synopsis || null, runtimeMin: Number(form.runtimeMin), certificate: form.certificate,
      languages: list(form.languages), genres: list(form.genres), formats: form.formats, releaseDate: form.releaseDate || null, status: form.status,
    };
    setSaving(true);
    try {
      if (isNew) {
        const created = await client.request<AdminMovieDetail>('/admin/movies', { method: 'POST', body: JSON.stringify(body) });
        toast.ok('Movie created. Now add a poster and trailer.');
        router.replace(`/movies/${created.id}`);
      } else {
        setData(await client.request<AdminMovieDetail>(`/admin/movies/${id}`, { method: 'PATCH', body: JSON.stringify(body) }));
        toast.ok('Saved');
      }
    } catch (e) {
      setFormError(messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/movies" className="text-fg/50 hover:text-fg"><ArrowLeft size={14} aria-hidden className="mr-1 inline" />Movies</Link></p>
      <PageHeader title={isNew ? 'Add a movie' : data!.title} subtitle={!isNew && `/${data!.slug}`} />
      {!canEdit && <div className="mb-4"><Alert kind="info">You can view the catalog, but only content admins can change it.</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="space-y-4 lg:col-span-3">
          <fieldset disabled={!canEdit} className="space-y-4">
            <Field label="Title" required maxLength={150} value={form.title} onChange={(e) => set('title', e.target.value)} />
            <TextArea label="Synopsis" rows={4} maxLength={2000} value={form.synopsis} onChange={(e) => set('synopsis', e.target.value)} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Runtime (minutes)" type="number" min={20} max={400} value={form.runtimeMin} onChange={(e) => set('runtimeMin', e.target.value)} />
              <Select label="Certificate" value={form.certificate} onChange={(e) => set('certificate', e.target.value)}>{CERTIFICATES.map((c) => <option key={c}>{c}</option>)}</Select>
              <Field label="Release date" type="date" value={form.releaseDate} onChange={(e) => set('releaseDate', e.target.value)} />
            </div>
            <Field label="Languages" hint="Comma separated, e.g. Hindi, English" value={form.languages} onChange={(e) => set('languages', e.target.value)} />
            <Field label="Genres" hint="Comma separated, e.g. Drama, Thriller" value={form.genres} onChange={(e) => set('genres', e.target.value)} />
            <ChipGroup label="Formats" options={FORMATS.map((f) => ({ value: f, label: f.replace('_', ' ') }))} value={form.formats} onChange={(v) => set('formats', v)} />
            <Select label="Status" value={form.status} onChange={(e) => set('status', e.target.value)}
              hint="Draft is hidden from customers and theaters. Archive a movie once it stops playing.">
              <option value="draft">Draft</option><option value="coming_soon">Coming soon</option><option value="now_showing">Now showing</option><option value="archived">Archived</option>
            </Select>
          </fieldset>
          {formError && <Alert>{formError}</Alert>}
          {canEdit && <Button onClick={save} loading={saving}>{isNew ? 'Create movie' : 'Save changes'}</Button>}
        </Card>

        {!isNew && data && (
          <div className="space-y-6 lg:col-span-2">
            <MediaCard movie={data} onChange={setData} canEdit={canEdit} />
            <CreditsCard movie={data} onChange={setData} canEdit={canEdit} />
          </div>
        )}
      </div>
    </>
  );
}

function MediaCard({ movie, onChange, canEdit }: { movie: AdminMovieDetail; onChange: (m: AdminMovieDetail) => void; canEdit: boolean }) {
  const { client } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const kinds = [
    { kind: 'poster', label: 'Poster', accept: 'image/jpeg,image/png,image/webp', hint: 'JPEG, PNG or WebP, up to 5 MB. Portrait works best.' },
    { kind: 'backdrop', label: 'Backdrop', accept: 'image/jpeg,image/png,image/webp', hint: 'Wide image for the movie page, up to 8 MB.' },
    { kind: 'trailer', label: 'Trailer', accept: 'video/mp4', hint: 'MP4 (H.264), up to 150 MB. Plays on the 3D theater screen.' },
  ] as const;

  const upload = async (kind: string, file: File) => {
    setBusy(kind);
    try {
      const updated = await client.request<AdminMovieDetail>(`/admin/movies/${movie.id}/media/${kind}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file });
      onChange(updated);
      toast.ok(`${kind} uploaded`);
    } catch (e) {
      toast.error(messageOf(e));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (mediaId: string) => {
    try {
      onChange(await client.request<AdminMovieDetail>(`/admin/movies/${movie.id}/media/${mediaId}`, { method: 'DELETE' }));
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  return (
    <Card>
      <h2 className="mb-3 font-medium">Artwork and trailer</h2>
      <div className="space-y-5">
        {kinds.map((k) => {
          const item = movie.media.find((m) => m.kind === k.kind);
          return (
            <div key={k.kind}>
              <p className="text-sm text-fg/70">{k.label}</p>
              {item && k.kind !== 'trailer' && /* eslint-disable-next-line @next/next/no-img-element */ <img src={item.url} alt={`${k.label} of ${movie.title}`} className="mt-2 max-h-40 rounded-lg object-cover" />}
              {item && k.kind === 'trailer' && <video src={item.url} controls preload="metadata" className="mt-2 w-full rounded-lg bg-black" />}
              <div className="mt-2 flex items-center gap-3">
                {canEdit && <UploadButton label={item ? 'Replace' : 'Upload'} accept={k.accept} busy={busy === k.kind} onFile={(f) => upload(k.kind, f)} />}
                {canEdit && item && <button onClick={() => remove(item.id)} className="text-xs text-red-700 hover:underline">Remove</button>}
                {item?.sizeBytes && <span className="text-xs text-fg/40">{(item.sizeBytes / 1024 / 1024).toFixed(1)} MB</span>}
              </div>
              <p className="mt-1 text-xs text-fg/40">{k.hint}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function UploadButton({ label, accept, busy, onFile }: { label: string; accept: string; busy: boolean; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={accept} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <Button size="sm" variant="secondary" loading={busy} onClick={() => ref.current?.click()}>{busy ? 'Uploading…' : label}</Button>
    </>
  );
}

function CreditsCard({ movie, onChange, canEdit }: { movie: AdminMovieDetail; onChange: (m: AdminMovieDetail) => void; canEdit: boolean }) {
  const { client } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState(movie.credits);
  const [saving, setSaving] = useState(false);
  useEffect(() => setRows(movie.credits), [movie.credits]);
  const ROLES = ['cast', 'director', 'writer', 'music', 'producer'];

  const save = async () => {
    setSaving(true);
    try {
      const credits = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), role: r.role, character: r.character?.trim() || null }));
      onChange(await client.request<AdminMovieDetail>(`/admin/movies/${movie.id}/credits`, { method: 'PUT', body: JSON.stringify({ credits }) }));
      toast.ok('Cast and crew saved');
    } catch (e) {
      toast.error(messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h2 className="mb-3 font-medium">Cast and crew</h2>
      <fieldset disabled={!canEdit} className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label="Name" value={r.name} placeholder="Name" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="min-w-0 flex-1 rounded-lg border border-line bg-ink px-2 py-1.5 text-sm" />
            <select aria-label="Role" value={r.role} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} className="rounded-lg border border-line bg-ink px-2 py-1.5 text-sm">
              {ROLES.map((x) => <option key={x}>{x}</option>)}
            </select>
            {r.role === 'cast' && <input aria-label="Character" value={r.character ?? ''} placeholder="Character" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, character: e.target.value } : x)))} className="hidden w-28 rounded-lg border border-line bg-ink px-2 py-1.5 text-sm sm:block" />}
            <button type="button" aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="px-1 text-fg/40 hover:text-red-700"><X size={14} aria-hidden /></button>
          </div>
        ))}
        {!rows.length && <p className="text-sm text-fg/40">No cast or crew yet.</p>}
      </fieldset>
      {canEdit && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setRows([...rows, { name: '', role: 'cast', character: null }])}>Add person</Button>
          <Button size="sm" onClick={save} loading={saving}>Save</Button>
        </div>
      )}
    </Card>
  );
}
