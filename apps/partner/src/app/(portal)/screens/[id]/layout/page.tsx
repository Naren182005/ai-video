'use client';

import { ArrowLeft, ArrowUp, ArrowDown, X, SkeletonDetail } from '@cinekart/ui';

import { useAuth } from '@cinekart/auth-client';
import type { LayoutVersionRow, ScreenRow } from '@cinekart/contracts';
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, Select, fmtDateTime, useApi, useToast } from '@cinekart/ui';
import { LayoutValidationError, buildHall, createSampleLayout, validateLayout, type SeatType, type TheaterLayout } from '@cinekart/seat-geometry';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { messageOf } from '@/lib/errors';
import { addRow, countByType, countSeats, fillRow, generateLayout, gridCols, moveRow, paintCell, removeRow, relabel, seatAt, spanOf, toggleGap, withRows, type TemplateOptions } from '@/lib/layout-tools';
import { SEAT_ORDER, SEAT_STYLE } from '@/lib/seat-style';

const TheaterCanvas = dynamic(() => import('@cinekart/theater3d').then((m) => m.TheaterCanvas), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-fg/40">Loading 3D preview…</div>,
});

interface LayoutResponse { layout: TheaterLayout | null; version: number | null; versions: LayoutVersionRow[] }
const CELL = 26;
const DEFAULT_TEMPLATE: TemplateOptions = { rows: 10, seatsPerRow: 16, aisleAfter: [3, 11], premiumRows: 2, reclinerRows: 1, wheelchairBays: true };

type Tool = SeatType | 'erase';

export default function LayoutEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { client } = useAuth();
  const toast = useToast();
  const screen = useApi(async () => (await client.request<ScreenRow[]>('/partner/screens')).find((s) => s.id === id) ?? null, [client, id]);
  const saved = useApi(() => client.request<LayoutResponse>(`/partner/screens/${id}/layout`), [client, id]);

  const [draft, setDraft] = useState<TheaterLayout | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<Tool>('standard');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [wizard, setWizard] = useState(false);
  const [show3d, setShow3d] = useState(true);
  const history = useRef<TheaterLayout[]>([]);

  // First load: use the saved layout, or start from a generated template.
  useEffect(() => {
    if (!saved.data || draft) return;
    setDraft(saved.data.layout ?? generateLayout(DEFAULT_TEMPLATE));
    setDirty(!saved.data.layout);
  }, [saved.data, draft]);

  const change = (next: TheaterLayout, remember = true) => {
    if (remember && draft) history.current = [...history.current.slice(-30), draft];
    setDraft(next);
    setDirty(true);
  };
  const undo = () => { const prev = history.current.pop(); if (prev) { setDraft(prev); setDirty(true); } };

  // Warn before leaving with unsaved work.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const check = useMemo(() => {
    if (!draft) return { hall: null, issues: [] as string[] };
    try {
      validateLayout(draft);
      return { hall: buildHall(draft), issues: [] as string[] };
    } catch (e) {
      return { hall: null, issues: e instanceof LayoutValidationError ? e.issues : [(e as Error).message] };
    }
  }, [draft]);

  if (screen.error || saved.error) return <Alert>{messageOf(screen.error ?? saved.error)}</Alert>;
  if (!draft || !screen.data) return <SkeletonDetail />;

  const seatCount = countSeats(draft);
  const counts = countByType(draft);
  const cols = gridCols(draft);
  const avgScore = check.hall ? Math.round(check.hall.seats.reduce((a, s) => a + s.score, 0) / Math.max(1, check.hall.seats.length)) : null;
  const canSave = dirty && check.issues.length === 0 && seatCount > 0;

  const save = async () => {
    setSaving(true); setSaveError(null);
    try {
      const res = await client.request<{ version: number; seatCount: number }>(`/partner/screens/${id}/layout`, { method: 'POST', body: JSON.stringify({ layout: draft }) });
      toast.ok(`Saved as version ${res.version} (${res.seatCount} seats). New shows will use it.`);
      setDirty(false);
      saved.reload();
    } catch (e) { setSaveError(messageOf(e)); } finally { setSaving(false); }
  };

  const loadVersion = async (v: number) => {
    try {
      const r = await client.request<LayoutResponse>(`/partner/screens/${id}/layout?version=${v}`);
      if (r.layout) { change(r.layout); toast.ok(`Loaded version ${v}. Save to publish it as a new version.`); }
    } catch (e) { toast.error(messageOf(e)); }
  };

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/screens" className="text-fg/50 hover:text-fg"><ArrowLeft size={14} aria-hidden className="mr-1 inline" />Screens</Link></p>
      <PageHeader title={`${screen.data.name} · seat layout`} subtitle={`${screen.data.cinemaName}. Draw the seats; the 3D hall customers walk through updates as you go.`}
        actions={<>
          <Button variant="ghost" onClick={undo} disabled={!history.current.length}>Undo</Button>
          <Button variant="secondary" onClick={() => setWizard(true)}>Start from template</Button>
          <Button onClick={save} loading={saving} disabled={!canSave}>{dirty ? 'Save new version' : 'Saved'}</Button>
        </>} />
      {saveError && <div className="mb-4"><Alert>{saveError}</Alert></div>}
      {check.issues.length > 0 && <div className="mb-4"><Alert kind="warn">Fix before saving: {check.issues.slice(0, 3).join('; ')}</Alert></div>}

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-4 xl:col-span-3">
          <Card>
            <div className="mb-3 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Seat tools">
              {SEAT_ORDER.map((t) => (
                <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${tool === t ? 'border-gold bg-gold/10 text-fg' : 'border-line text-fg/60 hover:border-fg/30'}`}>
                  <span className="flex h-5 w-5 items-center justify-center rounded text-[11px] font-semibold text-black" style={{ background: SEAT_STYLE[t].color }}>{SEAT_STYLE[t].glyph}</span>{SEAT_STYLE[t].label}
                </button>
              ))}
              <button aria-pressed={tool === 'erase'} onClick={() => setTool('erase')} className={`rounded-lg border px-2.5 py-1.5 text-xs ${tool === 'erase' ? 'border-red-400 bg-red-100 text-fg' : 'border-line text-fg/60 hover:border-fg/30'}`}>Erase</button>
            </div>
            <p className="mb-3 text-xs text-fg/40">Click or drag over the grid to paint. Empty space becomes an aisle. The screen is at the top.</p>
            <Grid layout={draft} cols={cols} tool={tool} onPaint={(r, c) => change(paintCell(draft, r, c, tool === 'erase' ? null : tool), false)} onStrokeStart={() => { history.current = [...history.current.slice(-30), draft]; }}
              onRowAction={(i, a) => {
                if (a === 'up' || a === 'down') change(moveRow(draft, i, a === 'up' ? -1 : 1));
                else if (a === 'remove') change(removeRow(draft, i));
                else if (a === 'gap') change(toggleGap(draft, i));
                else if (a === 'fill') change(fillRow(draft, i, tool === 'erase' ? 'standard' : tool));
              }} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => change(addRow(draft, 'front'))}>Add row at front</Button>
              <Button size="sm" variant="secondary" onClick={() => change(addRow(draft, 'back'))}>Add row at back</Button>
              <Button size="sm" variant="ghost" onClick={() => change(relabel(draft))}>Relabel rows A, B, C…</Button>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-medium">Hall and screen</h2>
            <HallSettings layout={draft} onChange={(l) => change(l)} />
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-2">
          <Card className="overflow-hidden !p-0">
            <div className="flex items-center justify-between px-5 pt-4">
              <h2 className="font-medium">3D preview</h2>
              <button onClick={() => setShow3d((v) => !v)} className="text-xs text-fg/50 hover:text-fg">{show3d ? 'Hide' : 'Show'}</button>
            </div>
            {show3d && (
              <div className="relative mt-3 h-[360px] bg-black">
                {check.hall ? <TheaterCanvas className="!absolute inset-0" cameraPreset="plan" hall={check.hall} quality="medium" muted /> : <p className="p-6 text-sm text-fg/40">Add seats to see the hall.</p>}
              </div>
            )}
            <p className="px-5 py-3 text-xs text-fg/40">Drag to orbit, scroll to zoom. Click a seat to see the view from it (customers can do this too).</p>
          </Card>

          <Card>
            <h2 className="mb-3 font-medium">Summary</h2>
            <p className="text-3xl font-semibold tabular-nums">{seatCount} <span className="text-base font-normal text-fg/50">seats in {draft.rows.length} rows</span></p>
            {avgScore !== null && <p className="mt-1 text-sm text-fg/55">Average view score {avgScore}/100</p>}
            <ul className="mt-3 space-y-1.5 text-sm">
              {SEAT_ORDER.filter((t) => counts[t]).map((t) => <li key={t} className="flex items-center justify-between"><span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: SEAT_STYLE[t].color }} />{SEAT_STYLE[t].label}</span><span className="tabular-nums text-fg/70">{counts[t]}</span></li>)}
            </ul>
          </Card>

          <Card>
            <h2 className="mb-3 font-medium">Saved versions</h2>
            <p className="mb-3 text-xs text-fg/40">Shows keep the version they were scheduled with, so changing the layout never moves seats that are already sold.</p>
            <ul className="space-y-2 text-sm">
              {saved.data?.versions.map((v) => (
                <li key={v.version} className="flex items-center justify-between gap-2">
                  <span>v{v.version} · {v.seatCount} seats <span className="text-xs text-fg/40">{fmtDateTime(v.createdAt)}</span></span>
                  <span className="flex items-center gap-2">{v.isActive && <Badge tone="good">Current</Badge>}<button className="text-xs text-gold-ink hover:underline" onClick={() => loadVersion(v.version)}>Load</button></span>
                </li>
              ))}
              {!saved.data?.versions.length && <li className="text-fg/40">Nothing saved yet.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <TemplateWizard open={wizard} onClose={() => setWizard(false)} hasSeats={seatCount > 0}
        onApply={(opts, sample) => { change(sample ? { ...createSampleLayout(), version: draft.version } : generateLayout(opts, { screen: draft.screen, firstRowDistanceM: draft.firstRowDistanceM, rakeStepM: draft.rakeStepM })); setWizard(false); }} />
    </>
  );
}

// ───────── The seat grid ─────────
function Grid({ layout, cols, tool, onPaint, onStrokeStart, onRowAction }: {
  layout: TheaterLayout; cols: number; tool: Tool; onPaint: (row: number, col: number) => void; onStrokeStart: () => void;
  onRowAction: (row: number, a: 'up' | 'down' | 'remove' | 'gap' | 'fill') => void;
}) {
  const painting = useRef(false);
  useEffect(() => {
    const up = () => (painting.current = false);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  return (
    <div className="overflow-x-auto pb-2" onPointerLeave={() => (painting.current = false)}>
      <div className="mx-auto mb-3 h-2 rounded-b-full bg-gradient-to-b from-fg/50 to-transparent" style={{ width: Math.min(cols * CELL, 520) }} aria-label="Screen" />
      <div className="min-w-max space-y-[3px]" role="grid" aria-label="Seat grid">
        {layout.rows.map((row, ri) => (
          <div key={ri} role="row" className={`flex items-center gap-1 ${row.gapBeforeM ? 'mt-3' : ''}`}>
            <span className="w-7 shrink-0 text-center text-xs font-medium text-fg/60">{row.label}</span>
            <div className="relative flex" style={{ width: cols * CELL, height: CELL }}>
              {Array.from({ length: cols }, (_, c) => {
                const seat = seatAt(row, c);
                const isStart = seat?.col === c;
                const span = seat ? spanOf(seat.type) : 1;
                if (seat && !isStart) return null;
                const style = seat ? SEAT_STYLE[seat.type] : null;
                return (
                  <button key={c} type="button" role="gridcell" aria-label={seat ? `Row ${row.label} seat ${seat.number}, ${style!.label}` : `Row ${row.label} empty column ${c + 1}`}
                    onPointerDown={(e) => { e.preventDefault(); painting.current = true; onStrokeStart(); onPaint(ri, c); }}
                    onPointerEnter={() => painting.current && onPaint(ri, c)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onStrokeStart(), onPaint(ri, c))}
                    className={`flex items-center justify-center rounded-[5px] text-[10px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-gold ${seat ? 'text-black' : 'border border-dashed border-fg/[0.07] hover:border-fg/30'}`}
                    style={{ width: CELL * span - 2, height: CELL - 2, margin: 1, background: style?.color, cursor: tool === 'erase' ? 'not-allowed' : 'crosshair', touchAction: 'none' }}>
                    {seat ? (span > 1 ? `${seat.number}` : seat.number) : ''}
                  </button>
                );
              })}
            </div>
            <div className="ml-1 flex shrink-0 gap-0.5 text-fg/40">
              <button title="Move row toward the screen" aria-label={`Move row ${row.label} up`} className="rounded px-1 hover:bg-fg/10 hover:text-fg" onClick={() => onRowAction(ri, 'up')}><ArrowUp size={14} aria-hidden /></button>
              <button title="Move row toward the back" aria-label={`Move row ${row.label} down`} className="rounded px-1 hover:bg-fg/10 hover:text-fg" onClick={() => onRowAction(ri, 'down')}><ArrowDown size={14} aria-hidden /></button>
              <button title="Make every seat in this row the selected type" aria-label={`Fill row ${row.label}`} className="rounded px-1 text-[11px] hover:bg-fg/10 hover:text-fg" onClick={() => onRowAction(ri, 'fill')}>fill</button>
              <button title="Walkway in front of this row" aria-pressed={!!row.gapBeforeM} aria-label={`Toggle walkway before row ${row.label}`} className={`rounded px-1 text-[11px] hover:bg-fg/10 hover:text-fg ${row.gapBeforeM ? 'text-gold-ink' : ''}`} onClick={() => onRowAction(ri, 'gap')}>gap</button>
              <button title="Delete row" aria-label={`Delete row ${row.label}`} className="rounded px-1 hover:bg-red-100 hover:text-red-700" onClick={() => onRowAction(ri, 'remove')}><X size={14} aria-hidden /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ───────── Hall settings ─────────
function Num({ label, value, onChange, min, max, step = 0.1, hint, optional }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; min: number; max: number; step?: number; hint?: string; optional?: boolean }) {
  return <Field label={label} type="number" min={min} max={max} step={step} hint={hint} value={value ?? ''} onChange={(e) => { const v = e.target.value; onChange(v === '' ? (optional ? undefined : min) : Number(v)); }} />;
}

function HallSettings({ layout, onChange }: { layout: TheaterLayout; onChange: (l: TheaterLayout) => void }) {
  const s = layout.screen;
  const set = (patch: Partial<TheaterLayout>) => onChange({ ...layout, ...patch });
  const setScreen = (patch: Partial<TheaterLayout['screen']>) => onChange({ ...layout, screen: { ...s, ...patch } });
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Num label="Screen to first row (m)" min={1.5} max={15} value={layout.firstRowDistanceM} onChange={(v) => set({ firstRowDistanceM: v ?? 4.5 })} hint="Distance from the screen" />
      <Num label="Floor rise per row (m)" min={0} max={0.7} step={0.02} value={layout.rakeStepM} onChange={(v) => set({ rakeStepM: v ?? 0 })} hint="0 = flat floor" />
      <Num label="Flat rows at front" min={0} max={10} step={1} value={layout.flatRows ?? 0} onChange={(v) => set({ flatRows: v ?? 0 })} />
      <Num label="Row curve radius (m)" min={8} max={80} step={1} optional value={layout.rowCurveRadiusM} onChange={(v) => set({ rowCurveRadiusM: v })} hint="Blank = straight rows" />
      <Num label="Seat width (m)" min={0.45} max={0.8} step={0.01} value={layout.gridUnitM} onChange={(v) => set({ gridUnitM: v ?? 0.56 })} />
      <Num label="Screen width (m)" min={4} max={30} step={0.5} value={s.widthM} onChange={(v) => setScreen({ widthM: v ?? 12 })} />
      <Select label="Screen shape" value={String(s.aspect)} onChange={(e) => setScreen({ aspect: Number(e.target.value) })}>
        <option value="2.39">Scope (2.39:1)</option><option value="1.85">Flat (1.85:1)</option><option value="1.43">IMAX (1.43:1)</option><option value="1.78">Wide (16:9)</option>
      </Select>
      <Num label="Screen height above floor (m)" min={0} max={4} value={s.bottomM} onChange={(v) => setScreen({ bottomM: v ?? 1 })} />
      <Num label="Screen curve radius (m)" min={8} max={80} step={1} optional value={s.curveRadiusM} onChange={(v) => setScreen({ curveRadiusM: v })} hint="Blank = flat screen" />
    </div>
  );
}

// ───────── Template wizard ─────────
function TemplateWizard({ open, onClose, onApply, hasSeats }: { open: boolean; onClose: () => void; onApply: (o: TemplateOptions, sample: boolean) => void; hasSeats: boolean }) {
  const [o, setO] = useState<TemplateOptions>(DEFAULT_TEMPLATE);
  const [aisles, setAisles] = useState('4, 12');
  const apply = () => onApply({ ...o, aisleAfter: aisles.split(',').map((x) => Number(x.trim()) - 1).filter((n) => Number.isInteger(n) && n >= 0) }, false);
  return (
    <Modal open={open} title="Start from a template" onClose={onClose} wide>
      {hasSeats && <div className="mb-4"><Alert kind="warn">This replaces the seats you have drawn (you can undo).</Alert></div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Rows" type="number" min={1} max={40} value={o.rows} onChange={(e) => setO({ ...o, rows: Number(e.target.value) })} />
        <Field label="Seats per row" type="number" min={1} max={40} value={o.seatsPerRow} onChange={(e) => setO({ ...o, seatsPerRow: Number(e.target.value) })} />
        <Field label="Aisles after seat #" hint="Comma separated, e.g. 4, 12" value={aisles} onChange={(e) => setAisles(e.target.value)} />
        <Field label="Premium rows (at the back)" type="number" min={0} max={10} value={o.premiumRows} onChange={(e) => setO({ ...o, premiumRows: Number(e.target.value) })} />
        <Field label="Recliner rows (very back)" type="number" min={0} max={5} value={o.reclinerRows} onChange={(e) => setO({ ...o, reclinerRows: Number(e.target.value) })} />
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-fg/80"><input type="checkbox" checked={o.wheelchairBays} onChange={(e) => setO({ ...o, wheelchairBays: e.target.checked })} />Wheelchair bays in front row</label>
      </div>
      <div className="mt-5 flex flex-wrap justify-between gap-2">
        <Button variant="secondary" onClick={() => onApply(o, true)}>Use the 178-seat multiplex example</Button>
        <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={apply}>Generate</Button></div>
      </div>
    </Modal>
  );
}
