import http from 'http';
import { createApp } from './app';
import { config } from './config';
import { prisma } from './db';
import { hub } from './realtime/hub';
import { ensureSeed } from './seed';
import { startSimulator } from './sim/simulator';
import { activeProvider } from './llm';

async function main(): Promise<void> {
  await ensureSeed();

  const app = createApp();
  const server = http.createServer(app);

  hub.init(server);

  server.listen(config.port, () => {
    console.log(
      `[krikbuzz] listening on http://localhost:${config.port} | llm=${activeProvider()} | ` +
        `redis=${config.redisUrl ? 'on' : 'off'} | sim=${config.runSimulator ? 'on' : 'off'}`,
    );
  });

  if (config.runSimulator) {
    await startSimulator();
  }

  const shutdown = async (signal: string) => {
    console.log(`\n[krikbuzz] ${signal} received, shutting down...`);
    await hub.close().catch(() => undefined);
    await prisma.$disconnect().catch(() => undefined);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((e) => {
  console.error('[krikbuzz] fatal boot error:', e);
  process.exit(1);
});
