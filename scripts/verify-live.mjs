#!/usr/bin/env node
/**
 * Live URL Contract Verifier for Krikbuzz Live
 * Usage: npm run verify:live -- https://your-deployed-url.com
 *
 * Checks every required Round 2 endpoint and WebSocket replay contract
 * against your live deployed link before submitting!
 */
import WebSocket from 'ws';

const rawTarget = process.argv[2] ?? 'http://localhost:3001';
const baseUrl = rawTarget.replace(/\/+$/, '');
const wsBase = baseUrl.replace(/^http/i, 'ws');

const results = [];
function pass(name, detail = '') {
  results.push({ ok: true, name, detail });
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, detail = '') {
  results.push({ ok: false, name, detail });
  console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function req(path, opts = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function main() {
  console.log(`\nVerifying Krikbuzz Live contract at: ${baseUrl}\n`);

  // 1. Health
  const health = await req('/api/health');
  if (health.status === 200 && health.body.status === 'ok') {
    pass('GET /api/health', `aiProvider=${health.body.aiProvider ?? 'unknown'}`);
  } else {
    fail('GET /api/health', `status=${health.status}`);
  }

  // 2. Auth signup + login + RBAC
  const email = `verify-${Date.now()}@example.com`;
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Verify@123', name: 'Live Verifier', role: 'admin' }),
  });
  const token = signup.body.token;
  if (signup.status === 201 && token && signup.body.user?.role === 'fan') {
    pass('POST /api/auth/signup', 'token issued, role enforced as fan');
  } else {
    fail('POST /api/auth/signup', `status=${signup.status} role=${signup.body.user?.role}`);
  }

  const login = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Verify@123' }),
  });
  if (login.status === 200 && login.body.token) {
    pass('POST /api/auth/login', 'Bearer token returned');
  } else {
    fail('POST /api/auth/login', `status=${login.status}`);
  }

  // 3. Admin-only /simulate blocked for fan
  const simFan = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (simFan.status === 403) {
    pass('POST /api/matches/demo/simulate (fan)', 'correctly blocked with HTTP 403');
  } else {
    fail('POST /api/matches/demo/simulate (fan)', `expected 403, got ${simFan.status}`);
  }

  // 4. Matches & balls?since=
  const matches = await req('/api/matches');
  const demo = (matches.body.matches ?? []).find((m) => m.id === 'demo');
  if (matches.status === 200 && demo) {
    pass('GET /api/matches', `demo status=${demo.status} seq=${demo.scoreboard?.lastSeq}`);
  } else {
    fail('GET /api/matches', `status=${matches.status}`);
  }

  const ballsRes = await req('/api/matches/demo/balls?since=0');
  const balls = ballsRes.body.balls ?? [];
  const strictlyIncreasing = balls.every((b, i) => i === 0 || b.seq > balls[i - 1].seq);
  if (ballsRes.status === 200 && balls.length > 0 && strictlyIncreasing) {
    pass('GET /api/matches/demo/balls?since=0', `${balls.length} balls strictly ordered`);
  } else {
    fail('GET /api/matches/demo/balls?since=0', `status=${ballsRes.status} count=${balls.length}`);
  }

  // 5. WebSocket replay + live order (use the match's latest seq cursor so long-running matches test cleanly)
  const latestSeq = demo?.scoreboard?.lastSeq ?? balls[balls.length - 1]?.seq ?? 3;
  const since = Math.max(0, latestSeq - 3);
  try {
    const seqs = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsBase}/ws?matchId=demo&since=${since}`);
      const collected = [];
      let replayDone = false;
      const timer = setTimeout(() => {
        ws.close();
        if (collected.length > 0) resolve(collected);
        else reject(new Error('No ball messages received within 7s'));
      }, 7000);

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          collected.push(msg.seq);
          if (replayDone) {
            clearTimeout(timer);
            ws.close();
            resolve(collected);
          }
        } else if (msg.type === 'replay_complete') {
          replayDone = true;
        }
      });
      ws.on('error', reject);
    });

    const ordered = seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1);
    if (ordered && seqs[0] === since + 1) {
      pass('WS /ws?matchId=demo&since=' + since, `received seq [${seqs.join(', ')}] with zero gaps`);
    } else {
      fail('WS /ws?matchId=demo&since=' + since, `seqs=[${seqs.join(', ')}]`);
    }
  } catch (err) {
    fail('WS /ws?matchId=demo', err.message);
  }

  // 6. Leaderboard
  const lb = await req('/api/matches/demo/leaderboard');
  if (lb.status === 200 && Array.isArray(lb.body.leaderboard)) {
    pass('GET /api/matches/demo/leaderboard', `${lb.body.leaderboard.length} entries`);
  } else {
    fail('GET /api/matches/demo/leaderboard', `status=${lb.status}`);
  }

  // 7. Chat moderation (422) & rate limit (429)
  const abusive = await req('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: 'you are a fucking idiot' }),
  });
  if (abusive.status === 422) {
    pass('POST /api/matches/demo/chat (abuse)', 'blocked with HTTP 422');
  } else {
    fail('POST /api/matches/demo/chat (abuse)', `expected 422, got ${abusive.status}`);
  }

  let rateLimited = false;
  for (let i = 1; i <= 6; i += 1) {
    const r = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: `Live check cheer #${i}` }),
    });
    if (i === 6 && r.status === 429) rateLimited = true;
  }
  if (rateLimited) {
    pass('POST /api/matches/demo/chat (rate limit)', '6th message in 10s blocked with HTTP 429');
  } else {
    fail('POST /api/matches/demo/chat (rate limit)', '6th message did not return 429');
  }

  // 8. Ask the match (grounded + refusal)
  const askOk = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'Who is the top scorer?' }),
  });
  const askRefuse = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the weather tomorrow?' }),
  });
  if (askOk.status === 200 && askOk.body.answer && askRefuse.body.refused === true) {
    pass('POST /api/matches/demo/ask', `grounded + refusal ok (${askOk.body.source})`);
  } else {
    fail('POST /api/matches/demo/ask', `okStatus=${askOk.status} refused=${askRefuse.body.refused}`);
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nSummary: ${results.length - failed}/${results.length} checks passed.\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
