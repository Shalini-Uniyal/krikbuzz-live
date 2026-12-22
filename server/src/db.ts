import { PrismaClient } from '@prisma/client';

// Single Prisma client for the process. Kept global so hot-reload in dev
// (tsx watch) does not open hundreds of connections.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['error', 'warn'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
