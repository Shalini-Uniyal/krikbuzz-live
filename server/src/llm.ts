import { config, type LlmProvider } from './config';

/**
 * Thin LLM abstraction with a deterministic MOCK provider so the app is fully
 * functional (commentary, Ask-the-match, moderation, summaries) without any
 * API key. Swap providers by setting LLM_PROVIDER + the matching key.
 *
 * Every call is bounded by a timeout: LLM latency must never stall the server
 * or the live ball feed (commentary is fired-and-forgotten).
 */

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  model?: string;
}

const DEFAULT_MODELS: Record<LlmProvider, string> = {
  mock: 'mock',
  groq: 'llama-3.1-8b-instant',
  gemini: 'gemini-1.5-flash',
  openrouter: 'meta-llama/llama-3.1-8b-instruct',
};

function effectiveProvider(): LlmProvider {
  const p = config.llmProvider;
  if (p === 'groq' && config.groqApiKey) return 'groq';
  if (p === 'gemini' && config.geminiApiKey) return 'gemini';
  if (p === 'openrouter' && config.openrouterApiKey) return 'openrouter';
  return 'mock';
}

/** Extract a `FACTS:{...}` line from a prompt (single-line JSON, no newlines). */
function extractFacts(messages: LlmMessage[]): Record<string, unknown> | null {
  for (const m of messages) {
    const idx = m.content.indexOf('FACTS:');
    if (idx !== -1) {
      const line = m.content.slice(idx + 'FACTS:'.length).split('\n')[0].trim();
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
  return null;
}

const COMMENTARY_LINES = [
  'good length, {b} works it into the gap',
  'short and wide, {b} cuts it away',
  'dot ball, {b} defends solidly',
  'tucked off the pads, easy single for {b}',
  'full toss, {b} puts it away',
  '{bowler} keeps it tight, {b} can only watch',
];

/** Deterministic offline provider so nothing blocks on a missing API key. */
function mockComplete(messages: LlmMessage[]): string {
  const all = messages.map((m) => m.content).join('\n');
  const task = (all.match(/\[TASK:([a-z-]+)\]/) || [])[1] || '';
  const facts = extractFacts(messages) || {};

  switch (task) {
    case 'commentary': {
      const template = COMMENTARY_LINES[Number(facts.n ?? 0) % COMMENTARY_LINES.length];
      return template
        .replace('{b}', String(facts.batter ?? 'the batter'))
        .replace('{bowler}', String(facts.bowler ?? 'the bowler'));
    }
    case 'grounded-qa':
      // Server already computed the exact answer; mock simply relays it.
      return String(facts.answer_hint ?? 'I can only answer from this match data.');
    case 'innings-summary': {
      const h = facts.highlights as string[] | undefined;
      return [facts.headline, ...(h ?? [])].filter(Boolean).join(' ');
    }
    case 'moderation':
      return 'ALLOW';
    default:
      return 'ok';
  }
}

async function openAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  messages: LlmMessage[],
  opts: LlmOptions,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 6000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: opts.maxTokens ?? 80,
        temperature: opts.temperature ?? 0.7,
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return json.choices?.[0]?.message?.content?.trim() || '';
  } finally {
    clearTimeout(timer);
  }
}

async function geminiComplete(
  model: string,
  messages: LlmMessage[],
  opts: LlmOptions,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 6000);
  try {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.geminiApiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents,
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        generationConfig: { maxOutputTokens: opts.maxTokens ?? 80, temperature: opts.temperature ?? 0.7 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return json.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '';
  } finally {
    clearTimeout(timer);
  }
}

export async function llmComplete(messages: LlmMessage[], opts: LlmOptions = {}): Promise<string> {
  const provider = effectiveProvider();
  switch (provider) {
    case 'groq':
      return openAiCompatible(
        'https://api.groq.com/openai/v1/chat/completions',
        config.groqApiKey,
        opts.model ?? DEFAULT_MODELS.groq,
        messages,
        opts,
      );
    case 'openrouter':
      return openAiCompatible(
        'https://openrouter.ai/api/v1/chat/completions',
        config.openrouterApiKey,
        opts.model ?? DEFAULT_MODELS.openrouter,
        messages,
        opts,
      );
    case 'gemini':
      return geminiComplete(opts.model ?? DEFAULT_MODELS.gemini, messages, opts);
    default:
      return mockComplete(messages);
  }
}

export function activeProvider(): LlmProvider {
  return effectiveProvider();
}
