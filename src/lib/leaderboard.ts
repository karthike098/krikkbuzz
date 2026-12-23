import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { predictions, users } from '../db/schema.ts';
import type { LeaderboardEntry } from '../shared/types.ts';

export async function getMatchLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  try {
    const [allUsers, matchPreds] = await Promise.all([
      db
        .select({
          id: users.id,
          displayName: users.displayName,
          role: users.role,
          points: users.points,
        })
        .from(users)
        .orderBy(desc(users.points)),
      db
        .select({
          userId: predictions.userId,
          pointsAwarded: predictions.pointsAwarded,
          status: predictions.status,
        })
        .from(predictions)
        .where(eq(predictions.matchId, matchId)),
    ]);

    const agg = new Map<
      number,
      { matchPoints: number; predictionsCount: number; exactHits: number; adjacentHits: number }
    >();

    for (const p of matchPreds) {
      const current = agg.get(p.userId) || {
        matchPoints: 0,
        predictionsCount: 0,
        exactHits: 0,
        adjacentHits: 0,
      };
      current.predictionsCount += 1;
      if (p.status === 'scored') {
        const pts = p.pointsAwarded ?? 0;
        current.matchPoints += pts;
        if (pts === 10) current.exactHits += 1;
        else if (pts === 3) current.adjacentHits += 1;
      }
      agg.set(p.userId, current);
    }

    const entries: LeaderboardEntry[] = allUsers.map((u) => {
      const stats = agg.get(u.id) || {
        matchPoints: 0,
        predictionsCount: 0,
        exactHits: 0,
        adjacentHits: 0,
      };
      return {
        rank: 0,
        userId: u.id,
        displayName: u.displayName,
        role: u.role === 'admin' ? 'admin' : 'fan',
        matchPoints: stats.matchPoints,
        totalPoints: u.points,
        predictionsCount: stats.predictionsCount,
        exactHits: stats.exactHits,
        adjacentHits: stats.adjacentHits,
      };
    });

    entries.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.matchPoints !== a.matchPoints) return b.matchPoints - a.matchPoints;
      if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
      return a.displayName.localeCompare(b.displayName);
    });

    return entries.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  } catch (error) {
    console.error('Failed to compute leaderboard:', error);
    throw new Error('Unable to load leaderboard right now.', { cause: error });
  }
}

export async function addUserPoints(userId: number, delta: number): Promise<void> {
  if (delta === 0) return;
  await db
    .update(users)
    .set({ points: sql`${users.points} + ${delta}` })
    .where(eq(users.id, userId));
}
