import { describe, expect, it } from 'vitest';
import { localBlocklistHit } from '../moderation';

describe('localBlocklistHit', () => {
  it('catches plain abuse', () => {
    expect(localBlocklistHit('you are an idiot')).toBe(true);
    expect(localBlocklistHit('fuck this')).toBe(true);
    expect(localBlocklistHit('what a bitch')).toBe(true);
  });

  it('catches leetspeak / symbol evasion', () => {
    expect(localBlocklistHit('f.u.c.k')).toBe(true);
    expect(localBlocklistHit('sh1t')).toBe(true);
    expect(localBlocklistHit('you are @n idiot')).toBe(true);
  });

  it('catches Hindi/Hinglish abuse used in Indian fan chat', () => {
    expect(localBlocklistHit('chutiya')).toBe(true);
    expect(localBlocklistHit('harami')).toBe(true);
  });

  it('catches threats and self-harm phrases', () => {
    expect(localBlocklistHit('kys')).toBe(true);
    expect(localBlocklistHit('go die')).toBe(true);
    expect(localBlocklistHit('i will kill you')).toBe(true);
  });

  it('lets normal cricket chatter through', () => {
    expect(localBlocklistHit('What a six by Kohli!')).toBe(false);
    expect(localBlocklistHit('Great over, 2 wickets in 3 balls')).toBe(false);
    expect(localBlocklistHit('10/10 batting, need 5 runs')).toBe(false);
  });
});
