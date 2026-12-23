import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { and, asc, count, desc, eq, gt } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import { balls, chatMessages, matches, predictions, users } from './src/db/schema.ts';
import {
  hashPassword,
  isAdminClaimAvailable,
  isConfiguredAdminEmail,
  signJwt,
  toAuthUser,
  verifyPassword,
} from './src/lib/auth.ts';
import { optionalAuth, requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { askTheMatch, moderateChatMessage } from './src/lib/gemini.ts';
import { buildAiMatchContext, buildMatchSummary } from './src/lib/cricket.ts';
import { getMatchLeaderboard } from './src/lib/leaderboard.ts';
import {
  attachWebSocketServer,
  broadcastToMatch,
  getActiveViewerCount,
  mapBallRow,
  mapChatRow,
} from './src/lib/realtime.ts';
import {
  ensureDemoLoopRunning,
  ensureSeeded,
  generateBall,
  getMatchDetailById,
  resetMatch,
  setSimulatorState,
} from './src/lib/simulator.ts';

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Sliding-window rate limiter for fan chat: max 5 messages per 10 seconds per user.
const chatRateBuckets = new Map<number, number[]>();
const CHAT_MAX_MESSAGES = 5;
const CHAT_WINDOW_MS = 10_000;

function checkChatRateLimit(userId: number): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const prev = (chatRateBuckets.get(userId) || []).filter((ts) => now - ts < CHAT_WINDOW_MS);
  if (prev.length >= CHAT_MAX_MESSAGES) {
    const oldest = prev[0];
    const retryAfterMs = Math.max(250, CHAT_WINDOW_MS - (now - oldest));
    chatRateBuckets.set(userId, prev);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }
  prev.push(now);
  chatRateBuckets.set(userId, prev);
  return { allowed: true, retryAfterSeconds: 0 };
}

// Validation schemas
const signupSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  password: z.string().min(1, 'Password is required.').max(128),
});

const claimAdminSchema = z.object({
  email: z.string().trim().email().max(200),
  displayName: z.string().trim().min(2).max(60).default('Match Admin'),
  password: z.string().min(8, 'Admin password must be at least 8 characters.').max(128),
});

const predictionSchema = z.object({
  bucket: z.enum(['0-5', '6-10', '11+']),
  innings: z.number().int().min(1),
  over: z.number().int().min(0),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(400, 'Message is too long.'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please ask a cricket question.').max(400),
});

const simulateSchema = z.object({
  action: z.enum(['start', 'stop', 'ball', 'reset']).default('ball'),
  event: z
    .object({
      runsOffBat: z.number().int().min(0).max(6).optional(),
      extraType: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']).optional(),
      extras: z.number().int().min(0).max(5).optional(),
      isWicket: z.boolean().optional(),
      wicketType: z.enum(['bowled', 'caught', 'lbw', 'runout', 'stumped']).optional(),
    })
    .optional(),
});

// 1. Health endpoint (no eager DB probe)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// 2. Authentication endpoints
app.post('/api/auth/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup input.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing[0]) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(parsed.data.password);
    const uid = `local:${crypto.randomUUID()}`;

    // Public signup always assigns 'fan' role.
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: parsed.data.name,
        passwordHash,
        role: 'fan',
        points: 0,
      })
      .returning();

    const authUser = toAuthUser(created);
    const token = signJwt(authUser);
    res.status(201).json({ token, user: authUser });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login credentials.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const envAdminPassword = process.env['ADMIN_PASSWORD']?.trim();
    const [userRow] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    // Support ADMIN_PASSWORD env override when configured.
    if (envAdminPassword && isConfiguredAdminEmail(email)) {
      const providedBuf = Buffer.from(parsed.data.password);
      const expectedBuf = Buffer.from(envAdminPassword);
      const matches =
        providedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(providedBuf, expectedBuf);
      if (matches) {
        let adminRow = userRow;
        if (!adminRow) {
          const [inserted] = await db
            .insert(users)
            .values({
              uid: `local:${crypto.randomUUID()}`,
              email,
              displayName: 'Match Admin',
              passwordHash: hashPassword(envAdminPassword),
              role: 'admin',
              points: 0,
            })
            .returning();
          adminRow = inserted;
        } else if (adminRow.role !== 'admin') {
          const [updated] = await db
            .update(users)
            .set({ role: 'admin' })
            .where(eq(users.id, adminRow.id))
            .returning();
          adminRow = updated;
        }
        const authUser = toAuthUser(adminRow);
        res.json({ token: signJwt(authUser), user: authUser });
        return;
      }
    }

    if (!userRow || !userRow.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!verifyPassword(parsed.data.password, userRow.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const authUser = toAuthUser(userRow);
    res.json({ token: signJwt(authUser), user: authUser });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

// One-time admin password setup route (locked once claimed or when ADMIN_PASSWORD env var is set).
app.post('/api/auth/claim-admin', async (req, res) => {
  const parsed = claimAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin setup input.' });
    return;
  }

  try {
    const available = await isAdminClaimAvailable();
    if (!available) {
      res.status(403).json({ error: 'Administrator credentials are already configured.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const passwordHash = hashPassword(parsed.data.password);

    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    let adminRow;
    if (existing) {
      const [updated] = await db
        .update(users)
        .set({ role: 'admin', passwordHash, displayName: parsed.data.displayName })
        .where(eq(users.id, existing.id))
        .returning();
      adminRow = updated;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          email,
          displayName: parsed.data.displayName,
          passwordHash,
          role: 'admin',
          points: 0,
        })
        .returning();
      adminRow = inserted;
    }

    const authUser = toAuthUser(adminRow);
    res.status(201).json({ token: signJwt(authUser), user: authUser });
  } catch (error) {
    console.error('Admin claim error:', error);
    res.status(500).json({ error: 'Unable to configure administrator account.' });
  }
});

app.get('/api/auth/status', async (_req, res) => {
  try {
    const adminClaimAvailable = await isAdminClaimAvailable();
    res.json({ adminClaimAvailable });
  } catch {
    res.json({ adminClaimAvailable: false });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

// 3. Matches & Live Scoreboard endpoints
app.get('/api/matches', async (_req, res) => {
  try {
    await ensureSeeded();
    const matchRows = await db.select().from(matches).orderBy(asc(matches.createdAt));
    const allBallsRows = await db.select().from(balls).orderBy(asc(balls.seq));

    const ballsByMatch = new Map<string, ReturnType<typeof mapBallRow>[]>();
    for (const b of allBallsRows) {
      const list = ballsByMatch.get(b.matchId) || [];
      list.push(mapBallRow(b));
      ballsByMatch.set(b.matchId, list);
    }

    const summaries = matchRows.map((m) =>
      buildMatchSummary(m, ballsByMatch.get(m.id) || [], getActiveViewerCount(m.id)),
    );

    // Ensure demo loop runs whenever matches are fetched.
    ensureDemoLoopRunning();

    res.json({ matches: summaries });
  } catch (error) {
    console.error('Failed to fetch matches:', error);
    res.status(500).json({ error: 'Unable to load live matches right now.' });
  }
});

app.get('/api/matches/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const result = await getMatchDetailById(matchId);
    if (!result) {
      res.status(404).json({ error: `Match "${matchId}" not found.` });
      return;
    }

    let myPredictions: typeof predictions.$inferSelect[] = [];
    if (req.authUser) {
      myPredictions = await db
        .select()
        .from(predictions)
        .where(
          and(eq(predictions.matchId, matchId), eq(predictions.userId, req.authUser.id)),
        )
        .orderBy(desc(predictions.overNumber));
    }

    res.json({
      match: result.detail,
      balls: result.allBalls.slice(-40),
      myPredictions: myPredictions.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Failed to fetch match details:', error);
    res.status(500).json({ error: 'Unable to load match details.' });
  }
});

// 4. Missed-ball replay endpoint (exact path required)
app.get('/api/matches/:id/balls', async (req, res) => {
  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const [matchRow] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!matchRow) {
      res.status(404).json({ error: `Match "${matchId}" not found.` });
      return;
    }

    const rawSince = Number(req.query['since'] ?? 0);
    const since = Number.isInteger(rawSince) && rawSince >= 0 ? rawSince : 0;

    const rows = await db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), gt(balls.seq, since)))
      .orderBy(asc(balls.seq));

    res.json({ balls: rows.map(mapBallRow) });
  } catch (error) {
    console.error('Failed to fetch balls:', error);
    res.status(500).json({ error: 'Unable to load ball-by-ball feed.' });
  }
});

// 5. Predictions endpoints
app.get('/api/matches/:id/predictions/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const matchId = req.params['id'];
    const rows = await db
      .select()
      .from(predictions)
      .where(and(eq(predictions.matchId, matchId), eq(predictions.userId, req.authUser!.id)))
      .orderBy(desc(predictions.innings), desc(predictions.overNumber));

    res.json({
      predictions: rows.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Failed to fetch user predictions:', error);
    res.status(500).json({ error: 'Unable to load your predictions.' });
  }
});

app.post('/api/matches/:id/predictions', requireAuth, async (req: AuthRequest, res) => {
  const parsed = predictionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid prediction.' });
    return;
  }

  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const [matchRow] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!matchRow) {
      res.status(404).json({ error: `Match "${matchId}" not found.` });
      return;
    }
    if (matchRow.status === 'completed') {
      res.status(400).json({ error: 'Match is completed. Predictions are closed.' });
      return;
    }

    if (parsed.data.innings !== matchRow.currentInnings) {
      res.status(409).json({ error: 'Predictions are only open for the current innings.' });
      return;
    }

    const currentOver = Math.floor(matchRow.legalBalls / 6);
    const [currentOverBall] = await db
      .select({ id: balls.id })
      .from(balls)
      .where(
        and(
          eq(balls.matchId, matchId),
          eq(balls.cycle, matchRow.cycle),
          eq(balls.innings, matchRow.currentInnings),
          eq(balls.overNumber, currentOver),
        ),
      )
      .limit(1);
    const nextOver = currentOverBall ? currentOver + 1 : currentOver;
    if (nextOver >= matchRow.totalOvers) {
      res.status(400).json({ error: 'No upcoming overs left to predict in this innings.' });
      return;
    }

    const targetOver = parsed.data.over;
    if (targetOver < nextOver) {
      res.status(409).json({
        error: `Over ${targetOver + 1} has already started and predictions are locked.`,
      });
      return;
    }
    if (targetOver > nextOver) {
      res.status(400).json({
        error: `You can only predict the immediate next over (Over ${nextOver + 1}).`,
      });
      return;
    }

    const existing = await db
      .select({ id: predictions.id })
      .from(predictions)
      .where(
        and(
          eq(predictions.matchId, matchId),
          eq(predictions.userId, req.authUser!.id),
          eq(predictions.cycle, matchRow.cycle),
          eq(predictions.innings, matchRow.currentInnings),
          eq(predictions.overNumber, targetOver),
        ),
      )
      .limit(1);

    if (existing[0]) {
      res.status(409).json({
        error: `You have already submitted a prediction for Over ${targetOver + 1}.`,
      });
      return;
    }

    const [created] = await db
      .insert(predictions)
      .values({
        matchId,
        userId: req.authUser!.id,
        cycle: matchRow.cycle,
        innings: matchRow.currentInnings,
        overNumber: targetOver,
        bucket: parsed.data.bucket,
        status: 'pending',
      })
      .returning();

    res.status(201).json({
      prediction: {
        ...created,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      res.status(409).json({ error: 'You have already submitted a prediction for this over.' });
      return;
    }
    console.error('Failed to submit prediction:', error);
    res.status(500).json({ error: 'Unable to save prediction.' });
  }
});

// 6. Leaderboard endpoint (strictly computed from PostgreSQL)
app.get('/api/matches/:id/leaderboard', async (req, res) => {
  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const leaderboard = await getMatchLeaderboard(matchId);
    res.json({ matchId, leaderboard });
  } catch (error) {
    console.error('Leaderboard API error:', error);
    res.status(500).json({ error: 'Unable to load leaderboard.' });
  }
});

// 7. Fan Chat endpoints (rate-limited + Gemini AI moderated)
app.get('/api/matches/:id/chat', async (req, res) => {
  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const rows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.matchId, matchId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(80);
    res.json({ messages: rows.reverse().map(mapChatRow) });
  } catch (error) {
    console.error('Failed to fetch chat messages:', error);
    res.status(500).json({ error: 'Unable to load chat messages.' });
  }
});

app.post('/api/matches/:id/chat', requireAuth, async (req: AuthRequest, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    return;
  }

  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const [matchRow] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!matchRow) {
      res.status(404).json({ error: `Match "${matchId}" not found.` });
      return;
    }

    const rateCheck = checkChatRateLimit(req.authUser!.id);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Rate limit reached (max 5 messages per 10 seconds). Please wait ${rateCheck.retryAfterSeconds}s.`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    const moderation = await moderateChatMessage(parsed.data.text);
    if (!moderation.allowed) {
      res.status(422).json({
        error: moderation.reason || 'Message blocked by AI moderation.',
        moderated: true,
      });
      return;
    }

    const [created] = await db
      .insert(chatMessages)
      .values({
        matchId,
        userId: req.authUser!.id,
        userName: req.authUser!.displayName,
        userRole: req.authUser!.role,
        message: parsed.data.text,
      })
      .returning();

    const mapped = mapChatRow(created);
    broadcastToMatch(matchId, 'chat:new', { message: mapped });
    res.status(201).json({ message: mapped, moderatedByAi: moderation.moderatedByAi });
  } catch (error) {
    console.error('Failed to post chat message:', error);
    res.status(500).json({ error: 'Unable to send chat message.' });
  }
});

app.delete('/api/matches/:id/chat/:msgId', requireAuth, requireAdmin, async (req, res) => {
  try {
    const matchId = req.params['id'];
    const msgId = Number(req.params['msgId']);
    if (!Number.isInteger(msgId) || msgId <= 0) {
      res.status(400).json({ error: 'Invalid message ID.' });
      return;
    }
    const deleted = await db
      .delete(chatMessages)
      .where(and(eq(chatMessages.id, msgId), eq(chatMessages.matchId, matchId)))
      .returning();
    if (!deleted[0]) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    broadcastToMatch(matchId, 'chat:deleted', { id: msgId });
    res.json({ deleted: true, id: msgId });
  } catch (error) {
    console.error('Delete chat message error:', error);
    res.status(500).json({ error: 'Unable to delete message.' });
  }
});

// 8. Ask the Match (Gemini API strictly grounded in PostgreSQL data)
app.post('/api/matches/:id/ask', async (req, res) => {
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid question.' });
    return;
  }

  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const data = await getMatchDetailById(matchId);
    if (!data) {
      res.status(404).json({ error: `Match "${matchId}" not found.` });
      return;
    }

    const context = buildAiMatchContext(data.detail, data.allBalls);
    const answer = await askTheMatch(parsed.data.question, context);

    res.json({
      matchId,
      question: parsed.data.question,
      answer,
      snapshot: {
        score: `${data.detail.runs}/${data.detail.wickets}`,
        overs: data.detail.overs,
        runRate: data.detail.runRate,
        ballsAnalyzed: data.allBalls.length,
      },
    });
  } catch (error) {
    console.error('Ask the Match error:', error);
    const message = error instanceof Error ? error.message : 'Unable to answer right now.';
    res.status(500).json({ error: message });
  }
});

// 9. Admin-only simulation endpoint
app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  const parsed = simulateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid simulation command.' });
    return;
  }

  try {
    await ensureSeeded();
    const matchId = req.params['id'];
    const [exists] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!exists) {
      res.status(404).json({ error: `Match "${matchId}" not found.` });
      return;
    }

    if (parsed.data.action === 'start') {
      const match = await setSimulatorState(matchId, true);
      res.json({ action: 'start', match });
      return;
    }

    if (parsed.data.action === 'stop') {
      const match = await setSimulatorState(matchId, false);
      res.json({ action: 'stop', match });
      return;
    }

    if (parsed.data.action === 'reset') {
      await resetMatch(matchId, false);
      const updated = await getMatchDetailById(matchId);
      res.json({ action: 'reset', match: updated?.detail });
      return;
    }

    const ball = await generateBall(matchId, parsed.data.event);
    const updated = await getMatchDetailById(matchId);
    res.json({ action: 'ball', ball, match: updated?.detail });
  } catch (error) {
    console.error('Admin simulate error:', error);
    res.status(500).json({ error: 'Simulation command failed.' });
  }
});

// 10. Admin overview dashboard endpoint
app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await ensureSeeded();
    const [userRows, matchRows, chatRows, ballCountRow, predCountRow, msgCountRow] =
      await Promise.all([
        db
          .select({
            id: users.id,
            email: users.email,
            displayName: users.displayName,
            role: users.role,
            points: users.points,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.points), desc(users.createdAt)),
        db.select().from(matches).orderBy(asc(matches.createdAt)),
        db
          .select()
          .from(chatMessages)
          .orderBy(desc(chatMessages.createdAt))
          .limit(40),
        db.select({ value: count() }).from(balls),
        db.select({ value: count() }).from(predictions),
        db.select({ value: count() }).from(chatMessages),
      ]);

    res.json({
      users: userRows.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
      matches: matchRows.map((m) => ({
        id: m.id,
        title: m.title,
        status: m.status,
        simulatorActive: m.simulatorActive,
        runs: m.runs,
        wickets: m.wickets,
        overs: `${Math.floor(m.legalBalls / 6)}.${m.legalBalls % 6}`,
        lastSeq: m.lastSeq,
        activeViewers: getActiveViewerCount(m.id),
      })),
      recentChat: chatRows.map(mapChatRow),
      stats: {
        totalUsers: userRows.length,
        totalBalls: Number(ballCountRow[0]?.value ?? 0),
        totalPredictions: Number(predCountRow[0]?.value ?? 0),
        totalMessages: Number(msgCountRow[0]?.value ?? 0),
      },
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Unable to load admin overview.' });
  }
});

// Mount Vite in development or static dist in production.
async function start() {
  await ensureSeeded();
  const [demoMatch] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, 'demo'))
    .limit(1);
  if (demoMatch?.status === 'completed') {
    await resetMatch('demo', true);
  } else {
    await setSimulatorState('demo', true);
  }
  const server = http.createServer(app);
  attachWebSocketServer(server);

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const srcAssets = path.resolve(distDir, 'src/assets');
    if (fs.existsSync(srcAssets)) {
      app.use('/src/assets', express.static(srcAssets));
    }
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Krikbuzz Live server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((error) => {
  console.error('Fatal server startup error:', error);
  process.exit(1);
});
