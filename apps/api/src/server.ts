import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';
import { PostgresRepository } from './db/repository.js';

async function main() {
  const config = loadConfig();
  const { db, pool } = createDb(config.databaseUrl);
  const repo = new PostgresRepository(db);

  const app = await buildApp({ config, repo });

  const shutdown = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: '0.0.0.0' });
}

main().catch((err) => {
  console.error('Failed to start Cadence API:', err);
  process.exit(1);
});
