'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Episode, Payment, Profile, Series } from '@/lib/types';

export interface AdminSeriesRow extends Omit<Series, 'profiles'> {
  profiles: Pick<Profile, 'id' | 'name'> | null;
}

export interface AdminEpisodeRow extends Episode {
  series: { id: string; title: string } | null;
}

export interface AdminPaymentRow extends Payment {
  profiles: Pick<Profile, 'id' | 'name'> | null;
  episodes: { id: string; episode_number: number; title: string; series: { title: string } | null } | null;
}

export interface AdminCreatorSummary {
  id: string;
  name: string;
  bkash_number: string | null;
  totalEarned: number;
  totalPaid: number;
  unpaidBalance: number;
}

interface AdminConsoleProps {
  allSeries: AdminSeriesRow[];
  allEpisodes: AdminEpisodeRow[];
  payments: AdminPaymentRow[];
  creators: AdminCreatorSummary[];
  revenueSummary: {
    totalUnlocks: number;
    grossRevenue: number;
    creatorShareTotal: number;
    platformShareTotal: number;
    totalPaidOut: number;
  };
}

type AdminTab = 'pending' | 'catalog' | 'payments' | 'creators' | 'summary';

const BADGE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300',
  verified: 'bg-emerald-500/15 text-emerald-300',
  approved: 'bg-emerald-500/15 text-emerald-300',
  rejected: 'bg-rose-500/15 text-rose-300',
};

export function AdminConsole({
  allSeries,
  allEpisodes,
  payments,
  creators,
  revenueSummary,
}: AdminConsoleProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingSeries = allSeries.filter((s) => s.status === 'pending');
  const pendingEpisodes = allEpisodes.filter((e) => e.status === 'pending');

  const confirmAndRun = (message: string, key: string, payload: Record<string, unknown>) => {
    if (!window.confirm(message)) return;
    void runAction(key, payload);
  };

  const runAction = async (key: string, payload: Record<string, unknown>) => {
    setBusyId(key);
    setError(null);
    try {
      const res = await fetch('/api/admin/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? 'Action failed.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingPaymentsCount = payments.filter((p) => p.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-4">
        {[
          {
            id: 'pending' as const,
            label: `Pending (${pendingSeries.length + pendingEpisodes.length})`,
          },
          {
            id: 'catalog' as const,
            label: `All Content (${allSeries.length} series)`,
          },
          { id: 'payments' as const, label: `Payments (${pendingPaymentsCount} pending)` },
          { id: 'creators' as const, label: `Creators (${creators.length})` },
          { id: 'summary' as const, label: 'Revenue Summary' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === item.id
                ? 'bg-gold text-night'
                : 'border border-white/15 bg-white/5 text-white/75 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-brand/40 bg-brand/10 px-4 py-3 text-sm text-brand">
          {error}
        </div>
      )}

      {/* TAB 1: PENDING CONTENT */}
      {tab === 'pending' && (
        <div className="space-y-8">
          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="font-display text-lg font-bold text-white">
              Pending Series ({pendingSeries.length})
            </h2>
            {pendingSeries.length === 0 ? (
              <p className="mt-3 text-sm text-white/55">No pending series to review.</p>
            ) : (
              <div className="mt-4 space-y-4">
                {pendingSeries.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-4">
                      {s.thumbnail_url && (
                        <img
                          src={s.thumbnail_url}
                          alt={s.title}
                          className="h-16 w-24 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      <div>
                        <h3 className="font-display font-bold text-white">{s.title}</h3>
                        <p className="mt-1 text-xs text-white/65">{s.description}</p>
                        <p className="mt-1 text-[11px] text-white/45">
                          Creator: {s.profiles?.name ?? 'Unknown'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() =>
                          runAction(s.id, {
                            action: 'update_series_status',
                            id: s.id,
                            status: 'approved',
                          })
                        }
                        className="rounded-full bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-night hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() =>
                          runAction(s.id, {
                            action: 'update_series_status',
                            id: s.id,
                            status: 'rejected',
                          })
                        }
                        className="rounded-full border border-rose-500/40 px-4 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="font-display text-lg font-bold text-white">
              Pending Episodes ({pendingEpisodes.length})
            </h2>
            {pendingEpisodes.length === 0 ? (
              <p className="mt-3 text-sm text-white/55">No pending episodes to review.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {pendingEpisodes.map((ep) => (
                  <div
                    key={ep.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-xs text-gold">
                        {ep.series?.title ?? 'Series'} · Episode {ep.episode_number}
                      </p>
                      <h3 className="font-medium text-white">{ep.title}</h3>
                      <p className="mt-1 font-mono text-[11px] text-white/50">
                        Source: {ep.video_source} · {ep.is_free ? 'FREE' : `৳${ep.price_bdt}`} · {ep.video_url}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={busyId === ep.id}
                        onClick={() =>
                          runAction(ep.id, {
                            action: 'update_episode_status',
                            id: ep.id,
                            status: 'approved',
                          })
                        }
                        className="rounded-full bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-night hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === ep.id}
                        onClick={() =>
                          runAction(ep.id, {
                            action: 'update_episode_status',
                            id: ep.id,
                            status: 'rejected',
                          })
                        }
                        className="rounded-full border border-rose-500/40 px-4 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 1B: ALL CONTENT (Approve / Unpublish / Delete anytime) */}
      {tab === 'catalog' && (
        <div className="space-y-8">
          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="font-display text-lg font-bold text-white">
              All Series ({allSeries.length})
            </h2>
            {allSeries.length === 0 ? (
              <p className="mt-3 text-sm text-white/55">No series found.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {allSeries.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-4">
                      {s.thumbnail_url && (
                        <img
                          src={s.thumbnail_url}
                          alt={s.title}
                          className="h-14 w-20 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display font-bold text-white">{s.title}</h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                              BADGE[s.status] ?? ''
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-white/60">
                          Creator: {s.profiles?.name ?? 'Unknown'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap shrink-0 gap-2">
                      {s.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() =>
                            runAction(s.id, {
                              action: 'update_series_status',
                              id: s.id,
                              status: 'approved',
                            })
                          }
                          className="rounded-full bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-night hover:bg-emerald-400 disabled:opacity-50"
                        >
                          Approve
                        </button>
                      )}
                      {s.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() =>
                            runAction(s.id, {
                              action: 'update_series_status',
                              id: s.id,
                              status: 'rejected',
                            })
                          }
                          className="rounded-full border border-amber-400/40 px-3.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/15 disabled:opacity-50"
                        >
                          Hide / Reject
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() =>
                          confirmAndRun(
                            `Delete series "${s.title}" and all its episodes permanently?`,
                            s.id,
                            { action: 'delete_series', id: s.id }
                          )
                        }
                        className="rounded-full border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="font-display text-lg font-bold text-white">
              All Episodes ({allEpisodes.length})
            </h2>
            {allEpisodes.length === 0 ? (
              <p className="mt-3 text-sm text-white/55">No episodes found.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {allEpisodes.map((ep) => (
                  <div
                    key={ep.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-gold">
                          {ep.series?.title ?? 'Series'} · Ep {ep.episode_number}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            BADGE[ep.status] ?? ''
                          }`}
                        >
                          {ep.status}
                        </span>
                      </div>
                      <h3 className="mt-0.5 font-medium text-white">{ep.title}</h3>
                    </div>
                    <div className="flex flex-wrap shrink-0 gap-2">
                      {ep.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={busyId === ep.id}
                          onClick={() =>
                            runAction(ep.id, {
                              action: 'update_episode_status',
                              id: ep.id,
                              status: 'approved',
                            })
                          }
                          className="rounded-full bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-night hover:bg-emerald-400 disabled:opacity-50"
                        >
                          Approve
                        </button>
                      )}
                      {ep.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busyId === ep.id}
                          onClick={() =>
                            runAction(ep.id, {
                              action: 'update_episode_status',
                              id: ep.id,
                              status: 'rejected',
                            })
                          }
                          className="rounded-full border border-amber-400/40 px-3.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/15 disabled:opacity-50"
                        >
                          Hide / Reject
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === ep.id}
                        onClick={() =>
                          confirmAndRun(
                            `Delete Episode ${ep.episode_number} ("${ep.title}") permanently?`,
                            ep.id,
                            { action: 'delete_episode', id: ep.id }
                          )
                        }
                        className="rounded-full border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: PAYMENTS */}
      {tab === 'payments' && (
        <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
          <h2 className="font-display text-lg font-bold text-white">All Payments</h2>
          {payments.length === 0 ? (
            <p className="mt-3 text-sm text-white/55">No payments recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-white/50">
                    <th className="pb-2.5 pr-4">Date</th>
                    <th className="pb-2.5 pr-4">User</th>
                    <th className="pb-2.5 pr-4">Episode</th>
                    <th className="pb-2.5 pr-4">Method / TrxID</th>
                    <th className="pb-2.5 pr-4">Amount</th>
                    <th className="pb-2.5 pr-4">Status</th>
                    <th className="pb-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-mono text-xs text-white/60">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4 text-white">{p.profiles?.name ?? 'User'}</td>
                      <td className="py-3 pr-4 text-xs text-white/80">
                        {p.episodes
                          ? `${p.episodes.series?.title ?? 'Series'} · Ep ${p.episodes.episode_number}`
                          : 'Episode'}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-white/70">
                        {p.method} · {p.trx_id ?? '—'}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-gold">৳{p.amount}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                            BADGE[p.status] ?? ''
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3">
                        {p.status === 'pending' ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() =>
                                runAction(p.id, { action: 'verify_payment', id: p.id })
                              }
                              className="rounded-full bg-emerald-500 px-3 py-1 text-xs font-semibold text-night hover:bg-emerald-400 disabled:opacity-50"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() =>
                                runAction(p.id, { action: 'reject_payment', id: p.id })
                              }
                              className="rounded-full border border-rose-500/40 px-3 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-white/35">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CREATORS & PAYOUTS */}
      {tab === 'creators' && (
        <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
          <h2 className="font-display text-lg font-bold text-white">
            Creators &amp; Monthly Payouts
          </h2>
          {creators.length === 0 ? (
            <p className="mt-3 text-sm text-white/55">No creators registered yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-white/50">
                    <th className="pb-2.5 pr-4">Creator</th>
                    <th className="pb-2.5 pr-4">bKash</th>
                    <th className="pb-2.5 pr-4">Total Earned (20%)</th>
                    <th className="pb-2.5 pr-4">Paid Out</th>
                    <th className="pb-2.5 pr-4">Unpaid Balance</th>
                    <th className="pb-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {creators.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4 font-medium text-white">{c.name}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-white/75">
                        {c.bkash_number || 'Not set'}
                      </td>
                      <td className="py-3 pr-4 text-white/85">৳{c.totalEarned}</td>
                      <td className="py-3 pr-4 text-white/60">৳{c.totalPaid}</td>
                      <td className="py-3 pr-4 font-semibold text-gold">৳{c.unpaidBalance}</td>
                      <td className="py-3">
                        {c.unpaidBalance > 0 ? (
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() =>
                              runAction(c.id, {
                                action: 'mark_payout_paid',
                                creatorId: c.id,
                                amount: c.unpaidBalance,
                                note: 'Manual monthly payout',
                              })
                            }
                            className="rounded-full bg-gold px-3.5 py-1 text-xs font-semibold text-night hover:bg-gold/90 disabled:opacity-50"
                          >
                            Mark ৳{c.unpaidBalance} Paid
                          </button>
                        ) : (
                          <span className="text-xs text-emerald-300">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: REVENUE SUMMARY */}
      {tab === 'summary' && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase text-white/50">Total Unlocks</p>
            <p className="mt-2 font-display text-3xl font-black text-white">
              {revenueSummary.totalUnlocks}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase text-white/50">Gross Revenue</p>
            <p className="mt-2 font-display text-3xl font-black text-white">
              ৳{revenueSummary.grossRevenue}
            </p>
          </div>
          <div className="rounded-2xl border border-gold/30 bg-gold/10 p-5">
            <p className="text-xs uppercase text-gold">Platform Share (80%)</p>
            <p className="mt-2 font-display text-3xl font-black text-gold">
              ৳{revenueSummary.platformShareTotal}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase text-white/50">Creator Share (20%)</p>
            <p className="mt-2 font-display text-3xl font-black text-white">
              ৳{revenueSummary.creatorShareTotal}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-xs uppercase text-white/50">Paid to Creators</p>
            <p className="mt-2 font-display text-3xl font-black text-emerald-300">
              ৳{revenueSummary.totalPaidOut}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
