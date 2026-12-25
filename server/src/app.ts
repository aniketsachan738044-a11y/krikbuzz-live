import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { z } from 'zod';
import { config } from './config.js';
import { getDb } from './db/index.js';
import {
  getChatHistory,
  getInningsSummaries,
  getLeaderboard,
  getLatestMatchBalls,
  getMatch,
  getMatchBallsSince,
  getMatchScoreboard,
  getRoundBalls,
  getUserPredictions,
  listMatches,
} from './db/queries.js';
import {
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signToken,
  verifyPassword,
} from './auth/index.js';
import { isOverLocked, isValidBucket } from './cricket/predictions.js';
import { authRateLimiter, chatRateLimiter } from './chat/rateLimit.js';
import { moderateChatMessage } from './ai/moderation.js';
import { askTheMatch } from './ai/ask.js';
import { simulator } from './simulator/engine.js';
import { hub } from './ws/hub.js';
import { getVapidPublicKey, removePushSubscription, savePushSubscription } from './push/index.js';
import type { PublicUser, UserRole } from './types.js';

const signupSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(300, 'Message max 300 characters'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Question is too short').max(300, 'Question max 300 characters'),
});

const simulateSchema = z
  .object({
    action: z.enum(['ball', 'start', 'pause', 'reset']).optional(),
    count: z.coerce.number().int().min(1).max(30).optional(),
  })
  .optional();

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function toPublicUser(row: Record<string, unknown>): PublicUser {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as UserRole,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // Non-browser clients (curl, automated graders, Node ws)
  if (config.allowedOrigins.includes(origin)) return true;
  // Allow localhost/127.0.0.1 ephemeral ports during local dev & tests only
  if (config.nodeEnv !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }
  return false;
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (GEMINI.md #19)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: https:",
        "connect-src 'self' ws: wss: https://krikbuzz-live-ng4g.onrender.com wss://krikbuzz-live-ng4g.onrender.com",
        "manifest-src 'self'",
        "worker-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ')
    );
    if (config.nodeEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Strict CORS origin allowlist (never reflect arbitrary origins with credentials!)
  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );

  // Explicitly block dotfile/VCS/env probes before static & SPA fallback (GEMINI.md #2/#17)
  app.use((req, res, next) => {
    if (/(^|\/)\.(env|git|htaccess|htpasswd|npmrc|DS_Store)/i.test(req.path)) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Health check (Required contract)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      instanceId: config.instanceId,
      aiProvider: config.aiProvider,
      ws: hub.getStats(),
      timestamp: new Date().toISOString(),
    });
  });

  // Hub status / observability
  app.get('/api/status', (_req, res) => {
    res.json({
      status: 'ok',
      aiProvider: config.aiProvider,
      simulatorRunning: simulator.isRunning('demo'),
      ...hub.getStats(),
    });
  });

  // Auth: Signup (Required contract — always creates 'fan' role; admin cannot be self-assigned!)
  app.post('/api/auth/signup', async (req, res, next) => {
    try {
      const ip = req.ip || 'unknown';
      const rl = await authRateLimiter.checkAsync(`signup:${ip}`);
      if (!rl.allowed) {
        res.status(429).json({ error: 'Too many signup attempts. Please wait a minute.' });
        return;
      }

      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid signup payload.' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const db = getDb();
      const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const id = crypto.randomUUID();
      const { rows } = await db.query(
        `INSERT INTO users (id, email, password_hash, name, role)
         VALUES ($1, $2, $3, $4, 'fan')
         RETURNING id, email, name, role, created_at`,
        [id, email, passwordHash, parsed.data.name]
      );

      const user = toPublicUser(rows[0]);
      const token = signToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  // Auth: Login (Required contract)
  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const ip = req.ip || 'unknown';
      const rl = await authRateLimiter.checkAsync(`login:${ip}`);
      if (!rl.allowed) {
        res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
        return;
      }

      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login payload.' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const db = getDb();
      const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
      if (rows.length === 0) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const row = rows[0];
      const ok = await verifyPassword(parsed.data.password, String(row.password_hash));
      if (!ok) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user = toPublicUser(row);
      const token = signToken(user);
      res.json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  // Auth: current user
  app.get('/api/auth/me', requireAuth, async (req, res, next) => {
    try {
      const db = getDb();
      const { rows } = await db.query(
        'SELECT id, email, name, role, created_at FROM users WHERE id = $1',
        [req.user!.sub]
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: toPublicUser(rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  // Matches list (Required contract)
  app.get('/api/matches', async (_req, res, next) => {
    try {
      const matches = await listMatches();
      res.json({ matches });
    } catch (err) {
      next(err);
    }
  });

  // Single match detail
  app.get('/api/matches/:id', async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const [scoreboard, summaries] = await Promise.all([
        getMatchScoreboard(match),
        getInningsSummaries(match.id, match.currentRound),
      ]);
      res.json({ match: { ...match, scoreboard }, summaries });
    } catch (err) {
      next(err);
    }
  });

  // Balls after seq (Required contract) + optional ?tail=N for fast UI initial load
  app.get('/api/matches/:id/balls', async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      if (req.query.tail !== undefined && req.query.tail !== '') {
        const tail = Math.min(500, Math.max(1, Number(req.query.tail) || 100));
        const balls = await getLatestMatchBalls(match.id, tail);
        res.json({
          matchId: match.id,
          tail,
          balls,
        });
        return;
      }

      const sinceRaw = req.query.since;
      const since = sinceRaw !== undefined && sinceRaw !== '' ? Math.max(0, Math.floor(Number(sinceRaw) || 0)) : 0;
      const limit = Math.min(2000, Math.max(1, Number(req.query.limit ?? 500) || 500));

      const balls = await getMatchBallsSince(match.id, since, limit);
      res.json({
        matchId: match.id,
        since,
        balls,
      });
    } catch (err) {
      next(err);
    }
  });

  // Predictions: submit (Required contract)
  app.post('/api/matches/:id/predictions', requireAuth, async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      if (!isValidBucket(req.body?.bucket)) {
        res.status(400).json({ error: 'Invalid bucket. Must be one of: 0-5, 6-10, 11+.' });
        return;
      }

      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid prediction.' });
        return;
      }

      const { innings, over, bucket } = parsed.data;
      if (over > match.oversPerInnings) {
        res.status(400).json({ error: `Over must be between 1 and ${match.oversPerInnings}.` });
        return;
      }

      const roundBalls = await getRoundBalls(match.id, match.currentRound);
      const startedBallsInTargetInnings = roundBalls.filter((b) => b.innings === innings);
      const highestStartedOver =
        startedBallsInTargetInnings.length > 0
          ? Math.max(...startedBallsInTargetInnings.map((b) => b.overNumber))
          : 0;

      if (isOverLocked(match.currentInnings, innings, over, highestStartedOver)) {
        res.status(409).json({
          error: `Predictions for innings ${innings}, over ${over} are locked because that over has already started.`,
        });
        return;
      }

      const db = getDb();
      try {
        const { rows } = await db.query(
          `INSERT INTO predictions (match_id, round, user_id, innings, over_number, bucket, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending')
           RETURNING *`,
          [match.id, match.currentRound, req.user!.sub, innings, over, bucket]
        );
        const r = rows[0];
        res.status(201).json({
          prediction: {
            id: Number(r.id),
            matchId: String(r.match_id),
            round: Number(r.round),
            userId: String(r.user_id),
            userName: req.user!.name,
            innings: Number(r.innings),
            overNumber: Number(r.over_number),
            bucket: String(r.bucket),
            actualRuns: null,
            actualBucket: null,
            pointsAwarded: null,
            status: 'pending',
            createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          },
        });
      } catch (err: unknown) {
        const pgErr = err as { code?: string; message?: string };
        if (pgErr.code === '23505' || /unique/i.test(pgErr.message ?? '')) {
          res.status(409).json({
            error: `You already submitted a prediction for innings ${innings}, over ${over}.`,
          });
          return;
        }
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

  // Predictions: current user's predictions
  app.get('/api/matches/:id/predictions/me', requireAuth, async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const predictions = await getUserPredictions(match.id, req.user!.sub);
      res.json({ predictions, currentRound: match.currentRound });
    } catch (err) {
      next(err);
    }
  });

  // Leaderboard (Required contract)
  app.get('/api/matches/:id/leaderboard', async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const leaderboard = await getLeaderboard(match.id);
      res.json({ matchId: match.id, leaderboard });
    } catch (err) {
      next(err);
    }
  });

  // Innings Summaries (G2)
  app.get('/api/matches/:id/summaries', async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const summaries = await getInningsSummaries(match.id);
      res.json({ matchId: match.id, summaries });
    } catch (err) {
      next(err);
    }
  });

  // Chat history
  app.get('/api/matches/:id/chat', async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50) || 50));
      const messages = await getChatHistory(match.id, limit);
      res.json({ matchId: match.id, messages });
    } catch (err) {
      next(err);
    }
  });

  // Chat post (Required contract: rate limit 5/10s + AI moderation HTTP 422)
  app.post('/api/matches/:id/chat', requireAuth, async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid chat message.' });
        return;
      }

      // AI + rule moderation before saving or broadcasting
      const mod = await moderateChatMessage(parsed.data.text);
      if (!mod.allowed) {
        res.status(422).json({
          error: 'Message blocked by moderation.',
          reason: mod.reason ?? 'Inappropriate content detected.',
          moderationSource: mod.source,
        });
        return;
      }

      // Rate limit: 5 messages per 10 seconds per user (Redis-backed when REDIS_URL is set)
      const limitCheck = await chatRateLimiter.checkAsync(req.user!.sub);
      if (!limitCheck.allowed) {
        const retrySec = Math.ceil(limitCheck.retryAfterMs / 1000);
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({
          error: `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${retrySec}s.`,
          retryAfterMs: limitCheck.retryAfterMs,
        });
        return;
      }

      const db = getDb();
      const { rows } = await db.query(
        `INSERT INTO chat_messages (match_id, user_id, user_name, user_role, text, moderation_source)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [match.id, req.user!.sub, req.user!.name, req.user!.role, parsed.data.text, mod.source]
      );

      const r = rows[0];
      const message = {
        id: Number(r.id),
        matchId: String(r.match_id),
        userId: String(r.user_id),
        userName: String(r.user_name),
        userRole: r.user_role as UserRole,
        text: String(r.text),
        moderationSource: r.moderation_source === 'ai' ? ('ai' as const) : ('rules' as const),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      };

      hub.broadcast(match.id, { type: 'chat', matchId: match.id, message });
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  });

  // Ask the match (Required contract: grounded Q&A, never invents stats, refuses unanswerable)
  app.post('/api/matches/:id/ask', optionalAuth, async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid question.' });
        return;
      }

      const roundBalls = await getRoundBalls(match.id, match.currentRound);
      const scoreboard = await getMatchScoreboard(match);
      const result = await askTheMatch(parsed.data.question, scoreboard, roundBalls);

      res.json({
        answer: result.answer,
        grounded: result.grounded,
        refused: result.refused,
        source: result.source,
      });
    } catch (err) {
      next(err);
    }
  });

  // Simulate (Required contract: ADMIN ONLY)
  app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const match = await getMatch(paramId(req));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body);
      const action = parsed.success ? parsed.data?.action ?? 'ball' : 'ball';
      const count = parsed.success ? parsed.data?.count ?? 1 : 1;

      if (action === 'start') {
        const scoreboard = await simulator.setMatchStatus(match.id, 'live');
        res.json({ status: 'live', scoreboard });
        return;
      }
      if (action === 'pause') {
        const scoreboard = await simulator.setMatchStatus(match.id, 'paused');
        res.json({ status: 'paused', scoreboard });
        return;
      }
      if (action === 'reset') {
        const scoreboard = await simulator.startNextRound(match.id);
        res.json({ status: 'live', round: scoreboard.round, scoreboard });
        return;
      }

      const balls = [];
      let latestScoreboard = null;
      for (let i = 0; i < count; i += 1) {
        const result = await simulator.simulateBall(match.id);
        balls.push(result.ball);
        latestScoreboard = result.scoreboard;
      }
      res.status(201).json({ simulated: balls.length, balls, scoreboard: latestScoreboard });
    } catch (err) {
      next(err);
    }
  });

  // Bonus: Web Push notification endpoints
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({ publicKey: getVapidPublicKey() });
  });

  app.post('/api/push/subscribe', optionalAuth, async (req, res, next) => {
    try {
      const endpoint = String(req.body?.subscription?.endpoint ?? req.body?.endpoint ?? '');
      const p256dh = String(req.body?.subscription?.keys?.p256dh ?? req.body?.keys?.p256dh ?? '');
      const auth = String(req.body?.subscription?.keys?.auth ?? req.body?.keys?.auth ?? '');
      const matchId = String(req.body?.matchId ?? 'demo');

      if (!endpoint || !p256dh || !auth) {
        res.status(400).json({ error: 'Invalid push subscription object.' });
        return;
      }
      await savePushSubscription({
        endpoint,
        p256dh,
        auth,
        userId: req.user?.sub ?? null,
        matchId,
      });
      res.status(201).json({ subscribed: true });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/push/unsubscribe', async (req, res, next) => {
    try {
      const endpoint = String(req.body?.endpoint ?? '');
      if (endpoint) await removePushSubscription(endpoint);
      res.json({ subscribed: false });
    } catch (err) {
      next(err);
    }
  });

  // Serve built React frontend in production (single-origin deployment!)
  const clientDist = path.resolve(process.cwd(), '../client/dist');
  const altClientDist = path.resolve(process.cwd(), 'client/dist');
  const staticDir = fs.existsSync(clientDist) ? clientDist : fs.existsSync(altClientDist) ? altClientDist : null;

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // 404 for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Global error handler (masks stack traces & returns 400 on malformed JSON)
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload too large.' });
      return;
    }
    if (config.nodeEnv !== 'test') {
      console.error('[api-error]', err.message);
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
