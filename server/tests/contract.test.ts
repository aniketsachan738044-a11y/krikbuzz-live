import http from 'node:http';
import request from 'supertest';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initDb, setDbForTests, type DbClient } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { hub } from '../src/ws/hub.js';
import { simulator } from '../src/simulator/engine.js';
import { chatRateLimiter } from '../src/chat/rateLimit.js';
import { config } from '../src/config.js';

let db: DbClient;
let server: http.Server;
let baseUrl: string;
let wsUrl: string;
let fanToken = '';
let adminToken = '';

beforeAll(async () => {
  db = await initDb({ memory: true });
  setDbForTests(db);
  chatRateLimiter.reset();

  const app = createApp();
  server = http.createServer(app);
  await hub.attach(server, '');

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
});

afterAll(async () => {
  simulator.stopAll();
  await hub.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();
  setDbForTests(null);
});

describe('Required API & WebSocket contract', () => {
  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await request(baseUrl).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('signup & login work and roles are enforced server-side (M1)', async () => {
    const signup = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'alice@test.com', password: 'Password123', name: 'Alice', role: 'admin' })
      .expect(201);

    expect(signup.body.token).toBeTruthy();
    // Self-assigning admin must be ignored server-side!
    expect(signup.body.user.role).toBe('fan');
    fanToken = signup.body.token;

    const fanLogin = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'alice@test.com', password: 'Password123' })
      .expect(200);
    expect(fanLogin.body.token).toBeTruthy();

    const adminLogin = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    expect(adminLogin.body.user.role).toBe('admin');
    adminToken = adminLogin.body.token;

    // Fan and anonymous cannot call /simulate
    await request(baseUrl).post('/api/matches/demo/simulate').expect(401);
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(403);
  });

  it('GET /api/matches lists demo match', async () => {
    const res = await request(baseUrl).get('/api/matches').expect(200);
    expect(Array.isArray(res.body.matches)).toBe(true);
    expect(res.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);
  });

  it('predictions allow upcoming over, prevent double-prediction, lock started over, and auto-score (M4)', async () => {
    // Before over 1 starts, predict over 1
    await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' })
      .expect(201);

    // Double prediction for same over must be rejected (409)
    await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);

    // Simulate 1 ball as admin -> over 1 is now LOCKED
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 1 })
      .expect(201);

    // Second user tries to predict over 1 after it started -> locked (409)
    const bobSignup = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'bob@test.com', password: 'Password123', name: 'Bob' })
      .expect(201);
    await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${bobSignup.body.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);

    // Simulate remaining balls to finish over 1 (enough to cover possible wides/no-balls)
    for (let i = 0; i < 12; i += 1) {
      const m = await request(baseUrl).get('/api/matches/demo').expect(200);
      if (m.body.match.scoreboard.activeInnings.legalBalls >= 6) break;
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ count: 1 })
        .expect(201);
    }

    // Wait briefly for async scoring write
    await new Promise((r) => setTimeout(r, 150));

    const lbRes = await request(baseUrl).get('/api/matches/demo/leaderboard').expect(200);
    expect(Array.isArray(lbRes.body.leaderboard)).toBe(true);
    expect(lbRes.body.leaderboard[0].name).toBe('Alice');
    expect(lbRes.body.leaderboard[0].scoredPredictions).toBe(1);
    expect([0, 3, 10]).toContain(lbRes.body.leaderboard[0].points);
  });

  it('GET /api/matches/:id/balls?since=<seq> and WS reconnect replay return missed balls in strict order (M2/M3)', async () => {
    const restRes = await request(baseUrl).get('/api/matches/demo/balls?since=2').expect(200);
    const seqs = restRes.body.balls.map((b: { seq: number }) => b.seq);
    expect(seqs.length).toBeGreaterThan(0);
    expect(seqs[0]).toBe(3);
    for (let i = 1; i < seqs.length; i += 1) {
      expect(seqs[i]).toBeGreaterThan(seqs[i - 1]);
    }

    // ?tail=3 returns the latest 3 balls strictly in ascending seq order
    const tailRes = await request(baseUrl).get('/api/matches/demo/balls?tail=3').expect(200);
    expect(tailRes.body.balls.length).toBe(3);
    const tailSeqs = tailRes.body.balls.map((b: { seq: number }) => b.seq);
    expect(tailSeqs[2]).toBe(seqs[seqs.length - 1]);
    expect(tailSeqs[1]).toBe(tailSeqs[2] - 1);
    expect(tailSeqs[0]).toBe(tailSeqs[1] - 1);

    // Connect WebSocket with since=1 and verify EVERY missed ball arrives in order, then a live ball
    const receivedSeqs: number[] = [];
    let replayDone = false;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?matchId=demo&since=1`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS replay timed out'));
      }, 5000);

      ws.on('message', async (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          receivedSeqs.push(msg.seq);
          if (replayDone) {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        } else if (msg.type === 'replay_complete') {
          replayDone = true;
          // Trigger one more live ball right after replay finishes
          await request(baseUrl)
            .post('/api/matches/demo/simulate')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ count: 1 })
            .expect(201);
        }
      });
      ws.on('error', reject);
    });

    expect(receivedSeqs[0]).toBe(2);
    for (let i = 1; i < receivedSeqs.length; i += 1) {
      expect(receivedSeqs[i]).toBe(receivedSeqs[i - 1] + 1); // zero gaps, zero duplicates!
    }
  });

  it('fan chat blocks abuse (422) and enforces 5 messages / 10s rate limit (429) (M5)', async () => {
    chatRateLimiter.reset();

    // Abuse blocked with HTTP 422
    await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'you are a fucking idiot' })
      .expect(422);

    // 5 clean messages allowed
    for (let i = 1; i <= 5; i += 1) {
      await request(baseUrl)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Go team! Cheer #${i}` })
        .expect(201);
    }

    // 6th within 10s -> 429
    await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'One too many!' })
      .expect(429);
  });

  it('POST /api/matches/:id/ask answers from stored data and refuses out-of-scope questions (M6b)', async () => {
    const okRes = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' })
      .expect(200);
    expect(typeof okRes.body.answer).toBe('string');
    expect(okRes.body.refused).toBe(false);

    const refuseRes = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the ticket price for the stadium next month?' })
      .expect(200);
    expect(refuseRes.body.refused).toBe(true);

    const externalPlayerRes = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'How many runs did Virat Kohli score?' })
      .expect(200);
    expect(externalPlayerRes.body.refused).toBe(true);
  });
});
