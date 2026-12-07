'use client';

import { X } from 'lucide-react';

import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Button, TextArea } from './primitives';

// ───────── Modal ─────────
export function Modal({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Escape that closes an open dropdown must not also throw away the whole form.
        let pickerOpen = false;
        try { pickerOpen = !!(e.target as Element | null)?.matches?.('select:open'); } catch { /* :open unsupported */ }
        if (!pickerOpen && !e.defaultPrevented) closeRef.current();
      }
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea')];
        if (!f.length) return;
        const first = f[0]!, last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = '';
      prev?.focus();
    };
  }, [open]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`my-8 w-full ${wide ? 'max-w-3xl' : 'max-w-md'} rounded-2xl border border-line bg-panel p-6 shadow-2xl`}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-fg/50 hover:bg-fg/10 hover:text-fg"><X size={16} aria-hidden /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Confirm an action; optionally collect a reason (rejections, suspensions, blocks). */
export function ConfirmDialog({ open, title, body, confirmLabel = 'Confirm', danger, askReason, onConfirm, onClose }: {
  open: boolean; title: string; body?: ReactNode; confirmLabel?: string; danger?: boolean; askReason?: boolean;
  onConfirm: (reason: string) => Promise<void>; onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setReason(''); setErr(null); } }, [open]);
  const submit = async () => {
    if (askReason && reason.trim().length < 3) return setErr('Give a short reason (at least 3 characters).');
    setBusy(true); setErr(null);
    try { await onConfirm(reason.trim()); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong'); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div className="space-y-4">
        {body && <div className="text-sm text-fg/70">{body}</div>}
        {askReason && <TextArea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} hint="Shown to the other party and saved in the audit log." />}
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={submit}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}

// ───────── Toasts ─────────
interface Toast { id: number; kind: 'ok' | 'error'; text: string }
const ToastCtx = createContext<{ ok: (t: string) => void; error: (t: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  const api = useRef({ ok: (t: string) => push('ok', t), error: (t: string) => push('error', t) }).current;
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto rounded-lg border px-4 py-3 text-sm shadow-lg ${t.kind === 'ok' ? 'border-emerald-300 bg-emerald-100 text-emerald-800' : 'border-red-300 bg-red-100 text-red-800'}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
