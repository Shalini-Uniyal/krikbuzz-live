import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { HttpError, notFound } from './http';
import authRoutes from './routes/auth';
import matchesRoutes from './routes/matches';
import predictionsRoutes from './routes/predictions';
import chatRoutes from './routes/chat';
import askRoutes from './routes/ask';
import simulateRoutes from './routes/simulate';

/** Build the Express app (no listening) so tests can import and exercise it. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '64kb' }));

  // --- Health (contract) ---
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // --- API ---
  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchesRoutes);
  app.use('/api/matches', predictionsRoutes);
  app.use('/api/matches', chatRoutes);
  app.use('/api/matches', askRoutes);
  app.use('/api/matches', simulateRoutes);

  // --- Static client (production single-service deploy) ---
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // --- 404 for unknown API routes ---
  app.use('/api', (_req, _res, next) => next(notFound('Endpoint not found')));

  // --- Error handler ---
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error('[error]', err);
    res.status(status).json({
      error: (err as Error).message || 'Internal Server Error',
      ...(err instanceof HttpError && err.details ? { details: err.details } : {}),
    });
  };
  app.use(errorHandler);

  return app;
}
