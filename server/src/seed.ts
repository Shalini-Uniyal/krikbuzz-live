import { prisma } from './db';
import { config } from './config';
import { hashPassword } from './auth';

/**
 * Idempotent seed: ensures the admin account and the always-live demo match exist.
 * Safe to call on every boot.
 */
export async function ensureSeed(): Promise<void> {
  const email = config.adminEmail.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    await prisma.user.create({
      data: {
        email,
        name: 'Admin',
        passwordHash: await hashPassword(config.adminPassword),
        role: 'admin',
      },
    });
    console.log('[seed] admin account created:', email);
  } else if (existing.role !== 'admin') {
    await prisma.user.update({ where: { id: existing.id }, data: { role: 'admin' } });
    console.log('[seed] promoted existing account to admin:', email);
  }

  const demo = await prisma.match.findUnique({ where: { id: config.demoMatchId } });
  if (!demo) {
    await prisma.match.create({
      data: {
        id: config.demoMatchId,
        name: 'India vs Australia - T20 Live',
        teamA: 'India',
        teamB: 'Australia',
        venue: 'Wankhede Stadium, Mumbai',
        status: 'live',
      },
    });
    console.log('[seed] demo match created');
  }
}

if (require.main === module) {
  ensureSeed()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
