import { motion } from 'framer-motion';
import { Award, Crown, Trophy } from 'lucide-react';
import type { AuthUser, LeaderboardEntry } from '../shared/types.ts';

interface LeaderboardPanelProps {
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  matchTitle: string;
  currentUser: AuthUser | null;
  onRetry: () => void;
}

const PODIUM_STYLES = {
  1: {
    ring: 'border-[#FACC15]/70 shadow-[0_0_28px_-10px_rgba(250,204,21,0.6)]',
    avatar: 'bg-[#FACC15]/20 text-[#FDE047] border-[#FACC15]/50',
    pedestal: 'bg-gradient-to-b from-[#FACC15]/18 to-[#FACC15]/[0.03] border-[#FACC15]/30 h-28',
    label: 'text-[#FACC15]',
  },
  2: {
    ring: 'border-slate-300/60 shadow-[0_0_22px_-12px_rgba(226,232,240,0.45)]',
    avatar: 'bg-slate-300/18 text-slate-100 border-slate-300/45',
    pedestal: 'bg-gradient-to-b from-slate-300/14 to-slate-300/[0.02] border-slate-300/25 h-20',
    label: 'text-slate-200',
  },
  3: {
    ring: 'border-[#FB923C]/65 shadow-[0_0_22px_-12px_rgba(251,146,60,0.5)]',
    avatar: 'bg-[#FB923C]/18 text-[#FDBA74] border-[#FB923C]/45',
    pedestal: 'bg-gradient-to-b from-[#FB923C]/16 to-[#FB923C]/[0.02] border-[#FB923C]/25 h-16',
    label: 'text-[#FB923C]',
  },
} as const;

export function LeaderboardPanel({
  entries,
  loading,
  error,
  matchTitle,
  currentUser,
  onRetry,
}: LeaderboardPanelProps) {
  const topThree = entries.slice(0, 3);
  const podiumOrder = [topThree[1], topThree[0], topThree[2]].filter(Boolean) as LeaderboardEntry[];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="glass-card rounded-2xl p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white flex items-center gap-2.5 leading-none">
            <Trophy className="h-6 w-6 text-[#FACC15]" aria-hidden="true" />
            Global Leaderboard
          </h2>
          <p className="mt-1.5 text-xs text-slate-400">
            Live standings updated after every over · {matchTitle}
          </p>
        </div>
        <span className="font-mono-tabular text-xs text-[#B7FF3C]">
          10 pts exact · 3 pts adjacent
        </span>
      </div>

      {loading ? (
        <div className="mt-6 space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 p-4 text-sm text-[#FDA4AF] flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-[#F43F5E]/40 px-3 py-1.5 text-xs font-semibold hover:bg-[#F43F5E]/20 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#0B121C] p-10 text-center">
          <Trophy className="h-8 w-8 text-slate-600 mx-auto" aria-hidden="true" />
          <p className="mt-3 text-base font-semibold text-white">The podium is open</p>
          <p className="mt-1 text-xs text-slate-400">
            Sign in and submit your first over prediction in the Arena to appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Gold / Silver / Bronze Podium */}
          {podiumOrder.length > 0 && (
            <div className="mt-8 grid grid-cols-3 gap-3 sm:gap-5 items-end max-w-2xl mx-auto">
              {podiumOrder.map((player) => {
                const rankKey = (player.rank === 1 || player.rank === 2 || player.rank === 3
                  ? player.rank
                  : 3) as 1 | 2 | 3;
                const style = PODIUM_STYLES[rankKey];
                const isMe = currentUser?.id === player.userId;
                return (
                  <motion.div
                    key={player.userId}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: rankKey === 1 ? 0 : 0.08 }}
                    className="flex flex-col items-center text-center"
                  >
                    <div className="mb-2">
                      {rankKey === 1 ? (
                        <Crown className="h-5 w-5 text-[#FACC15] mx-auto mb-1" aria-hidden="true" />
                      ) : (
                        <Award
                          className={`h-4 w-4 mx-auto mb-1 ${style.label}`}
                          aria-hidden="true"
                        />
                      )}
                      <div
                        className={`mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 font-display text-xl font-bold ${style.avatar} ${style.ring}`}
                      >
                        {player.displayName.charAt(0).toUpperCase()}
                      </div>
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-white truncate max-w-full px-1">
                      {player.displayName}
                      {isMe && <span className="text-[#B7FF3C] ml-1">(You)</span>}
                    </div>
                    <div className={`mt-0.5 font-mono-tabular text-xs font-bold ${style.label}`}>
                      {player.totalPoints} pts
                    </div>
                    <div
                      className={`mt-3 w-full rounded-t-xl border border-b-0 flex items-center justify-center font-display text-3xl font-bold ${style.pedestal} ${style.label}`}
                    >
                      #{player.rank}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Full Standings Table */}
          <div className="mt-8 overflow-x-auto border-t border-white/[0.08] pt-5">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-medium w-16">Rank</th>
                  <th className="py-2.5 pr-4 font-medium">Player</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Picks</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Exact / Adj</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Match Pts</th>
                  <th className="py-2.5 font-medium text-right">Total Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {entries.map((entry) => {
                  const isMe = currentUser?.id === entry.userId;
                  return (
                    <tr
                      key={entry.userId}
                      className={`transition-colors ${
                        isMe ? 'bg-[#B7FF3C]/[0.09]' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <td className="py-3 pr-4 font-mono-tabular font-bold">
                        <span
                          className={
                            entry.rank === 1
                              ? 'text-[#FACC15]'
                              : entry.rank === 2
                                ? 'text-slate-100'
                                : entry.rank === 3
                                  ? 'text-[#FB923C]'
                                  : 'text-slate-400'
                          }
                        >
                          #{entry.rank}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.07] border border-white/10 text-xs font-bold text-slate-100 shrink-0">
                            {entry.displayName.charAt(0).toUpperCase()}
                          </span>
                          <span className="font-semibold text-white truncate">
                            {entry.displayName}
                          </span>
                          {isMe && (
                            <span className="text-[11px] font-semibold text-[#B7FF3C]">(You)</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-slate-300">
                        {entry.predictionsCount}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-slate-400">
                        {entry.exactHits} / {entry.adjacentHits}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-slate-200">
                        {entry.matchPoints}
                      </td>
                      <td className="py-3 text-right font-mono-tabular font-bold text-[#B7FF3C]">
                        {entry.totalPoints}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </motion.div>
  );
}
