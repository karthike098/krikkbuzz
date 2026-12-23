import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Target, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  AuthUser,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
} from '../shared/types.ts';

interface PredictionsPanelProps {
  match: MatchSummary;
  user: AuthUser | null;
  predictions: PredictionRecord[];
  onPredictionCreated: (pred: PredictionRecord) => void;
  onRequireAuth: () => void;
  compact?: boolean;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight / wicket' },
  { value: '6-10', label: '6–10', hint: 'Steady scoring' },
  { value: '11+', label: '11+', hint: 'Power hitting' },
];

export function PredictionsPanel({
  match,
  user,
  predictions,
  onPredictionCreated,
  onRequireAuth,
  compact = false,
}: PredictionsPanelProps) {
  const [submitting, setSubmitting] = useState<PredictionBucket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const nextOverIndex = match.nextPredictableOver;
  const nextOverDisplay = nextOverIndex + 1;
  const noOversLeft = nextOverIndex >= match.totalOvers || match.status === 'completed';

  const existingForNext = predictions.find(
    (p) =>
      p.cycle === match.cycle &&
      p.innings === match.currentInnings &&
      p.overNumber === nextOverIndex,
  );

  const legalInCurrentOver = match.legalBalls % 6;
  const ballsLeftUntilLock = 6 - legalInCurrentOver;
  const approxSecondsLeft = match.simulatorActive ? ballsLeftUntilLock * 3 : null;

  const settled = predictions.filter((p) => p.status === 'scored');
  const exactHits = settled.filter((p) => p.pointsAwarded === 10).length;
  const matchPoints = settled.reduce((sum, p) => sum + (p.pointsAwarded ?? 0), 0);
  const accuracyPct =
    settled.length > 0 ? Math.round((exactHits / settled.length) * 100) : null;

  async function submitPick(bucket: PredictionBucket) {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError(null);
    setFeedback(null);
    setSubmitting(bucket);
    try {
      const res = await apiFetch<{ prediction: PredictionRecord }>(
        `/api/matches/${match.id}/predictions`,
        {
          method: 'POST',
          body: JSON.stringify({
            bucket,
            innings: match.currentInnings,
            over: nextOverIndex,
          }),
        },
        { requireToken: true },
      );
      onPredictionCreated(res.prediction);
      setFeedback(`Locked in for Over ${nextOverDisplay}: ${bucket} runs.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save prediction.');
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="glass-card rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2 leading-none">
            <Target className="h-5 w-5 text-[#B7FF3C]" aria-hidden="true" />
            Prediction Arena
          </h2>
          <p className="mt-1.5 text-xs text-slate-400">
            Predict <strong className="text-white">Over {nextOverDisplay}</strong> runs · 10 pts
            exact · 3 pts adjacent
          </p>
        </div>

        {!noOversLeft && (
          <div className="text-right">
            <div className="font-mono-tabular text-xs font-bold text-[#B7FF3C]">
              {approxSecondsLeft != null
                ? `~${approxSecondsLeft}s to lock`
                : `${ballsLeftUntilLock} ball${ballsLeftUntilLock === 1 ? '' : 's'} left`}
            </div>
            <div className="mt-1.5 flex items-center justify-end gap-1" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <span
                  key={i}
                  className={`h-1.5 w-4 rounded-full transition-colors ${
                    i < legalInCurrentOver
                      ? 'bg-[#B7FF3C] shadow-[0_0_8px_rgba(183,255,60,0.8)]'
                      : 'bg-white/12'
                  }`}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Points & Accuracy Bar (shown on full Arena view) */}
      {!compact && user && (
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#0B121C]/80 p-3.5">
            <div className="text-[11px] text-slate-400">Match Points</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[#B7FF3C]">
              {matchPoints}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B121C]/80 p-3.5">
            <div className="text-[11px] text-slate-400">Total Points</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-white">
              {user.points}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B121C]/80 p-3.5">
            <div className="text-[11px] text-slate-400">Exact Accuracy</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[#38BDF8]">
              {accuracyPct != null ? `${accuracyPct}%` : '—'}
            </div>
          </div>
        </div>
      )}

      {noOversLeft ? (
        <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#0B121C] p-4 text-sm text-slate-400">
          Predictions are closed for this innings. The arena reopens on the next innings.
        </div>
      ) : (
        <div className="mt-5">
          {existingForNext ? (
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#B7FF3C]/45 bg-[#B7FF3C]/12 px-4 py-4 shadow-[0_0_24px_-12px_rgba(183,255,60,0.6)]"
            >
              <div>
                <div className="text-xs font-semibold text-[#B7FF3C] flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Prediction Locked · Over {nextOverDisplay}
                </div>
                <div className="mt-1 font-display text-2xl font-bold text-white leading-none">
                  {existingForNext.bucket} Runs
                </div>
              </div>
              <Zap className="h-6 w-6 text-[#B7FF3C]" aria-hidden="true" />
            </motion.div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              {BUCKETS.map((b) => (
                <motion.button
                  key={b.value}
                  type="button"
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={submitting !== null}
                  onClick={() => submitPick(b.value)}
                  className="group min-h-[82px] rounded-xl border border-white/12 bg-[#0B121C]/85 px-3 py-4 text-center hover:border-[#B7FF3C]/70 hover:bg-[#B7FF3C]/[0.1] hover:shadow-[0_0_24px_-10px_rgba(183,255,60,0.55)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <div className="font-display text-3xl font-bold text-white group-hover:text-[#B7FF3C] tabular-nums leading-none">
                    {submitting === b.value ? '...' : b.label}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-400 group-hover:text-slate-200 truncate">
                    {compact ? 'runs' : b.hint}
                  </div>
                </motion.button>
              ))}
            </div>
          )}

          {!user && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="mt-3 text-xs font-semibold text-[#B7FF3C] hover:text-[#d0ff7a] transition-colors cursor-pointer"
            >
              Sign in to enter the Arena and earn points →
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FDA4AF]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="mt-3 rounded-lg border border-[#B7FF3C]/40 bg-[#B7FF3C]/10 px-3 py-2 text-xs text-[#D9FF8F]">
          {feedback}
        </div>
      )}

      {!compact && (
        <div className="mt-6 border-t border-white/[0.08] pt-5">
          <h3 className="text-sm font-bold text-white">Your Arena History</h3>
          {!user ? (
            <p className="mt-2 text-sm text-slate-400">
              Sign in to track your predictions, accuracy, and points.
            </p>
          ) : predictions.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400">
              No predictions placed for {match.title} yet. Pick a range for Over {nextOverDisplay}{' '}
              above.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2 pr-3 font-medium">Over</th>
                    <th className="py-2 pr-3 font-medium">Pick</th>
                    <th className="py-2 pr-3 font-medium text-right">Actual</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {predictions.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-mono-tabular text-slate-200">
                        Inn {p.innings} · Ov {p.overNumber + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular font-bold text-white">
                        {p.bucket}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-300">
                        {p.actualRuns ?? '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-400">
                        {p.status === 'scored' ? 'Settled' : 'Live'}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono-tabular font-bold ${
                          (p.pointsAwarded ?? 0) === 10
                            ? 'text-[#B7FF3C]'
                            : (p.pointsAwarded ?? 0) === 3
                              ? 'text-[#FB923C]'
                              : 'text-slate-400'
                        }`}
                      >
                        {p.status === 'scored' ? `+${p.pointsAwarded ?? 0}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
