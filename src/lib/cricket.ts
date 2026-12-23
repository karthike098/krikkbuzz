import type {
  BallRecord,
  BatterStat,
  BowlerStat,
  MatchDetail,
  MatchSummary,
  OverSummary,
  PredictionBucket,
} from '../shared/types.ts';
import { matches } from '../db/schema.ts';

export interface SquadRoster {
  batters: string[];
  bowlers: string[];
}

export const TEAM_SQUADS: Record<string, SquadRoster> = {
  India: {
    batters: [
      'R. Sharma',
      'V. Kohli',
      'S. Gill',
      'S. Yadav',
      'R. Pant',
      'H. Pandya',
      'R. Jadeja',
      'A. Patel',
      'K. Yadav',
      'J. Bumrah',
      'A. Singh',
    ],
    bowlers: ['J. Bumrah', 'A. Singh', 'H. Pandya', 'K. Yadav', 'R. Jadeja', 'A. Patel'],
  },
  Australia: {
    batters: [
      'T. Head',
      'M. Marsh',
      'S. Smith',
      'G. Maxwell',
      'M. Stoinis',
      'T. David',
      'J. Inglis',
      'P. Cummins',
      'M. Starc',
      'A. Zampa',
      'J. Hazlewood',
    ],
    bowlers: ['M. Starc', 'J. Hazlewood', 'P. Cummins', 'A. Zampa', 'G. Maxwell', 'M. Stoinis'],
  },
  England: {
    batters: [
      'P. Salt',
      'J. Buttler',
      'W. Jacks',
      'J. Bairstow',
      'H. Brook',
      'L. Livingstone',
      'S. Curran',
      'J. Archer',
      'A. Rashid',
      'M. Wood',
      'R. Topley',
    ],
    bowlers: ['J. Archer', 'M. Wood', 'S. Curran', 'A. Rashid', 'R. Topley', 'L. Livingstone'],
  },
  'South Africa': {
    batters: [
      'Q. de Kock',
      'R. Hendricks',
      'A. Markram',
      'H. Klaasen',
      'D. Miller',
      'T. Stubbs',
      'M. Jansen',
      'K. Rabada',
      'K. Maharaj',
      'A. Nortje',
      'T. Shamsi',
    ],
    bowlers: ['K. Rabada', 'A. Nortje', 'M. Jansen', 'K. Maharaj', 'T. Shamsi', 'A. Markram'],
  },
  'New Zealand': {
    batters: [
      'F. Allen',
      'D. Conway',
      'K. Williamson',
      'D. Mitchell',
      'G. Phillips',
      'T. Latham',
      'M. Santner',
      'T. Southee',
      'T. Boult',
      'M. Henry',
      'L. Ferguson',
    ],
    bowlers: ['T. Boult', 'L. Ferguson', 'M. Henry', 'T. Southee', 'M. Santner', 'G. Phillips'],
  },
  Pakistan: {
    batters: [
      'M. Rizwan',
      'B. Azam',
      'F. Zaman',
      'S. Ayub',
      'I. Ahmed',
      'S. Khan',
      'S. Afridi',
      'N. Shah',
      'H. Rauf',
      'M. Amir',
      'A. Ahmed',
    ],
    bowlers: ['S. Afridi', 'N. Shah', 'H. Rauf', 'S. Khan', 'M. Amir', 'A. Ahmed'],
  },
};

export function getSquad(team: string): SquadRoster {
  return (
    TEAM_SQUADS[team] || {
      batters: Array.from({ length: 11 }, (_, i) => `${team} Batter ${i + 1}`),
      bowlers: Array.from({ length: 6 }, (_, i) => `${team} Bowler ${i + 1}`),
    }
  );
}

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

export function computeRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function formatBallBadge(ball: BallRecord): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extras > 1 ? `${ball.extras}Wd` : 'Wd';
  if (ball.extraType === 'noball') {
    return ball.runsOffBat > 0 ? `${ball.runsOffBat}Nb` : 'Nb';
  }
  if (ball.extraType === 'bye') return `${ball.extras}B`;
  if (ball.extraType === 'legbye') return `${ball.extras}Lb`;
  return String(ball.totalRuns);
}

export function bucketFromRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actual = bucketFromRuns(actualRuns);
  if (predicted === actual) return 10;
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  return diff === 1 ? 3 : 0;
}

export function buildMatchSummary(
  row: typeof matches.$inferSelect,
  allBalls: BallRecord[],
  activeViewers: number,
): MatchSummary {
  const cycleBalls = allBalls.filter((b) => b.cycle === row.cycle);
  const inningsBalls = cycleBalls.filter((b) => b.innings === row.currentInnings);
  const currentOverNumber = Math.floor(row.legalBalls / 6);
  const currentOverBalls = inningsBalls.filter((b) => b.overNumber === currentOverNumber);
  const lastBall = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1] : null;
  const totalBallsAllowed = row.totalOvers * 6;
  const ballsRemaining =
    row.currentInnings === 2 ? Math.max(0, totalBallsAllowed - row.legalBalls) : null;
  const runsNeeded =
    row.currentInnings === 2 && row.targetRuns != null
      ? Math.max(0, row.targetRuns - row.runs)
      : null;
  const requiredRunRate =
    row.currentInnings === 2 &&
    runsNeeded != null &&
    ballsRemaining != null &&
    ballsRemaining > 0
      ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
      : null;

  return {
    id: row.id,
    title: row.title,
    series: row.series,
    format: row.format,
    venue: row.venue,
    teamA: row.teamA,
    teamAShort: row.teamAShort,
    teamB: row.teamB,
    teamBShort: row.teamBShort,
    status: row.status as MatchSummary['status'],
    currentInnings: row.currentInnings,
    totalOvers: row.totalOvers,
    battingTeam: row.battingTeam,
    bowlingTeam: row.bowlingTeam,
    runs: row.runs,
    wickets: row.wickets,
    legalBalls: row.legalBalls,
    overs: formatOvers(row.legalBalls),
    runRate: computeRunRate(row.runs, row.legalBalls),
    requiredRunRate,
    runsNeeded,
    ballsRemaining,
    targetRuns: row.targetRuns,
    firstInningsRuns: row.firstInningsRuns,
    firstInningsWickets: row.firstInningsWickets,
    firstInningsOvers:
      row.firstInningsLegalBalls != null ? formatOvers(row.firstInningsLegalBalls) : null,
    lastSeq: row.lastSeq,
    cycle: row.cycle,
    striker: row.striker,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    simulatorActive: row.simulatorActive,
    resultText: row.resultText,
    bannerImage: row.bannerImage,
    activeViewers,
    currentOverBalls,
    lastBall,
    nextPredictableOver:
      inningsBalls.some((ball) => ball.overNumber === currentOverNumber)
        ? currentOverNumber + 1
        : currentOverNumber,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function computeMatchDetail(
  row: typeof matches.$inferSelect,
  allBalls: BallRecord[],
  activeViewers: number,
): MatchDetail {
  const cycleBalls = allBalls.filter((b) => b.cycle === row.cycle);
  const summary = buildMatchSummary(row, cycleBalls, activeViewers);
  const inningsBalls = cycleBalls.filter((b) => b.innings === row.currentInnings);

  const batterMap = new Map<string, BatterStat>();
  const bowlerMap = new Map<string, BowlerStat>();
  const overMap = new Map<number, OverSummary>();
  const fallOfWickets: MatchDetail['fallOfWickets'] = [];

  let extrasTotal = 0;
  let runningRuns = 0;
  let runningWickets = 0;

  const ensureBatter = (name: string) => {
    let stat = batterMap.get(name);
    if (!stat) {
      stat = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: null,
        isOnStrike: name === row.striker,
        isAtCrease: name === row.striker || name === row.nonStriker,
      };
      batterMap.set(name, stat);
    }
    return stat;
  };

  const ensureBowler = (name: string) => {
    let stat = bowlerMap.get(name);
    if (!stat) {
      stat = {
        name,
        legalBalls: 0,
        overs: '0.0',
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        isCurrent: name === row.bowler,
      };
      bowlerMap.set(name, stat);
    }
    return stat;
  };

  for (const ball of inningsBalls) {
    extrasTotal += ball.extras;
    runningRuns += ball.totalRuns;

    const bat = ensureBatter(ball.batter);
    bat.runs += ball.runsOffBat;
    if (ball.extraType !== 'wide') {
      bat.balls += 1;
    }
    if (ball.runsOffBat === 4) bat.fours += 1;
    if (ball.runsOffBat === 6) bat.sixes += 1;

    const bowl = ensureBowler(ball.bowler);
    if (ball.isLegal) {
      bowl.legalBalls += 1;
    }
    if (ball.extraType !== 'bye' && ball.extraType !== 'legbye') {
      bowl.runsConceded += ball.totalRuns;
    }

    if (ball.isWicket) {
      runningWickets += 1;
      const dismissedName = ball.dismissedPlayer || ball.batter;
      const dismissed = ensureBatter(dismissedName);
      dismissed.isOut = true;
      dismissed.dismissal = `${ball.wicketType || 'out'} b ${ball.bowler}`;
      if (ball.wicketType !== 'runout') {
        bowl.wickets += 1;
      }
      fallOfWickets.push({
        wicket: runningWickets,
        runs: runningRuns,
        over: `${ball.overNumber}.${ball.ballInOver}`,
        batter: dismissedName,
      });
    }

    let over = overMap.get(ball.overNumber);
    if (!over) {
      over = {
        innings: ball.innings,
        overNumber: ball.overNumber,
        runs: 0,
        wickets: 0,
        balls: [],
      };
      overMap.set(ball.overNumber, over);
    }
    over.runs += ball.totalRuns;
    if (ball.isWicket) over.wickets += 1;
    over.balls.push(formatBallBadge(ball));
  }

  // Ensure current batters & bowler appear even at start of innings.
  ensureBatter(row.striker);
  ensureBatter(row.nonStriker);
  ensureBowler(row.bowler);

  const battingCard = Array.from(batterMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : 0,
    isOnStrike: b.name === row.striker && !b.isOut,
    isAtCrease: (b.name === row.striker || b.name === row.nonStriker) && !b.isOut,
  }));

  const bowlingCard = Array.from(bowlerMap.values()).map((b) => ({
    ...b,
    overs: formatOvers(b.legalBalls),
    economy: b.legalBalls > 0 ? Number(((b.runsConceded / b.legalBalls) * 6).toFixed(2)) : 0,
    isCurrent: b.name === row.bowler,
  }));

  const recentOvers = Array.from(overMap.values())
    .sort((a, b) => b.overNumber - a.overNumber)
    .slice(0, 6);

  // Top scorer across current innings (or whole match if current innings has none).
  const allBatters = computeTopStatsAcrossAllBalls(cycleBalls);

  return {
    ...summary,
    battingCard,
    bowlingCard,
    recentOvers,
    extrasTotal,
    fallOfWickets,
    topScorer: allBatters.topScorer,
    leadingWicketTaker: allBatters.leadingWicketTaker,
  };
}

function computeTopStatsAcrossAllBalls(allBalls: BallRecord[]) {
  const batTotals = new Map<string, { runs: number; balls: number }>();
  const bowlTotals = new Map<string, { wickets: number; runsConceded: number; legalBalls: number }>();

  for (const ball of allBalls) {
    const b = batTotals.get(ball.batter) || { runs: 0, balls: 0 };
    b.runs += ball.runsOffBat;
    if (ball.extraType !== 'wide') b.balls += 1;
    batTotals.set(ball.batter, b);

    const bw = bowlTotals.get(ball.bowler) || { wickets: 0, runsConceded: 0, legalBalls: 0 };
    if (ball.isLegal) bw.legalBalls += 1;
    if (ball.extraType !== 'bye' && ball.extraType !== 'legbye') bw.runsConceded += ball.totalRuns;
    if (ball.isWicket && ball.wicketType !== 'runout') bw.wickets += 1;
    bowlTotals.set(ball.bowler, bw);
  }

  let topScorer: MatchDetail['topScorer'] = null;
  for (const [name, s] of batTotals.entries()) {
    if (!topScorer || s.runs > topScorer.runs) {
      topScorer = { name, runs: s.runs, balls: s.balls };
    }
  }

  let leadingWicketTaker: MatchDetail['leadingWicketTaker'] = null;
  for (const [name, s] of bowlTotals.entries()) {
    if (s.wickets === 0) continue;
    if (
      !leadingWicketTaker ||
      s.wickets > leadingWicketTaker.wickets ||
      (s.wickets === leadingWicketTaker.wickets &&
        s.runsConceded < leadingWicketTaker.runsConceded)
    ) {
      leadingWicketTaker = {
        name,
        wickets: s.wickets,
        runsConceded: s.runsConceded,
        overs: formatOvers(s.legalBalls),
      };
    }
  }

  return { topScorer, leadingWicketTaker };
}

export function buildBaseCommentary(input: {
  batter: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: BallRecord['extraType'];
  isWicket: boolean;
  wicketType: string | null;
}): string {
  if (input.isWicket) {
    const how =
      input.wicketType === 'bowled'
        ? 'clean bowled'
        : input.wicketType === 'lbw'
          ? 'trapped plumb in front'
          : input.wicketType === 'runout'
            ? 'run out by a sharp throw'
            : input.wicketType === 'stumped'
              ? 'stumped cleanly behind the stumps'
              : 'caught safely in the field';
    return `WICKET! ${input.batter} is ${how} off ${input.bowler}.`;
  }
  if (input.extraType === 'wide') {
    return `Wide ball from ${input.bowler}; ${input.extras} extra added.`;
  }
  if (input.extraType === 'noball') {
    return input.runsOffBat > 0
      ? `No ball! ${input.batter} scores ${input.runsOffBat} off the free shot.`
      : `No ball from ${input.bowler}; 1 extra run.`;
  }
  if (input.extraType === 'bye') {
    return `${input.extras} bye${input.extras > 1 ? 's' : ''} taken as the ball beats the keeper.`;
  }
  if (input.extraType === 'legbye') {
    return `${input.extras} leg bye${input.extras > 1 ? 's' : ''} off the pads.`;
  }
  if (input.runsOffBat === 6) return `SIX! ${input.batter} launches ${input.bowler} into the stands.`;
  if (input.runsOffBat === 4) return `FOUR! ${input.batter} strokes ${input.bowler} cleanly to the rope.`;
  if (input.runsOffBat === 3) return `${input.batter} finds the gap for three well-run runs.`;
  if (input.runsOffBat === 2) return `Good placement by ${input.batter} for a quick couple.`;
  if (input.runsOffBat === 1) return `${input.batter} rotates the strike with a single off ${input.bowler}.`;
  return `Dot ball. Tight delivery from ${input.bowler} to ${input.batter}.`;
}

export function buildAiMatchContext(detail: MatchDetail, recentBalls: BallRecord[]): string {
  const lines: string[] = [
    `Match ID: ${detail.id}`,
    `Title: ${detail.title} (${detail.format})`,
    `Series: ${detail.series}`,
    `Venue: ${detail.venue}`,
    `Status: ${detail.status}`,
    `Current Innings: ${detail.currentInnings} of 2 (${detail.totalOvers} overs per side)`,
    `Batting Team: ${detail.battingTeam}`,
    `Bowling Team: ${detail.bowlingTeam}`,
    `Current Score: ${detail.runs}/${detail.wickets} in ${detail.overs} overs`,
    `Current Run Rate: ${detail.runRate}`,
  ];

  if (detail.firstInningsRuns != null) {
    lines.push(
      `1st Innings Total: ${detail.firstInningsRuns}/${detail.firstInningsWickets ?? 0} in ${detail.firstInningsOvers ?? '0.0'} overs`,
    );
  }
  if (detail.targetRuns != null) {
    lines.push(
      `Target: ${detail.targetRuns} (Need ${detail.runsNeeded ?? 0} off ${detail.ballsRemaining ?? 0} balls, RRR: ${detail.requiredRunRate ?? 'N/A'})`,
    );
  }
  if (detail.resultText) {
    lines.push(`Result: ${detail.resultText}`);
  }
  lines.push(`At Crease: ${detail.striker}* (striker), ${detail.nonStriker} (non-striker)`);
  lines.push(`Current Bowler: ${detail.bowler}`);
  lines.push(`Extras this innings: ${detail.extrasTotal}`);

  if (detail.topScorer) {
    lines.push(
      `Top Scorer (match): ${detail.topScorer.name} with ${detail.topScorer.runs} runs off ${detail.topScorer.balls} balls`,
    );
  } else {
    lines.push('Top Scorer (match): Unavailable (no deliveries bowled yet)');
  }

  if (detail.leadingWicketTaker) {
    lines.push(
      `Leading Wicket-Taker (match): ${detail.leadingWicketTaker.name} with ${detail.leadingWicketTaker.wickets} wickets for ${detail.leadingWicketTaker.runsConceded} runs in ${detail.leadingWicketTaker.overs} overs`,
    );
  } else {
    lines.push('Leading Wicket-Taker (match): No wickets have fallen yet');
  }

  if (detail.battingCard.length > 0) {
    lines.push('Current Innings Batting Card:');
    for (const b of detail.battingCard) {
      lines.push(
        `- ${b.name}: ${b.runs} (${b.balls}b, 4s:${b.fours}, 6s:${b.sixes}, SR:${b.strikeRate}) ${b.isOut ? `[OUT: ${b.dismissal}]` : b.isOnStrike ? '[batting*]' : '[batting]'}`,
      );
    }
  }

  if (detail.bowlingCard.length > 0) {
    lines.push('Current Innings Bowling Card:');
    for (const bw of detail.bowlingCard) {
      lines.push(
        `- ${bw.name}: ${bw.overs} overs, ${bw.runsConceded} runs, ${bw.wickets} wickets, Econ ${bw.economy}`,
      );
    }
  }

  if (detail.fallOfWickets.length > 0) {
    lines.push(
      'Fall of Wickets: ' +
        detail.fallOfWickets.map((f) => `${f.wicket}-${f.runs} (${f.batter}, ${f.over})`).join(', '),
    );
  }

  if (recentBalls.length > 0) {
    lines.push('Recent Balls (latest last):');
    for (const ball of recentBalls.slice(-16)) {
      lines.push(
        `- Seq #${ball.seq} | Inn ${ball.innings} ${ball.overNumber}.${ball.ballInOver} | ${ball.bowler} to ${ball.batter}: ${formatBallBadge(ball)} (${ball.commentary})`,
      );
    }
  } else {
    lines.push('Balls recorded: 0');
  }

  return lines.join('\n');
}
