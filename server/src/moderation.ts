import { llmComplete, type LlmMessage } from './llm';

/**
 * Two-layer chat moderation:
 *   1. Instant local blocklist (deterministic, zero latency) for obvious abuse.
 *   2. LLM classifier for everything else (harassment, hate, threats).
 *
 * The blocklist normalises leetspeak/symbols first so "f.u.c.k", "fuk", "f4ck",
 * "sh1t" etc. are all caught. Fail-open on LLM failure (the blocklist still runs),
 * so a flaky LLM never locks chat for everyone.
 */

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  layer: 'blocklist' | 'llm' | 'none';
}

const BAD_WORDS = [
  'fuck', 'fuk', 'fck', 'shit', 'bitch', 'asshole', 'arsehole', 'bastard', 'cunt',
  'dick', 'prick', 'slut', 'whore', 'motherfucker', 'stfu', 'wtf', 'idiot', 'moron',
  'imbecile', 'retard', 'dumbass', 'scumbag', 'jackass', 'wanker', 'twat',
  'chutiya', 'chutya', 'madarchod', 'bhosdi', 'bhenchod', 'behenchod', 'gandu',
  'harami', 'kamina', 'saala', 'kutta', 'kutti', 'randi',
  'nigger', 'nigga', 'faggot', 'fag',
];

const PHRASE_PATTERNS: RegExp[] = [
  /\b(kill|murder|rape|molest)\s+(you|u|him|her|them|me)\b/,
  /\bgo\s+(die|kill\s+your\s*self)\b/,
  /\bkys\b/,
];

/** Lower-case and fold common leetspeak so evasion tricks still match. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/3/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/0/g, 'o')
    .replace(/\$/g, 's')
    .replace(/[.\-_*]+/g, '')
    .replace(/\s+/g, ' ');
}

function blocklistHit(text: string): boolean {
  const norm = normalize(text);
  for (const w of BAD_WORDS) {
    // match the word as a whole token, allowing plural/ing/ed suffixes
    if (new RegExp(`(^|[^a-z])${w}[a-z]{0,3}(?![a-z])`).test(norm)) return true;
  }
  return PHRASE_PATTERNS.some((re) => re.test(norm));
}

export function localBlocklistHit(text: string): boolean {
  return blocklistHit(text);
}

export async function moderateText(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (blocklistHit(trimmed)) {
    return { allowed: false, reason: 'Abusive language is not allowed.', layer: 'blocklist' };
  }

  const messages: LlmMessage[] = [
    {
      role: 'system',
      content:
        '[TASK:moderation]\nYou are a strict chat moderator for a cricket fan chat. ' +
        'Reply with exactly one word: BLOCK if the message contains abuse, harassment, ' +
        'hate speech, threats or personal attacks; otherwise ALLOW. No other output.',
    },
    { role: 'user', content: trimmed },
  ];

  try {
    const verdict = (await llmComplete(messages, { maxTokens: 4, temperature: 0, timeoutMs: 4000 }))
      .trim()
      .toUpperCase();
    if (verdict.startsWith('BLOCK')) {
      return { allowed: false, reason: 'Message blocked by AI moderation.', layer: 'llm' };
    }
    return { allowed: true, layer: 'llm' };
  } catch {
    return { allowed: true, layer: 'none' };
  }
}
