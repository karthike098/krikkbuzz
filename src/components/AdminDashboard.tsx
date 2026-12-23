import { useCallback, useEffect, useState } from 'react';
import { Pause, Play, RefreshCw, ShieldCheck, Trash2, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AdminOverview, AuthUser } from '../shared/types.ts';

interface AdminDashboardProps {
  user: AuthUser | null;
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
  onRequireAuth: () => void;
}

export function AdminDashboard({
  user,
  selectedMatchId,
  onSelectMatch,
  onRequireAuth,
}: AdminDashboardProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (user?.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<AdminOverview>('/api/admin/overview', {}, { requireToken: true });
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#11171F] p-10 text-center max-w-lg mx-auto">
        <ShieldCheck className="h-8 w-8 text-emerald-400 mx-auto" aria-hidden="true" />
        <h2 className="mt-3 font-display text-3xl font-bold text-white">Admin Access Required</h2>
        <p className="mt-2 text-sm text-slate-400">
          Match simulation controls and moderation tools are restricted to administrators.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#04120b] hover:bg-emerald-400 transition-colors cursor-pointer"
        >
          Sign In as Admin
        </button>
      </div>
    );
  }

  async function runSimulate(
    matchId: string,
    payload: {
      action: 'start' | 'stop' | 'ball' | 'reset';
      event?: {
        runsOffBat?: number;
        extraType?: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
        isWicket?: boolean;
        wicketType?: 'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped';
      };
    },
    label: string,
  ) {
    setBusyAction(label);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(
        `/api/matches/${matchId}/simulate`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        { requireToken: true },
      );
      setNotice(`${label} applied to ${matchId}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function deleteMessage(matchId: string, msgId: number) {
    try {
      await apiFetch(
        `/api/matches/${matchId}/chat/${msgId}`,
        { method: 'DELETE' },
        { requireToken: true },
      );
      setNotice('Chat message removed.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete message.');
    }
  }

  const targetMatch = overview?.matches.find((m) => m.id === selectedMatchId) || overview?.matches[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Admin Match Console</h1>
          <p className="mt-1 text-sm text-slate-400">
            Start or pause the live simulator, inject match events, and oversee users and chat.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Key Counters */}
      {overview && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Registered Users', value: overview.stats.totalUsers },
            { label: 'Stored Balls', value: overview.stats.totalBalls },
            { label: 'Predictions Placed', value: overview.stats.totalPredictions },
            { label: 'Chat Messages', value: overview.stats.totalMessages },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl border border-white/[0.08] bg-[#11171F] p-5">
              <div className="text-xs text-slate-400">{stat.label}</div>
              <div className="mt-1 font-display text-4xl font-bold text-white tabular-nums">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Match Simulator Controls */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#11171F] p-6">
          <h2 className="font-display text-2xl font-bold text-white">Matches &amp; Auto-Simulator</h2>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {overview?.matches.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => onSelectMatch(m.id)}
                  className="text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        m.id === selectedMatchId ? 'text-emerald-400' : 'text-white'
                      }`}
                    >
                      {m.title}
                    </span>
                    <span className="font-mono-tabular text-xs text-slate-500">({m.id})</span>
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-xs text-slate-400">
                    {m.runs}/{m.wickets} ({m.overs} ov) · Seq #{m.lastSeq} · {m.activeViewers} live
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {m.simulatorActive ? (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => runSimulate(m.id, { action: 'stop' }, 'Pause simulator')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                    >
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => runSimulate(m.id, { action: 'start' }, 'Start simulator')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#04120b] hover:bg-emerald-400 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Start
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => runSimulate(m.id, { action: 'reset' }, 'Reset match')}
                    className="rounded-lg border border-white/12 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Manual Event Injector */}
        <div className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#11171F] p-6">
          <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Zap className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            Simulate Event
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Target match:{' '}
            <span className="text-slate-100 font-medium">{targetMatch?.title || selectedMatchId}</span>
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              { label: 'Dot Ball (0)', event: { runsOffBat: 0, extraType: 'none' as const } },
              { label: 'Single (1)', event: { runsOffBat: 1, extraType: 'none' as const } },
              { label: 'Double (2)', event: { runsOffBat: 2, extraType: 'none' as const } },
              { label: 'Four (4)', event: { runsOffBat: 4, extraType: 'none' as const } },
              { label: 'Six (6)', event: { runsOffBat: 6, extraType: 'none' as const } },
              { label: 'Wide', event: { extraType: 'wide' as const } },
              { label: 'No Ball', event: { extraType: 'noball' as const, runsOffBat: 1 } },
              {
                label: 'Wicket (Caught)',
                event: { isWicket: true, wicketType: 'caught' as const },
              },
              { label: 'Random Ball', event: undefined },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                disabled={busyAction !== null || !targetMatch}
                onClick={() =>
                  runSimulate(targetMatch!.id, { action: 'ball', event: btn.event }, btn.label)
                }
                className={`rounded-lg border px-2.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  btn.label.startsWith('Wicket')
                    ? 'border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                    : btn.label === 'Six (6)'
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      : btn.label === 'Four (4)'
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                        : 'border-white/12 bg-[#0B1016] text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Users & Chat Moderation */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#11171F] p-6">
          <h2 className="font-display text-2xl font-bold text-white">Users</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 font-medium text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {overview?.users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 text-slate-100 font-medium">{u.displayName}</td>
                    <td className="py-2.5 pr-3 text-slate-400 truncate max-w-[180px]">{u.email}</td>
                    <td className="py-2.5 pr-3 text-emerald-400 capitalize">{u.role}</td>
                    <td className="py-2.5 text-right font-mono-tabular text-slate-200">{u.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#11171F] p-6">
          <h2 className="font-display text-2xl font-bold text-white">Recent Chat Moderation</h2>
          <div className="mt-4 max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
            {overview?.recentChat.length === 0 ? (
              <p className="text-sm text-slate-500">No chat messages posted yet.</p>
            ) : (
              overview?.recentChat.map((msg) => (
                <div key={msg.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-400">
                      <span className="font-semibold text-slate-200">{msg.userName}</span> ·{' '}
                      <span className="font-mono-tabular">{msg.matchId}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-300 break-words">{msg.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteMessage(msg.matchId, msg.id)}
                    aria-label="Delete chat message"
                    className="rounded p-1.5 text-slate-500 hover:bg-red-500/15 hover:text-red-300 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
