import http from 'node:http';
import WebSocket from 'ws';
import { initDb, setDbForTests } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { hub } from '../src/ws/hub.js';
import { simulator } from '../src/simulator/engine.js';

const CLIENT_COUNT = 50;
const ROUNDS = 5;

async function main() {
  const db = await initDb({ memory: true });
  setDbForTests(db);

  const app = createApp();
  const server = http.createServer(app);
  await hub.attach(server, '');

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as { port: number };
  const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo`;

  // Connect 50 concurrent WebSocket fans
  const clients: WebSocket[] = [];
  const latencies: number[] = [];
  let sentAt = 0;
  let expectedSeq = 0;
  let receivedForRound = 0;
  let roundResolver: (() => void) | null = null;

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () =>
      new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        ws.on('open', () => {
          clients.push(ws);
          resolve();
        });
        ws.on('error', reject);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
          if (msg.type === 'ball' && msg.seq === expectedSeq) {
            latencies.push(performance.now() - sentAt);
            receivedForRound += 1;
            if (receivedForRound === CLIENT_COUNT && roundResolver) {
              roundResolver();
            }
          }
        });
      })
    )
  );

  for (let i = 1; i <= ROUNDS; i += 1) {
    expectedSeq = i;
    receivedForRound = 0;
    const waitAll = new Promise<void>((resolve) => {
      roundResolver = resolve;
    });
    sentAt = performance.now();
    await simulator.simulateBall('demo');
    await waitAll;
  }

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const max = latencies[latencies.length - 1];

  console.log(
    `50-client WS load test PASSED (${CLIENT_COUNT} clients × ${ROUNDS} balls = ${latencies.length} deliveries)`
  );
  console.log(`  p50: ${p50.toFixed(2)}ms | p95: ${p95.toFixed(2)}ms | max: ${max.toFixed(2)}ms (target < 1000ms)`);

  for (const ws of clients) ws.close();
  simulator.stopAll();
  await hub.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();

  if (max >= 1000) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
