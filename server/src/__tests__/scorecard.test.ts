import { describe, expect, it } from 'vitest';
import { computeScorecard, oversString, runRate } from '../scorecard';

describe('oversString', () => {
  it('formats completed overs and balls', () => {
    expect(oversString(0)).toBe('0.0');
    expect(oversString(6)).toBe('1.0');
    expect(oversString(22)).toBe('3.4');
    expect(oversString(120)).toBe('20.0');
  });
});

describe('runRate', () => {
  it('is runs per over (6 * runs / legal balls)', () => {
    expect(runRate(60, 60)).toBe(6);
    expect(runRate(50, 30)).toBe(10);
  });

  it('is 0 before a legal ball is bowled', () => {
    expect(runRate(0, 0)).toBe(0);
    expect(runRate(3, 0)).toBe(0);
  });
});

describe('computeScorecard', () => {
  it('counts only legal balls toward overs but all runs toward the total', () => {
    const card = computeScorecard([
      { innings: 1, legal: true, runs: 4, wicket: false },
      { innings: 1, legal: false, runs: 1, wicket: false }, // wide: no over advance
      { innings: 1, legal: true, runs: 6, wicket: false },
    ]);
    const inn1 = card.innings[0];
    expect(inn1.runs).toBe(11);
    expect(inn1.legalBalls).toBe(2);
    expect(inn1.overs).toBe('0.2');
    expect(inn1.wickets).toBe(0);
    expect(inn1.runRate).toBe(runRate(11, 2));
  });

  it('tallies wickets per innings and a combined total', () => {
    const card = computeScorecard([
      { innings: 1, legal: true, runs: 1, wicket: false },
      { innings: 1, legal: true, runs: 0, wicket: true },
      { innings: 2, legal: true, runs: 4, wicket: false },
    ]);
    expect(card.innings).toHaveLength(2);
    expect(card.innings[0].wickets).toBe(1);
    expect(card.innings[1].runs).toBe(4);
    expect(card.total.runs).toBe(5);
    expect(card.total.wickets).toBe(1);
    expect(card.total.legalBalls).toBe(3);
    expect(card.total.overs).toBe('0.3');
  });

  it('returns an empty innings list for no balls', () => {
    const card = computeScorecard([]);
    expect(card.innings).toEqual([]);
    expect(card.total.runs).toBe(0);
    expect(card.total.overs).toBe('0.0');
  });
});
