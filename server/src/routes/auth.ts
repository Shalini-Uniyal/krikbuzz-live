import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { asyncHandler, badRequest, conflict, unauthorized } from '../http';
import { hashPassword, requireAuth, signToken, verifyPassword } from '../auth';
import { publicUser } from '../dto';

const router = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'password must be at least 6 characters'),
  name: z.string().min(1, 'name is required'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/** POST /api/auth/signup -> { token, user } */
router.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid signup payload', parsed.error.flatten());
    const email = parsed.data.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw conflict('An account with that email already exists');

    const user = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name,
        passwordHash: await hashPassword(parsed.data.password),
        role: 'fan',
      },
    });
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: 'fan' });
    res.status(201).json({ token, user: publicUser(user) });
  }),
);

/** POST /api/auth/login -> { token, user } */
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid login payload', parsed.error.flatten());

    const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
    if (!user) throw unauthorized('Invalid email or password');

    const ok = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!ok) throw unauthorized('Invalid email or password');

    const token = signToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: (user.role as 'fan' | 'admin') ?? 'fan',
    });
    res.json({ token, user: publicUser(user) });
  }),
);

/** GET /api/auth/me -> current user (handy for the client + tests). */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw unauthorized('User no longer exists');
    res.json({ user: publicUser(user) });
  }),
);

export default router;
