import { motion } from 'framer-motion';
import { ArrowRight, Play, Sparkles, Trophy } from 'lucide-react';
import { BallBadge, formatBallShort } from './BallBadge.tsx';
import { ScoreboardHero } from './ScoreboardHero.tsx';
import { OverManhattanChart } from './OverManhattanChart.tsx';
import { PredictionsPanel } from './PredictionsPanel.tsx';
import { TeamCrest } from './TeamCrest.tsx';
import type {
  AuthUser,
  BallRecord,
  LeaderboardEntry,
  MatchDetail,
  MatchSummary,
  PredictionRecord,
} from '../shared/types.ts';
import type { NavTab } from './Navbar.tsx';

interface HomeViewProps {
  matches: MatchSummary[];
  featuredMatch: MatchDetail | MatchSummary;
  recentBalls: BallRecord[];
  wsConnected: boolean;
  user: AuthUser | null;
  predictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onSelectMatch: (matchId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onPredictionCreated: (pred: PredictionRecord) => void;
  onRequireAuth: () => void;
}

function isDetail(m: MatchDetail | MatchSummary): m is MatchDetail {
  return 'recentOvers' in m && Array.isArray(m.recentOvers);
}

export function HomeView({
  matches,
  featuredMatch,
  recentBalls,
  wsConnected,
  user,
  predictions,
  leaderboard,
  onSelectMatch,
  onNavigate,
  onPredictionCreated,
  onRequireAuth,
}: HomeViewProps) {
  const detail = isDetail(featuredMatch) ? featuredMatch : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-8"
    >
      {/* Hero Live Match Card */}
      <ScoreboardHero
        match={featuredMatch}
        ballsDesc={recentBalls}
        wsConnected={wsConnected}
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#B7FF3C] px-6 py-3 text-sm font-bold text-[#081204] hover:bg-[#c8ff68] transition-colors glow-lime cursor-pointer whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              WATCH LIVE MATCH
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ask')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-5 py-3 text-sm font-semibold text-[#93DBFD] hover:bg-[#38BDF8]/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Ask KRIK AI
            </button>
          </>
        }
      />

      {/* Live & Upcoming Fixture Cards */}
      <section aria-labelledby="fixtures-title">
        <div className="flex items-end justify-between gap-4 mb-4">
          <h2 id="fixtures-title" className="font-display text-3xl font-bold text-white">
            Live &amp; Upcoming Fixtures
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('live')}
            className="text-xs font-semibold text-[#B7FF3C] hover:text-[#d0ff7a] cursor-pointer whitespace-nowrap"
          >
            All matches →
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {matches.map((m) => {
            const active = m.id === featuredMatch.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onSelectMatch(m.id);
                }}
                className={`glass-card glass-card-hover rounded-xl p-5 text-left cursor-pointer ${
                  active ? 'border-[#B7FF3C]/50 shadow-[0_0_28px_-14px_rgba(183,255,60,0.45)]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-mono-tabular font-bold ${
                      m.status === 'live'
                        ? 'text-[#B7FF3C]'
                        : m.status === 'completed'
                          ? 'text-[#FB923C]'
                          : 'text-[#38BDF8]'
                    }`}
                  >
                    {m.status === 'live'
                      ? m.simulatorActive
                        ? 'LIVE'
                        : 'PAUSED'
                      : m.status === 'upcoming'
                        ? 'UPCOMING'
                        : 'RESULT'}
                  </span>
                  <span className="text-slate-400">
                    {m.format} · {m.venue.split(',')[0]}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamCrest code={m.teamAShort} size="sm" />
                    <span className="font-semibold text-white truncate">{m.teamA}</span>
                  </div>
                  {m.battingTeam === m.teamA ? (
                    <span className="font-mono-tabular text-sm font-bold text-white shrink-0">
                      {m.runs}/{m.wickets}{' '}
                      <span className="text-xs font-normal text-slate-400">({m.overs})</span>
                    </span>
                  ) : m.firstInningsRuns != null ? (
                    <span className="font-mono-tabular text-xs text-slate-400 shrink-0">
                      {m.firstInningsRuns}/{m.firstInningsWickets ?? 0}
                    </span>
                  ) : null}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamCrest code={m.teamBShort} size="sm" />
                    <span className="font-semibold text-slate-200 truncate">{m.teamB}</span>
                  </div>
                  {m.battingTeam === m.teamB ? (
                    <span className="font-mono-tabular text-sm font-bold text-white shrink-0">
                      {m.runs}/{m.wickets}{' '}
                      <span className="text-xs font-normal text-slate-400">({m.overs})</span>
                    </span>
                  ) : (
                    <span className="font-mono-tabular text-xs text-slate-500 shrink-0">
                      {m.status === 'upcoming' ? 'Yet to bat' : 'Bowling'}
                    </span>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
                  <span className="truncate">{m.series.split('·')[0]}</span>
                  <span className="font-mono-tabular text-[#38BDF8] shrink-0">
                    CRR {m.runRate}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split Command Deck */}
      <section className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="glass-card rounded-2xl p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-2xl font-bold text-white">Live Commentary Feed</h2>
              <button
                type="button"
                onClick={() => onNavigate('live')}
                className="text-xs font-semibold text-[#B7FF3C] hover:text-[#d0ff7a] cursor-pointer"
              >
                Full timeline →
              </button>
            </div>
            {recentBalls.length === 0 ? (
              <p className="py-10 text-sm text-slate-400 text-center">
                No deliveries bowled yet in {featuredMatch.title}.
              </p>
            ) : (
              <div className="space-y-3">
                {recentBalls.slice(0, 5).map((ball) => (
                  <motion.div
                    key={ball.seq}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="flex items-start gap-3.5 rounded-xl border border-white/[0.06] bg-[#0B121C]/75 p-3.5"
                  >
                    <div className="w-10 pt-1.5 font-mono-tabular text-xs text-slate-400 shrink-0">
                      {ball.overNumber}.{ball.ballInOver}
                    </div>
                    <BallBadge label={formatBallShort(ball)} size="circle" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-100 leading-snug">{ball.commentary}</p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span>
                          {ball.bowler} to {ball.batter}
                        </span>
                        {ball.aiCommentary && (
                          <span className="text-[#38BDF8] font-medium">· AI Commentary</span>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {detail && <OverManhattanChart overs={detail.recentOvers} compact />}
        </div>

        <div className="lg:col-span-4 space-y-6">
          <PredictionsPanel
            match={featuredMatch}
            user={user}
            predictions={predictions}
            onPredictionCreated={onPredictionCreated}
            onRequireAuth={onRequireAuth}
            compact
          />

          {/* Compact Leaderboard Preview */}
          <div className="glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <Trophy className="h-5 w-5 text-[#FACC15]" aria-hidden="true" />
                Top Predictors
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="text-xs font-semibold text-[#B7FF3C] hover:text-[#d0ff7a] cursor-pointer"
              >
                Podium →
              </button>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                Lock a prediction in the Arena to take the #1 spot on the global podium.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-sm">
                {leaderboard.slice(0, 3).map((entry) => (
                  <div key={entry.userId} className="flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono-tabular text-xs font-bold w-6 ${
                          entry.rank === 1
                            ? 'text-[#FACC15]'
                            : entry.rank === 2
                              ? 'text-slate-200'
                              : 'text-[#FB923C]'
                        }`}
                      >
                        #{entry.rank}
                      </span>
                      <span className="text-slate-100 truncate font-medium">
                        {entry.displayName}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-xs font-bold text-[#B7FF3C] shrink-0">
                      {entry.totalPoints} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* KRIK AI Teaser Card */}
          <button
            type="button"
            onClick={() => onNavigate('ask')}
            className="w-full glass-card glass-card-hover rounded-2xl p-5 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] glow-blue">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <div className="font-display text-2xl font-bold text-white leading-none">
                  KRIK AI
                </div>
                <div className="text-xs text-[#38BDF8]">Your Cricket Brain</div>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400 leading-relaxed">
              Ask about top scorers, run rate, required runs, or live insights backed by stored
              match data.
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#B7FF3C]">
              Launch KRIK AI <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>
    </motion.div>
  );
}
