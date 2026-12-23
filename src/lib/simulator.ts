import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { balls, matches, predictions } from '../db/schema.ts';
import {
  buildBaseCommentary,
  buildMatchSummary,
  computeMatchDetail,
  getSquad,
  scorePrediction,
} from './cricket.ts';
import { generateBallCommentary } from './gemini.ts';
import { addUserPoints, getMatchLeaderboard } from './leaderboard.ts';
import {
  broadcastToMatch,
  getActiveViewerCount,
  mapBallRow,
} from './realtime.ts';
import type { BallRecord, PredictionBucket } from '../shared/types.ts';

export interface CustomBallInput {
  runsOffBat?: number;
  extraType?: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
  extras?: number;
  isWicket?: boolean;
  wicketType?: 'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped';
}

const matchLocks = new Map<string, Promise<unknown>>();
let demoTimer: NodeJS.Timeout | null = null;
let seededOnce = false;
let seedingPromise: Promise<void> | null = null;

function withMatchLock<T>(matchId: string, fn: () => Promise<T>): Promise<T> {
  const prev = matchLocks.get(matchId) || Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  matchLocks.set(
    matchId,
    next.finally(() => {
      if (matchLocks.get(matchId) === next) {
        matchLocks.delete(matchId);
      }
    }),
  );
  return next;
}

function pickRandomEvent(): Required<CustomBallInput> {
  const r = Math.random();
  if (r < 0.055) {
    const types: Array<'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped'> = [
      'caught',
      'caught',
      'bowled',
      'lbw',
      'runout',
    ];
    return {
      runsOffBat: 0,
      extraType: 'none',
      extras: 0,
      isWicket: true,
      wicketType: types[Math.floor(Math.random() * types.length)],
    };
  }
  if (r < 0.115) {
    return {
      runsOffBat: 0,
      extraType: 'wide',
      extras: 1,
      isWicket: false,
      wicketType: 'caught',
    };
  }
  if (r < 0.145) {
    const freeRuns = Math.random() < 0.5 ? 0 : Math.random() < 0.75 ? 1 : 4;
    return {
      runsOffBat: freeRuns,
      extraType: 'noball',
      extras: 1,
      isWicket: false,
      wicketType: 'caught',
    };
  }
  if (r < 0.175) {
    return {
      runsOffBat: 0,
      extraType: Math.random() < 0.5 ? 'legbye' : 'bye',
      extras: 1,
      isWicket: false,
      wicketType: 'caught',
    };
  }
  if (r < 0.43) {
    return { runsOffBat: 0, extraType: 'none', extras: 0, isWicket: false, wicketType: 'caught' };
  }
  if (r < 0.72) {
    return { runsOffBat: 1, extraType: 'none', extras: 0, isWicket: false, wicketType: 'caught' };
  }
  if (r < 0.83) {
    return { runsOffBat: 2, extraType: 'none', extras: 0, isWicket: false, wicketType: 'caught' };
  }
  if (r < 0.935) {
    return { runsOffBat: 4, extraType: 'none', extras: 0, isWicket: false, wicketType: 'caught' };
  }
  if (r < 0.955) {
    return { runsOffBat: 3, extraType: 'none', extras: 0, isWicket: false, wicketType: 'caught' };
  }
  return { runsOffBat: 6, extraType: 'none', extras: 0, isWicket: false, wicketType: 'caught' };
}

function getNextBatter(battingTeam: string, usedBatters: Set<string>, fallback: string): string {
  const squad = getSquad(battingTeam);
  for (const name of squad.batters) {
    if (!usedBatters.has(name)) return name;
  }
  return fallback;
}

function getNextBowler(bowlingTeam: string, overNumber: number, currentBowler: string): string {
  const squad = getSquad(bowlingTeam);
  const candidate = squad.bowlers[overNumber % squad.bowlers.length];
  if (candidate && candidate !== currentBowler) return candidate;
  return squad.bowlers[(overNumber + 1) % squad.bowlers.length] || currentBowler;
}

async function settleOverPredictions(
  matchId: string,
  cycle: number,
  innings: number,
  overNumber: number,
) {
  const pending = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.matchId, matchId),
        eq(predictions.cycle, cycle),
        eq(predictions.innings, innings),
        eq(predictions.overNumber, overNumber),
        eq(predictions.status, 'pending'),
      ),
    );

  if (pending.length === 0) return;

  const overBalls = await db
    .select({ totalRuns: balls.totalRuns })
    .from(balls)
    .where(
      and(
        eq(balls.matchId, matchId),
        eq(balls.cycle, cycle),
        eq(balls.innings, innings),
        eq(balls.overNumber, overNumber),
      ),
    );

  const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const settledUpdates: Array<{
    userId: number;
    innings: number;
    overNumber: number;
    actualRuns: number;
    pointsAwarded: number;
    bucket: string;
  }> = [];

  for (const pred of pending) {
    const pts = scorePrediction(pred.bucket as PredictionBucket, actualRuns);
    await db
      .update(predictions)
      .set({
        actualRuns,
        pointsAwarded: pts,
        status: 'scored',
      })
      .where(eq(predictions.id, pred.id));
    if (pts > 0) {
      await addUserPoints(pred.userId, pts);
    }
    settledUpdates.push({
      userId: pred.userId,
      innings,
      overNumber,
      actualRuns,
      pointsAwarded: pts,
      bucket: pred.bucket,
    });
  }

  broadcastToMatch(matchId, 'prediction:settled', {
    innings,
    overNumber,
    actualRuns,
    settled: settledUpdates,
  });

  const leaderboard = await getMatchLeaderboard(matchId);
  broadcastToMatch(matchId, 'leaderboard:update', { leaderboard });
}

export async function generateBall(
  matchId: string,
  custom?: CustomBallInput,
  options: { skipAi?: boolean; silent?: boolean } = {},
): Promise<BallRecord | null> {
  return withMatchLock(matchId, async () => {
    const [matchRow] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!matchRow) return null;

    if (matchRow.status === 'completed') {
      if (matchId === 'demo' && matchRow.simulatorActive) {
        await resetMatchUnlocked(matchId, true);
        return null;
      }
      return null;
    }

    const event = custom ? normalizeCustomBall(custom) : pickRandomEvent();
    const isLegal = event.extraType !== 'wide' && event.extraType !== 'noball';
    const currentOverNumber = Math.floor(matchRow.legalBalls / 6);
    const nextLegalBalls = isLegal ? matchRow.legalBalls + 1 : matchRow.legalBalls;
    const ballInOver = isLegal
      ? ((nextLegalBalls - 1) % 6) + 1
      : (matchRow.legalBalls % 6) + 1;
    const nextSeq = matchRow.lastSeq + 1;
    const totalRuns = event.runsOffBat + event.extras;
    const newRuns = matchRow.runs + totalRuns;
    const newWickets = matchRow.wickets + (event.isWicket ? 1 : 0);

    const existingInningsBalls = await db
      .select({ batter: balls.batter, dismissedPlayer: balls.dismissedPlayer })
      .from(balls)
      .where(
        and(
          eq(balls.matchId, matchId),
          eq(balls.cycle, matchRow.cycle),
          eq(balls.innings, matchRow.currentInnings),
        ),
      );

    const usedBatters = new Set<string>([matchRow.striker, matchRow.nonStriker]);
    for (const row of existingInningsBalls) {
      usedBatters.add(row.batter);
      if (row.dismissedPlayer) usedBatters.add(row.dismissedPlayer);
    }

    const baseCommentary = buildBaseCommentary({
      batter: matchRow.striker,
      bowler: matchRow.bowler,
      runsOffBat: event.runsOffBat,
      extras: event.extras,
      extraType: event.extraType,
      isWicket: event.isWicket,
      wicketType: event.isWicket ? event.wicketType : null,
    });

    const [insertedRow] = await db
      .insert(balls)
      .values({
        matchId,
        seq: nextSeq,
        cycle: matchRow.cycle,
        innings: matchRow.currentInnings,
        overNumber: currentOverNumber,
        ballInOver,
        isLegal,
        batter: matchRow.striker,
        bowler: matchRow.bowler,
        runsOffBat: event.runsOffBat,
        extras: event.extras,
        extraType: event.extraType,
        totalRuns,
        isWicket: event.isWicket,
        wicketType: event.isWicket ? event.wicketType : null,
        dismissedPlayer: event.isWicket ? matchRow.striker : null,
        commentary: baseCommentary,
        aiCommentary: false,
      })
      .returning();

    let nextStriker = matchRow.striker;
    let nextNonStriker = matchRow.nonStriker;
    let nextBowler = matchRow.bowler;
    let nextInnings = matchRow.currentInnings;
    let nextBattingTeam = matchRow.battingTeam;
    let nextBowlingTeam = matchRow.bowlingTeam;
    let nextStatus = matchRow.status === 'upcoming' ? 'live' : matchRow.status;
    let nextLegal = nextLegalBalls;
    let nextRuns = newRuns;
    let nextWickets = newWickets;
    let targetRuns = matchRow.targetRuns;
    let firstInningsRuns = matchRow.firstInningsRuns;
    let firstInningsWickets = matchRow.firstInningsWickets;
    let firstInningsLegalBalls = matchRow.firstInningsLegalBalls;
    let resultText = matchRow.resultText;

    // Handle wicket replacement.
    if (event.isWicket && newWickets < 10) {
      nextStriker = getNextBatter(matchRow.battingTeam, usedBatters, matchRow.striker);
    }

    // Rotate strike on odd runs (runsOffBat or bye/legbye).
    const runsForStrikeRotation =
      event.extraType === 'bye' || event.extraType === 'legbye'
        ? event.extras
        : event.runsOffBat;
    if (!event.isWicket && runsForStrikeRotation % 2 === 1) {
      const tmp = nextStriker;
      nextStriker = nextNonStriker;
      nextNonStriker = tmp;
    }

    const overCompleted = isLegal && nextLegalBalls % 6 === 0;
    if (
      overCompleted ||
      nextInnings !== matchRow.currentInnings ||
      nextStatus === 'completed'
    ) {
      const tmp = nextStriker;
      nextStriker = nextNonStriker;
      nextNonStriker = tmp;
      nextBowler = getNextBowler(
        matchRow.bowlingTeam,
        Math.floor(nextLegalBalls / 6),
        matchRow.bowler,
      );
    }

    // Check innings/match completion.
    const maxBalls = matchRow.totalOvers * 6;
    if (matchRow.currentInnings === 1 && (newWickets >= 10 || nextLegalBalls >= maxBalls)) {
      firstInningsRuns = newRuns;
      firstInningsWickets = newWickets;
      firstInningsLegalBalls = nextLegalBalls;
      targetRuns = newRuns + 1;
      nextInnings = 2;
      nextBattingTeam = matchRow.bowlingTeam;
      nextBowlingTeam = matchRow.battingTeam;
      nextRuns = 0;
      nextWickets = 0;
      nextLegal = 0;
      const newBatSquad = getSquad(nextBattingTeam);
      const newBowlSquad = getSquad(nextBowlingTeam);
      nextStriker = newBatSquad.batters[0];
      nextNonStriker = newBatSquad.batters[1];
      nextBowler = newBowlSquad.bowlers[0];
    } else if (matchRow.currentInnings === 2) {
      if (targetRuns != null && newRuns >= targetRuns) {
        nextStatus = 'completed';
        const wicketsLeft = Math.max(0, 10 - newWickets);
        resultText = `${matchRow.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}.`;
      } else if (newWickets >= 10 || nextLegalBalls >= maxBalls) {
        nextStatus = 'completed';
        if (targetRuns != null && newRuns === targetRuns - 1) {
          resultText = 'Match tied.';
        } else {
          const margin = targetRuns != null ? targetRuns - 1 - newRuns : 0;
          resultText = `${matchRow.bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}.`;
        }
      }
    }

    const [updatedMatch] = await db
      .update(matches)
      .set({
        status: nextStatus,
        currentInnings: nextInnings,
        battingTeam: nextBattingTeam,
        bowlingTeam: nextBowlingTeam,
        runs: nextRuns,
        wickets: nextWickets,
        legalBalls: nextLegal,
        targetRuns,
        firstInningsRuns,
        firstInningsWickets,
        firstInningsLegalBalls,
        lastSeq: nextSeq,
        striker: nextStriker,
        nonStriker: nextNonStriker,
        bowler: nextBowler,
        resultText,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId))
      .returning();

    const mappedBall = mapBallRow(insertedRow);

    if (!options.silent) {
      const allBallRows = await db
        .select()
        .from(balls)
        .where(and(eq(balls.matchId, matchId), eq(balls.cycle, updatedMatch.cycle)))
        .orderBy(asc(balls.seq));
      const allBalls = allBallRows.map(mapBallRow);
      const summary = buildMatchSummary(updatedMatch, allBalls, getActiveViewerCount(matchId));

      // Broadcast ball & updated score IMMEDIATELY (never delayed by AI commentary).
      broadcastToMatch(matchId, 'ball:new', { ball: mappedBall });
      broadcastToMatch(matchId, 'match:update', { match: summary });
    }

    if (overCompleted) {
      settleOverPredictions(
        matchId,
        matchRow.cycle,
        matchRow.currentInnings,
        currentOverNumber,
      ).catch((err) => {
        console.error('Failed to settle over predictions:', err);
      });
    }

    // Generate short AI commentary asynchronously without blocking live broadcasts.
    if (!options.skipAi) {
      const scoreLine = `${newRuns}/${newWickets} (${Math.floor(nextLegalBalls / 6)}.${nextLegalBalls % 6})`;
      void generateBallCommentary(mappedBall, scoreLine)
        .then(async (aiLine) => {
          if (!aiLine) return;
          const [updatedBall] = await db
            .update(balls)
            .set({ commentary: aiLine, aiCommentary: true })
            .where(eq(balls.id, mappedBall.id))
            .returning();
          if (updatedBall) {
            broadcastToMatch(matchId, 'ball:commentary', {
              ballId: updatedBall.id,
              seq: updatedBall.seq,
              commentary: updatedBall.commentary,
              aiCommentary: true,
            });
          }
        })
        .catch(() => undefined);
    }

    return mappedBall;
  });
}

function normalizeCustomBall(input: CustomBallInput): Required<CustomBallInput> {
  const extraType = input.extraType || 'none';
  const isWicket = Boolean(input.isWicket);
  const rawRuns = Number.isFinite(input.runsOffBat) ? Math.max(0, Math.min(6, Number(input.runsOffBat))) : 0;
  const rawExtras =
    Number.isFinite(input.extras) && Number(input.extras) > 0
      ? Math.min(5, Number(input.extras))
      : extraType === 'none'
        ? 0
        : 1;

  return {
    runsOffBat: extraType === 'wide' || extraType === 'bye' || extraType === 'legbye' || isWicket ? 0 : rawRuns,
    extraType,
    extras: extraType === 'none' ? 0 : rawExtras,
    isWicket,
    wicketType: input.wicketType || 'caught',
  };
}

async function resetMatchUnlocked(matchId: string, keepActive = false) {
  const [matchRow] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!matchRow) return null;

  const batSquad = getSquad(matchRow.teamA);
  const bowlSquad = getSquad(matchRow.teamB);

  const [updated] = await db
    .update(matches)
    .set({
      status: 'live',
      currentInnings: 1,
      battingTeam: matchRow.teamA,
      bowlingTeam: matchRow.teamB,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      targetRuns: null,
      firstInningsRuns: null,
      firstInningsWickets: null,
      firstInningsLegalBalls: null,
      cycle: matchRow.cycle + 1,
      striker: batSquad.batters[0],
      nonStriker: batSquad.batters[1],
      bowler: bowlSquad.bowlers[0],
      simulatorActive: keepActive ? true : matchRow.simulatorActive,
      resultText: null,
      updatedAt: new Date(),
    })
    .where(eq(matches.id, matchId))
    .returning();

  const summary = buildMatchSummary(updated, [], getActiveViewerCount(matchId));
  broadcastToMatch(matchId, 'match:reset', { match: summary });
  const leaderboard = await getMatchLeaderboard(matchId);
  broadcastToMatch(matchId, 'leaderboard:update', { leaderboard });
  return updated;
}

export async function resetMatch(matchId: string, keepActive = false) {
  return withMatchLock(matchId, () => resetMatchUnlocked(matchId, keepActive));
}

export async function setSimulatorState(matchId: string, active: boolean) {
  const [updated] = await db
    .update(matches)
    .set({
      simulatorActive: active,
      status: active ? 'live' : 'paused',
      updatedAt: new Date(),
    })
    .where(eq(matches.id, matchId))
    .returning();

  if (!updated) return null;
  if (active) {
    ensureDemoLoopRunning();
  }
  const allBallRows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.cycle, updated.cycle)))
    .orderBy(asc(balls.seq));
  const summary = buildMatchSummary(
    updated,
    allBallRows.map(mapBallRow),
    getActiveViewerCount(matchId),
  );
  broadcastToMatch(matchId, 'match:update', { match: summary });
  return summary;
}

export async function getMatchDetailById(matchId: string) {
  const [matchRow] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!matchRow) return null;

  const allBallRows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.cycle, matchRow.cycle)))
    .orderBy(asc(balls.seq));
  const allBalls = allBallRows.map(mapBallRow);
  const currentCycleBalls = allBalls.filter((ball) => ball.cycle === matchRow.cycle);
  const detail = computeMatchDetail(matchRow, currentCycleBalls, getActiveViewerCount(matchId));
  return { detail, allBalls: currentCycleBalls };
}

let isSimulatorTicking = false;

export function ensureDemoLoopRunning(): void {
  if (demoTimer) return;
  demoTimer = setInterval(async () => {
    if (isSimulatorTicking) return;
    isSimulatorTicking = true;
    try {
      const activeMatches = await db
        .select({ id: matches.id })
        .from(matches)
        .where(eq(matches.simulatorActive, true));
      for (const m of activeMatches) {
        await generateBall(m.id);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('Connection terminated unexpectedly')) {
        console.warn('Simulator tick skipped while database connection resets.');
      } else {
        console.error('Simulator tick error:', message);
      }
    } finally {
      isSimulatorTicking = false;
    }
  }, 2500);
}

export async function ensureSeeded(): Promise<void> {
  if (seededOnce) return;
  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    const existing = await db.select({ id: matches.id }).from(matches).where(eq(matches.id, 'demo')).limit(1);
    if (!existing[0]) {
      const indSquad = getSquad('India');
      const ausSquad = getSquad('Australia');
      const engSquad = getSquad('England');
      const saSquad = getSquad('South Africa');
      const nzSquad = getSquad('New Zealand');
      const pakSquad = getSquad('Pakistan');

      await db
        .insert(matches)
        .values([
          {
            id: 'demo',
            title: 'India vs Australia',
            series: 'Border-Gavaskar T20 Series · 3rd Match',
            format: 'T20',
            venue: 'M. Chinnaswamy Stadium, Bengaluru',
            teamA: 'India',
            teamAShort: 'IND',
            teamB: 'Australia',
            teamBShort: 'AUS',
            status: 'live',
            currentInnings: 1,
            totalOvers: 20,
            battingTeam: 'India',
            bowlingTeam: 'Australia',
            runs: 0,
            wickets: 0,
            legalBalls: 0,
            lastSeq: 0,
            striker: indSquad.batters[0],
            nonStriker: indSquad.batters[1],
            bowler: ausSquad.bowlers[0],
            simulatorActive: true,
            bannerImage: '/src/assets/images/hero_cricket_stadium_1797837632613.jpg',
          },
          {
            id: 'eng-sa-t20',
            title: 'England vs South Africa',
            series: 'Champions T20 Trophy · Group A',
            format: 'T20',
            venue: "Lord's Cricket Ground, London",
            teamA: 'England',
            teamAShort: 'ENG',
            teamB: 'South Africa',
            teamBShort: 'SA',
            status: 'live',
            currentInnings: 1,
            totalOvers: 20,
            battingTeam: 'England',
            bowlingTeam: 'South Africa',
            runs: 0,
            wickets: 0,
            legalBalls: 0,
            lastSeq: 0,
            striker: engSquad.batters[0],
            nonStriker: engSquad.batters[1],
            bowler: saSquad.bowlers[0],
            simulatorActive: false,
            bannerImage: '/src/assets/images/pitch_match_closeup_1797837632856.jpg',
          },
          {
            id: 'nz-pak-odi',
            title: 'New Zealand vs Pakistan',
            series: 'Pacific Tri-Nation Series · 1st ODI',
            format: 'ODI',
            venue: 'Eden Park, Auckland',
            teamA: 'New Zealand',
            teamAShort: 'NZ',
            teamB: 'Pakistan',
            teamBShort: 'PAK',
            status: 'upcoming',
            currentInnings: 1,
            totalOvers: 50,
            battingTeam: 'New Zealand',
            bowlingTeam: 'Pakistan',
            runs: 0,
            wickets: 0,
            legalBalls: 0,
            lastSeq: 0,
            striker: nzSquad.batters[0],
            nonStriker: nzSquad.batters[1],
            bowler: pakSquad.bowlers[0],
            simulatorActive: false,
            bannerImage: '/src/assets/images/match_crowd_atmosphere_1797837633738.jpg',
          },
        ])
        .onConflictDoNothing();

      // Seed opening 2 overs for `demo` and 1 over for `eng-sa-t20` so scoreboards are live immediately.
      const demoOpening: CustomBallInput[] = [
        { runsOffBat: 4 },
        { runsOffBat: 0 },
        { runsOffBat: 1 },
        { runsOffBat: 6 },
        { extraType: 'wide', extras: 1 },
        { runsOffBat: 2 },
        { runsOffBat: 1 },
        { runsOffBat: 0 },
        { isWicket: true, wicketType: 'caught' },
        { runsOffBat: 4 },
        { runsOffBat: 1 },
        { runsOffBat: 2 },
        { runsOffBat: 0 },
      ];
      for (const ball of demoOpening) {
        await generateBall('demo', ball, { skipAi: true, silent: true });
      }

      const engOpening: CustomBallInput[] = [
        { runsOffBat: 1 },
        { runsOffBat: 4 },
        { runsOffBat: 0 },
        { runsOffBat: 2 },
        { runsOffBat: 6 },
        { runsOffBat: 1 },
      ];
      for (const ball of engOpening) {
        await generateBall('eng-sa-t20', ball, { skipAi: true, silent: true });
      }
    }

    seededOnce = true;
    ensureDemoLoopRunning();
  })().finally(() => {
    seedingPromise = null;
  });

  return seedingPromise;
}
