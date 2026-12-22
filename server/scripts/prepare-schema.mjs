/**
 * Writes prisma/schema.active.prisma from prisma/schema.prisma, swapping the
 * datasource provider to match DATABASE_PROVIDER (default "sqlite").
 *
 * Prisma does not allow the datasource `provider` to come from an env var, so we
 * materialise a schema per environment at build time:
 *   - local dev / tests: DATABASE_PROVIDER=sqlite      (or unset)
 *   - production (Neon/Render Postgres): DATABASE_PROVIDER=postgresql
 *
 * Run automatically by `npm run build` and `npm run db:push`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const prismaDir = path.resolve(here, '../prisma');
const sourceFile = path.join(prismaDir, 'schema.prisma');
const activeFile = path.join(prismaDir, 'schema.active.prisma');

const provider = (process.env.DATABASE_PROVIDER || 'sqlite').trim();
if (provider !== 'sqlite' && provider !== 'postgresql') {
  console.error(`[prepare-schema] DATABASE_PROVIDER must be "sqlite" or "postgresql" (got "${provider}")`);
  process.exit(1);
}

const source = fs.readFileSync(sourceFile, 'utf8');
const updated = source.replace(
  /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")[^"]*(")/,
  `$1${provider}$2`,
);

if (!updated.includes(`provider = "${provider}"`)) {
  console.error('[prepare-schema] failed to set the datasource provider');
  process.exit(1);
}

fs.writeFileSync(activeFile, updated);
console.log(`[prepare-schema] wrote prisma/schema.active.prisma with provider="${provider}"`);
