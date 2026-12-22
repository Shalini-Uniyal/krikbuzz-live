import 'dotenv/config';

export type LlmProvider = 'mock' | 'groq' | 'gemini' | 'openrouter';

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 8080),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',

  adminEmail: process.env.ADMIN_EMAIL || 'admin@krikbuzz.dev',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin12345',

  llmProvider: (process.env.LLM_PROVIDER || 'mock') as LlmProvider,
  groqApiKey: process.env.GROQ_API_KEY || '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',

  // When set, WebSocket fan-out is broadcast across instances via Redis pub/sub.
  redisUrl: process.env.REDIS_URL || '',

  // Only ONE instance should run the ball simulator (otherwise duplicate balls).
  runSimulator: (process.env.RUN_SIMULATOR ?? 'true') !== 'false',

  demoMatchId: 'demo',
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS || 2500),

  // Identity of this process, used to avoid echoing our own Redis broadcasts.
  instanceId: `${process.pid}-${Math.random().toString(36).slice(2, 8)}`,
};

export const isProd = config.nodeEnv === 'production';
