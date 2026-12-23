import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BallBadge, formatBallShort } from './BallBadge.tsx';
import { ScoreboardHero } from './ScoreboardHero.tsx';
import { OverManhattanChart } from './OverManhattanChart.tsx';
import { PredictionsPanel } from './PredictionsPanel.tsx';
import { ChatPanel } from './ChatPanel.tsx';
import { TeamCrest } from './TeamCrest.tsx';
import type {
  AuthUser,
  BallRecord,
  ChatMessageRecord,
  MatchDetail,
  MatchSummary,
  PredictionRecord,
} from '../shared/types.ts';

interface LiveMatchViewProps {
  matches: MatchSummary[];
  selectedMatch: MatchDetail | MatchSummary;
  ballsDesc: BallRecord[];
  wsConnected: boolean;
  user: AuthUser | null;
  predictions: PredictionRecord[];
  chatMessages: ChatMessageRecord[];
  onSelectMatch: (id: string) => void;
  onPredictionCreated: (pred: PredictionRecord) => void;
  onMessageSent: (msg: ChatMessageRecord) => void;
  onMessageDeleted: (id: number) => void;
  onRequireAuth: () => void;
  onOpenAskAi: () => void;
}

type DetailTab = 'commentary' | 'scorecard' | 'overs';
type CommentaryFilter = 'all' | 'boundaries' | 'wickets' | 'extras';

function isMatchDetail(m: MatchDetail | MatchSummary): m is MatchDetail {
  return 'battingCard' in m && Array.isArray(m.battingCard);
}

function getOutcomeAccentBorder(ball: BallRecord): string {
  if (ball.isWicket) return 'border-[#F43F5E]/40 bg-[#F43F5E]/[0.06]';
  if (ball.runsOffBat === 6) return 'border-[#B7FF3C]/40 bg-[#B7FF3C]/[0.05]';
  if (ball.runsOffBat === 4) return 'border-[#38BDF8]/40 bg-[#38BDF8]/[0.05]';
  if (ball.extraType !== 'none') return 'border-[#FB923C]/35 bg-[#FB923C]/[0.04]';
  return 'border-white/[0.06] bg-[#0B121C]/70';
}

export function LiveMatchView({
  matches,
  selectedMatch,
  ballsDesc,
  wsConnected,
  user,
  predictions,
  chatMessages,
  onSelectMatch,
  onPredictionCreated,
  onMessageSent,
  onMessageDeleted,
  onRequireAuth,
  onOpenAskAi,
}: LiveMatchViewProps) {
  const [tab, setTab] = useState<DetailTab>('commentary');
  const [filter, setFilter] = useState<CommentaryFilter>('all');
  const detail = isMatchDetail(selectedMatch) ? selectedMatch : null;

  const filteredBalls = useMemo(() => {
    if (filter === 'boundaries') {
      return ballsDesc.filter((b) => b.runsOffBat === 4 || b.runsOffBat === 6);
    }
    if (filter === 'wickets') {
      return ballsDesc.filter((b) => b.isWicket);
    }
    if (filter === 'extras') {
      return ballsDesc.filter((b) => b.extraType !== 'none');
    }
    return ballsDesc;
  }, [ballsDesc, filter]);

  const overTotals = useMemo(() => {
    const map = new Map<string, { runs: number; wickets: number }>();
    for (const b of ballsDesc) {
      const key = `${b.innings}-${b.overNumber}`;
      const curr = map.get(key) || { runs: 0, wickets: 0 };
      curr.runs += b.totalRuns;
      if (b.isWicket) curr.wickets += 1;
      map.set(key, curr);
    }
    return map;
  }, [ballsDesc]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Match Selector Bar */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {matches.map((m) => {
          const active = m.id === selectedMatch.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMatch(m.id)}
              className={`inline-flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#B7FF3C]/15 text-white border border-[#B7FF3C]/60 shadow-[0_0_20px_-10px_rgba(183,255,60,0.65)]'
                  : 'glass-card text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <TeamCrest code={m.teamAShort} size="sm" />
              <span>
                {m.teamAShort} v {m.teamBShort}
              </span>
              <span
                className={`font-mono-tabular ${active ? 'text-[#B7FF3C]' : 'text-slate-400'}`}
              >
                {m.runs}/{m.wickets}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Scoreboard */}
      <ScoreboardHero
        match={selectedMatch}
        ballsDesc={ballsDesc}
        wsConnected={wsConnected}
        compact
        actions={
          <button
            type="button"
            onClick={onOpenAskAi}
            className="rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-4 py-2 text-xs font-semibold text-[#93DBFD] hover:bg-[#38BDF8]/22 transition-colors whitespace-nowrap cursor-pointer"
          >
            Ask KRIK AI
          </button>
        }
      />

      {/* Quick KPI Row */}
      {detail && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-4">
          <div className="glass-card rounded-xl px-4 py-3.5">
            <div className="text-xs text-slate-400">Run Rate</div>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#B7FF3C]">
              {detail.runRate}
            </div>
          </div>
          <div className="glass-card rounded-xl px-4 py-3.5">
            <div className="text-xs text-slate-400">Extras</div>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#FB923C]">
              {detail.extrasTotal}
            </div>
          </div>
          <div className="glass-card rounded-xl px-4 py-3.5">
            <div className="text-xs text-slate-400">Top Scorer</div>
            <div className="mt-1 text-sm font-semibold text-white truncate">
              {detail.topScorer
                ? `${detail.topScorer.name} · ${detail.topScorer.runs} (${detail.topScorer.balls})`
                : '—'}
            </div>
          </div>
          <div className="glass-card rounded-xl px-4 py-3.5">
            <div className="text-xs text-slate-400">Top Bowler</div>
            <div className="mt-1 text-sm font-semibold text-[#38BDF8] truncate">
              {detail.leadingWicketTaker
                ? `${detail.leadingWicketTaker.name} · ${detail.leadingWicketTaker.wickets}-${detail.leadingWicketTaker.runsConceded}`
                : '—'}
            </div>
          </div>
        </div>
      )}

      {/* Split Broadcast Layout */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 glass-card rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 bg-[#090F18]/80">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'commentary', label: 'Ball-by-Ball Timeline' },
                  { id: 'scorecard', label: 'Scorecard' },
                  { id: 'overs', label: 'Overs & Chart' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tab === t.id
                      ? 'bg-[#B7FF3C]/18 text-[#B7FF3C]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'commentary' && (
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'boundaries', label: '4s & 6s' },
                    { id: 'wickets', label: 'Wickets' },
                    { id: 'extras', label: 'Extras' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      filter === f.id
                        ? 'bg-white/14 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 sm:p-6">
            {tab === 'commentary' && (
              <div className="max-h-[680px] overflow-y-auto pr-1 space-y-2.5">
                {filteredBalls.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-sm font-medium text-slate-200">
                      {filter === 'all'
                        ? 'Match has not started yet'
                        : `No ${filter} recorded yet`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Deliveries slide in here automatically as each ball is bowled.
                    </p>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {filteredBalls.map((ball) => {
                      const showOverBanner =
                        filter === 'all' && ball.isLegal && ball.ballInOver === 6;
                      const ovStats = overTotals.get(`${ball.innings}-${ball.overNumber}`);
                      return (
                        <motion.div
                          key={`${ball.matchId}-${ball.seq}`}
                          initial={{ opacity: 0, y: -12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                          className="space-y-2.5"
                        >
                          {showOverBanner && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#38BDF8]/30 bg-[#38BDF8]/[0.08] px-4 py-2.5 text-xs">
                              <span className="font-bold text-white">
                                End of Over {ball.overNumber + 1}
                                <span className="ml-2 font-mono-tabular font-normal text-slate-300">
                                  Innings {ball.innings}
                                </span>
                              </span>
                              <span className="font-mono-tabular font-bold text-[#B7FF3C]">
                                {ovStats?.runs ?? 0} runs
                                {(ovStats?.wickets ?? 0) > 0
                                  ? ` · ${ovStats?.wickets} wicket${
                                      ovStats?.wickets === 1 ? '' : 's'
                                    }`
                                  : ''}
                              </span>
                            </div>
                          )}

                          {/* Vertical Timeline Card */}
                          <div
                            className={`flex items-start gap-3.5 rounded-xl border p-4 transition-colors ${getOutcomeAccentBorder(ball)}`}
                          >
                            <div className="flex flex-col items-center gap-1.5 shrink-0">
                              <BallBadge label={formatBallShort(ball)} size="circle" />
                              <span className="font-mono-tabular text-[11px] font-medium text-slate-400">
                                {ball.overNumber}.{ball.ballInOver}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-white">
                                  {ball.bowler} to {ball.batter}
                                </span>
                                {ball.aiCommentary && (
                                  <span className="text-[11px] font-medium text-[#38BDF8]">
                                    AI Commentary
                                  </span>
                                )}
                              </div>
                              <p className="mt-1.5 text-sm text-slate-100 leading-relaxed">
                                {ball.commentary}
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                )}
              </div>
            )}

            {tab === 'scorecard' && (
              <div className="space-y-8">
                {!detail || detail.battingCard.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No scorecard data recorded yet.
                  </p>
                ) : (
                  <>
                    <div>
                      <h3 className="text-sm font-bold text-white mb-3">
                        {detail.battingTeam} Batting (Innings {detail.currentInnings})
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-slate-400">
                              <th className="py-2 pr-3 font-medium">Batter</th>
                              <th className="py-2 pr-3 font-medium text-right">R</th>
                              <th className="py-2 pr-3 font-medium text-right">B</th>
                              <th className="py-2 pr-3 font-medium text-right">4s</th>
                              <th className="py-2 pr-3 font-medium text-right">6s</th>
                              <th className="py-2 font-medium text-right">SR</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {detail.battingCard.map((b) => (
                              <tr
                                key={b.name}
                                className={
                                  b.isAtCrease ? 'bg-[#B7FF3C]/[0.07]' : 'hover:bg-white/[0.02]'
                                }
                              >
                                <td className="py-2.5 pr-3">
                                  <div className="font-semibold text-white">
                                    {b.name}
                                    {b.isOnStrike && (
                                      <span className="text-[#B7FF3C] ml-0.5">*</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {b.isOut ? b.dismissal : 'not out'}
                                  </div>
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular font-bold text-white">
                                  {b.runs}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-400">
                                  {b.balls}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular text-[#38BDF8]">
                                  {b.fours}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular text-[#B7FF3C]">
                                  {b.sixes}
                                </td>
                                <td className="py-2.5 text-right font-mono-tabular text-slate-300">
                                  {b.strikeRate.toFixed(1)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-white mb-3">
                        {detail.bowlingTeam} Bowling
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-slate-400">
                              <th className="py-2 pr-3 font-medium">Bowler</th>
                              <th className="py-2 pr-3 font-medium text-right">O</th>
                              <th className="py-2 pr-3 font-medium text-right">R</th>
                              <th className="py-2 pr-3 font-medium text-right">W</th>
                              <th className="py-2 font-medium text-right">Econ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {detail.bowlingCard.map((bw) => (
                              <tr
                                key={bw.name}
                                className={
                                  bw.isCurrent ? 'bg-[#38BDF8]/[0.07]' : 'hover:bg-white/[0.02]'
                                }
                              >
                                <td className="py-2.5 pr-3 font-semibold text-white">
                                  {bw.name}
                                  {bw.isCurrent && (
                                    <span className="text-[#38BDF8] ml-0.5">*</span>
                                  )}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-300">
                                  {bw.overs}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-300">
                                  {bw.runsConceded}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono-tabular font-bold text-[#F43F5E]">
                                  {bw.wickets}
                                </td>
                                <td className="py-2.5 text-right font-mono-tabular text-slate-300">
                                  {bw.economy.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {detail.fallOfWickets.length > 0 && (
                      <div>
                        <h3 className="text-sm font-bold text-white mb-2">Fall of Wickets</h3>
                        <p className="text-xs text-slate-300 font-mono-tabular leading-relaxed">
                          {detail.fallOfWickets
                            .map((f) => `${f.wicket}-${f.runs} (${f.batter}, ${f.over})`)
                            .join('  ·  ')}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === 'overs' && (
              <div className="space-y-4">
                {detail && <OverManhattanChart overs={detail.recentOvers} />}
                {!detail || detail.recentOvers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    No overs completed yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.recentOvers.map((ov) => (
                      <div
                        key={`${ov.innings}-${ov.overNumber}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0B121C]/75 px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono-tabular text-sm font-bold text-white w-16">
                            Over {ov.overNumber + 1}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ov.balls.map((label, idx) => (
                              <BallBadge key={`${ov.overNumber}-${idx}`} label={label} size="sm" />
                            ))}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-xs font-bold text-[#B7FF3C]">
                          {ov.runs} run{ov.runs === 1 ? '' : 's'}
                          {ov.wickets > 0 ? ` · ${ov.wickets} wkt` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Side Rail */}
        <div className="lg:col-span-4 space-y-6">
          <PredictionsPanel
            match={selectedMatch}
            user={user}
            predictions={predictions}
            onPredictionCreated={onPredictionCreated}
            onRequireAuth={onRequireAuth}
            compact
          />
          <ChatPanel
            matchId={selectedMatch.id}
            matchTitle={selectedMatch.title}
            onlineCount={selectedMatch.activeViewers}
            messages={chatMessages}
            user={user}
            onRequireAuth={onRequireAuth}
            onMessageSent={onMessageSent}
            onMessageDeleted={onMessageDeleted}
            compact
          />
        </div>
      </div>
    </motion.div>
  );
}
