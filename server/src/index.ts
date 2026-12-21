import http from 'node:http';
import { config } from './config.js';
import { initDb } from './db/index.js';
import { getMatchBallsSince } from './db/queries.js';
import { initWebPush } from './push/index.js';
import { hub } from './ws/hub.js';
import { chatRateLimiter, authRateLimiter } from './chat/rateLimit.js';
import { simulator } from './simulator/engine.js';
import { createApp } from './app.js';

async function main() {
  const db = await initDb();
  initWebPush();

  // Warm the demo match with a few initial balls on a fresh database so it looks alive immediately
  const existing = await getMatchBallsSince('demo', 0, 5);
  if (existing.length === 0) {
    for (let i = 0; i < 6; i += 1) {
      await simulator.simulateBall('demo');
    }
  }

  const app = createApp();
  const server = http.createServer(app);
  await hub.attach(server, config.redisUrl);
  if (config.redisUrl) {
    chatRateLimiter.attachRedis(config.redisUrl);
    authRateLimiter.attachRedis(config.redisUrl);
  }

  if (config.simAutoStart) {
    simulator.startLoop('demo', config.simIntervalMs);
  }

  server.listen(config.port, () => {
    console.log(
      [
        `Krikbuzz Live server running on http://localhost:${config.port}`,
        `  instanceId: ${config.instanceId}`,
        `  database:   ${db.kind}`,
        `  redis:      ${hub.redisConnected ? 'connected' : 'disabled (single-instance mode)'}`,
        `  aiProvider: ${config.aiProvider}`,
        `  simulator:  ${config.simAutoStart ? `active (${config.simIntervalMs}ms/ball)` : 'paused'}`,
        `  ws path:    ws://localhost:${config.port}/ws?matchId=demo&since=0`,
      ].join('\n')
    );
  });

  const shutdown = async () => {
    console.log('\nShutting down Krikbuzz Live...');
    simulator.stopAll();
    await hub.close();
    await chatRateLimiter.close();
    await authRateLimiter.close();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
