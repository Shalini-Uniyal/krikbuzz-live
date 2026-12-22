import { describe, expect, it } from 'vitest';
import { bucketForRuns, bucketLabel, normalizeBucket, scorePrediction } from '../buckets';

describe('normalizeBucket', () => {
  it('accepts bucket indexes', () => {
    expect(normalizeBucket(0)).toBe(0);
    expect(normalizeBucket(1)).toBe(1);
    expect(normalizeBucket(2)).toBe(2);
  });

  it('accepts bucket labels', () => {
    expect(normalizeBucket('0-5')).toBe(0);
    expect(normalizeBucket('6-10')).toBe(1);
    expect(normalizeBucket('11+')).toBe(2);
  });

  it('accepts a raw run count and maps it to a bucket', () => {
    expect(normalizeBucket(3)).toBe(0);
    expect(normalizeBucket(7)).toBe(1);
    expect(normalizeBucket(12)).toBe(2);
  });

  it('rejects uninterpretable input', () => {
    expect(normalizeBucket('nonsense')).toBeNull();
    expect(normalizeBucket(-1)).toBeNull();
    expect(normalizeBucket(null)).toBeNull();
    expect(normalizeBucket(undefined)).toBeNull();
  });
});

describe('bucketForRuns', () => {
  it('maps over totals into 0-5 / 6-10 / 11+', () => {
    expect(bucketForRuns(0)).toBe(0);
    expect(bucketForRuns(5)).toBe(0);
    expect(bucketForRuns(6)).toBe(1);
    expect(bucketForRuns(10)).toBe(1);
    expect(bucketForRuns(11)).toBe(2);
    expect(bucketForRuns(30)).toBe(2);
  });
});

describe('scorePrediction', () => {
  it('awards 10 for exact, 3 for adjacent, 0 otherwise', () => {
    expect(scorePrediction(1, 1)).toBe(10);
    expect(scorePrediction(1, 0)).toBe(3);
    expect(scorePrediction(1, 2)).toBe(3);
    expect(scorePrediction(0, 2)).toBe(0);
    expect(scorePrediction(2, 0)).toBe(0);
  });
});

describe('bucketLabel', () => {
  it('maps indexes back to labels', () => {
    expect(bucketLabel(0)).toBe('0-5');
    expect(bucketLabel(1)).toBe('6-10');
    expect(bucketLabel(2)).toBe('11+');
  });
});
