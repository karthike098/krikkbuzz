import { motion } from 'framer-motion';
import { Users } from 'lucide-react';
import { BallBadge, formatBallShort, getBallToneClass } from './BallBadge.tsx';
import { TeamCrest } from './TeamCrest.tsx';
import type { BallRecord, MatchDetail, MatchSummary } from '../shared/types.ts';

interface ScoreboardHeroProps {
  match: MatchDetail | MatchSummary;
  ballsDesc?: BallRecord[];
  wsConnected: boolean;
  compact?: boolean;
  actions?: React.ReactNode;
}

const FALLBACK_STADIUM = '/src/assets/images/hero_cricket_stadium_1797837632613.jpg';

function hasCardData(m: MatchDetail | MatchSummary): m is MatchDetail {
  return 'battingCard' in m && Array.isArray(m.battingCard);
}

function getLastBallHeadline(label: string): string {
  if (label === 'W') return 'WICKET';
  if (label === '6') return 'SIX';
  if (label === '4') return 'FOUR';
  if (label === '0') return 'DOT BALL';
  if (label.includes('Wd')) return 'WIDE';
  if (label.includes('Nb')) return 'NO BALL';
  if (label.includes('Lb')) return 'LEG BYE';
  if (label.includes('B')) return 'BYE';
  return `${label} RUN${label === '1' ? '' : 'S'}`;
}

// Compute a realistic, deterministic live win probability estimate purely from match state.
function estimateWinProbability(match: MatchSummary): { battingPct: number; bowlingPct: number } {
  if (match.status === 'completed' && match.resultText) {
    const batWon = match.resultText.toLowerCase().includes(match.battingTeam.toLowerCase());
    return batWon ? { battingPct: 100, bowlingPct: 0 } : { battingPct: 0, bowlingPct: 100 };
  }
  if (match.legalBalls === 0 && match.currentInnings === 1) {
    return { battingPct: 50, bowlingPct: 50 };
  }
  if (match.currentInnings === 2 && match.targetRuns != null) {
    const crr = match.legalBalls > 0 ? (match.runs / match.legalBalls) * 6 : 6;
    const ballsLeft = Math.max(1, match.totalOvers * 6 - match.legalBalls);
    const runsLeft = Math.max(0, match.targetRuns - match.runs);
    const rrr = (runsLeft / ballsLeft) * 6;
    const wicketsInHand = 10 - match.wickets;
    let batScore = 50 + (crr - rrr) * 6 + (wicketsInHand - 5) * 3.5;
    batScore = Math.max(6, Math.min(94, Math.round(batScore)));
    return { battingPct: batScore, bowlingPct: 100 - batScore };
  }
  const crr = match.legalBalls > 0 ? (match.runs / match.legalBalls) * 6 : 8;
  const par = match.format === 'ODI' ? 5.6 : 8.4;
  const expectedWickets = (match.legalBalls / (match.totalOvers * 6)) * 6;
  let batScore = 50 + (crr - par) * 5 + (expectedWickets - match.wickets) * 4;
  batScore = Math.max(14, Math.min(86, Math.round(batScore)));
  return { battingPct: batScore, bowlingPct: 100 - batScore };
}

function computePartnership(ballsDesc: BallRecord[], innings: number): { runs: number; balls: number } {
  let runs = 0;
  let legal = 0;
  for (const ball of ballsDesc) {
    if (ball.innings !== innings) continue;
    if (ball.isWicket) break;
    runs += ball.totalRuns;
    if (ball.extraType !== 'wide') legal += 1;
  }
  return { runs, balls: legal };
}

export function ScoreboardHero({
  match,
  ballsDesc = [],
  wsConnected,
  compact = false,
  actions,
}: ScoreboardHeroProps) {
  const isLive = match.status === 'live';
  const detail = hasCardData(match) ? match : null;
  const statusLabel =
    match.status === 'live'
      ? match.simulatorActive
        ? 'LIVE'
        : 'LIVE · PAUSED'
      : match.status === 'completed'
        ? 'FINAL'
        : match.status === 'paused'
          ? 'PAUSED'
          : 'UPCOMING';

  const batShort = match.battingTeam === match.teamA ? match.teamAShort : match.teamBShort;
  const bowlShort = match.bowlingTeam === match.teamA ? match.teamAShort : match.teamBShort;

  const strikerStat = detail?.battingCard.find((b) => b.name === match.striker && !b.isOut);
  const nonStrikerStat = detail?.battingCard.find((b) => b.name === match.nonStriker && !b.isOut);
  const bowlerStat = detail?.bowlingCard.find((bw) => bw.name === match.bowler);

  const lastSixBalls = ballsDesc.length > 0
    ? [...ballsDesc].slice(0, 6).reverse()
    : match.currentOverBalls.slice(-6);

  const lastLabel = match.lastBall ? formatBallShort(match.lastBall) : null;
  const winProb = estimateWinProbability(match);
  const partnership = computePartnership(ballsDesc, match.currentInnings);

  const projectedScore =
    match.currentInnings === 1 && match.legalBalls >= 6
      ? Math.round((match.runs / match.legalBalls) * match.totalOvers * 6)
      : null;
  const chasePct =
    match.currentInnings === 2 && match.targetRuns && match.targetRuns > 0
      ? Math.min(100, Math.round((match.runs / match.targetRuns) * 100))
      : null;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B121C] shadow-[0_28px_70px_-28px_rgba(0,0,0,0.9)]">
      {/* Stadium Background + Ambient Glows */}
      <div className="pointer-events-none absolute inset-0">
        <img
          src={match.bannerImage || FALLBACK_STADIUM}
          alt={`${match.venue} cricket stadium`}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-28"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080D14]/96 via-[#080D14]/84 to-[#080D14]/70" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080D14] via-transparent to-[#080D14]/50" />
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-[#B7FF3C]/[0.09] blur-3xl" />
        <div className="absolute -right-24 -bottom-24 h-72 w-72 rounded-full bg-[#38BDF8]/[0.09] blur-3xl" />
      </div>

      <div className={`relative ${compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8 lg:p-9'}`}>
        {/* Top Row: Animated LIVE Indicator + Match Context */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
            <span
              className={`inline-flex items-center gap-2 font-mono-tabular font-bold tracking-wider ${
                isLive && wsConnected
                  ? 'text-[#B7FF3C]'
                  : match.status === 'completed'
                    ? 'text-[#FB923C]'
                    : match.status === 'upcoming'
                      ? 'text-[#38BDF8]'
                      : 'text-slate-300'
              }`}
            >
              {isLive && wsConnected && (
                <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F43F5E] opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#F43F5E]" />
                </span>
              )}
              {statusLabel}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-200 font-medium">{match.series}</span>
            <span className="hidden md:inline text-slate-600" aria-hidden="true">·</span>
            <span className="hidden md:inline text-slate-400">{match.venue}</span>
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs text-slate-300 font-mono-tabular shrink-0">
            <Users className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>{match.activeViewers} online</span>
          </div>
        </div>

        {/* Centerpiece Scoreboard Grid */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-center">
          {/* Left: Teams, Crests & Giant Animated Score */}
          <div className="lg:col-span-7">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="flex items-center gap-2.5">
                <TeamCrest code={batShort} size={compact ? 'md' : 'lg'} />
                <div>
                  <div className="font-display text-xl sm:text-2xl font-bold text-white leading-none">
                    {match.battingTeam}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-[#B7FF3C]">Batting</div>
                </div>
              </div>

              <span className="font-mono-tabular text-xs text-slate-500 px-1">VS</span>

              <div className="flex items-center gap-2.5">
                <TeamCrest code={bowlShort} size={compact ? 'md' : 'lg'} />
                <div>
                  <div className="font-display text-xl sm:text-2xl font-bold text-slate-200 leading-none">
                    {match.bowlingTeam}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">Bowling</div>
                </div>
              </div>
            </div>

            {/* Huge Score Readout with Animated Score Flip */}
            <div className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <motion.span
                key={`${match.id}-${match.runs}-${match.wickets}`}
                initial={{ opacity: 0.65, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="font-display text-7xl sm:text-8xl font-bold tracking-tight text-white tabular-nums leading-[0.9]"
              >
                {match.runs}
                <span className="text-[#B7FF3C]">/{match.wickets}</span>
              </motion.span>

              <div className="flex flex-col gap-0.5">
                <span className="font-mono-tabular text-lg sm:text-xl font-semibold text-slate-200 leading-tight">
                  {match.overs}
                  <span className="text-slate-500 text-sm"> / {match.totalOvers} ov</span>
                </span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono-tabular">
                  <span className="text-[#B7FF3C] font-semibold">CRR {match.runRate}</span>
                  {match.requiredRunRate && (
                    <span className="text-[#FB923C] font-semibold">
                      RRR {match.requiredRunRate}
                    </span>
                  )}
                  {projectedScore != null && (
                    <span className="text-[#38BDF8]">Proj {projectedScore}</span>
                  )}
                  {partnership.balls > 0 && (
                    <span className="text-slate-300">
                      P&apos;ship {partnership.runs}({partnership.balls})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Chase / Result Status */}
            {match.resultText ? (
              <p className="mt-3 text-sm font-semibold text-[#FB923C]">{match.resultText}</p>
            ) : match.currentInnings === 2 && match.targetRuns != null ? (
              <div className="mt-3.5 max-w-md">
                <div className="text-xs text-slate-200 tabular-nums">
                  Target <strong className="text-white">{match.targetRuns}</strong>
                  <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                  Need <strong className="text-[#B7FF3C]">{match.runsNeeded}</strong> off{' '}
                  <strong className="text-white">{match.ballsRemaining}</strong> balls
                </div>
                {chasePct != null && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={false}
                      animate={{ width: `${chasePct}%` }}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                      className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#B7FF3C]"
                    />
                  </div>
                )}
              </div>
            ) : match.firstInningsRuns != null ? (
              <p className="mt-3 text-xs text-slate-400 font-mono-tabular">
                1st Innings: {match.firstInningsRuns}/{match.firstInningsWickets ?? 0} (
                {match.firstInningsOvers ?? '0.0'} ov)
              </p>
            ) : null}

            {/* Estimated Win Probability Bar */}
            <div className="mt-4 max-w-md">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular mb-1.5">
                <span className="text-[#B7FF3C] font-semibold">
                  {batShort} {winProb.battingPct}%
                </span>
                <span className="text-slate-500 font-sans">Win Probability (est.)</span>
                <span className="text-[#38BDF8] font-semibold">
                  {bowlShort} {winProb.bowlingPct}%
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  initial={false}
                  animate={{ width: `${winProb.battingPct}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  className="h-full bg-[#B7FF3C]"
                />
                <motion.div
                  initial={false}
                  animate={{ width: `${winProb.bowlingPct}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  className="h-full bg-[#38BDF8]"
                />
              </div>
            </div>

            {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
          </div>

          {/* Right: Last Ball Callout + Live Crease Cards */}
          <div className="lg:col-span-5 space-y-3">
            {lastLabel && match.lastBall && (
              <motion.div
                key={`call-${match.lastBall.seq}`}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center gap-3.5 rounded-xl border border-white/[0.1] bg-[#0B121C]/90 backdrop-blur-md p-3.5"
              >
                <div
                  className={`flex h-12 min-w-20 items-center justify-center rounded-lg border px-2.5 font-display text-lg font-bold tracking-wider shrink-0 ${getBallToneClass(lastLabel)}`}
                >
                  {getLastBallHeadline(lastLabel)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono-tabular text-[11px] text-slate-400">
                    {match.lastBall.overNumber}.{match.lastBall.ballInOver} · {match.lastBall.bowler}{' '}
                    to {match.lastBall.batter}
                  </div>
                  <p className="mt-0.5 text-xs sm:text-sm text-slate-100 line-clamp-2 leading-snug">
                    {match.lastBall.commentary}
                  </p>
                </div>
              </motion.div>
            )}

            {/* Active Batters & Bowler Glass Box */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0B121C]/80 backdrop-blur-md divide-y divide-white/[0.06] text-xs">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <span className="font-semibold text-white">{match.striker}</span>
                  <span className="text-[#B7FF3C] ml-1 font-bold">*</span>
                  <span className="ml-2 text-[10px] text-slate-500">Striker</span>
                </div>
                <span className="font-mono-tabular text-slate-200 shrink-0">
                  {strikerStat ? (
                    <>
                      <strong className="text-white">{strikerStat.runs}</strong> ({strikerStat.balls})
                      <span className="ml-2 text-slate-400">SR {strikerStat.strikeRate.toFixed(0)}</span>
                    </>
                  ) : (
                    'at crease'
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <span className="font-medium text-slate-200">{match.nonStriker}</span>
                </div>
                <span className="font-mono-tabular text-slate-400 shrink-0">
                  {nonStrikerStat ? (
                    <>
                      <strong className="text-slate-200">{nonStrikerStat.runs}</strong> (
                      {nonStrikerStat.balls})
                      <span className="ml-2">SR {nonStrikerStat.strikeRate.toFixed(0)}</span>
                    </>
                  ) : (
                    'non-striker'
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white/[0.02]">
                <div className="min-w-0">
                  <span className="text-[10px] text-[#38BDF8] font-semibold mr-2">BOWLING</span>
                  <span className="font-medium text-white">{match.bowler}</span>
                </div>
                <span className="font-mono-tabular text-[#38BDF8] shrink-0">
                  {bowlerStat
                    ? `${bowlerStat.wickets}-${bowlerStat.runsConceded} (${bowlerStat.overs}) · Ec ${bowlerStat.economy.toFixed(1)}`
                    : 'current spell'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Strip: Last 6 Balls as Colorful Circles */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Last 6 balls:</span>
            {lastSixBalls.length === 0 ? (
              <span className="text-xs text-slate-500">Waiting for first delivery</span>
            ) : (
              lastSixBalls.map((ball) => (
                <motion.div
                  key={ball.seq}
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.2 }}
                >
                  <BallBadge label={formatBallShort(ball)} size="circle" />
                </motion.div>
              ))
            )}
          </div>

          <div className="flex items-center gap-4 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#B7FF3C]" aria-hidden="true" />6
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8]" aria-hidden="true" />4
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F43F5E]" aria-hidden="true" />W
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FB923C]" aria-hidden="true" />
              Extra
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
