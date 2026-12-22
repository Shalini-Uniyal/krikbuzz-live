/**
 * Prediction buckets: fans predict how many runs come off the NEXT over.
 *
 * Three buckets: "0-5", "6-10", "11+". Internally stored as index 0 | 1 | 2.
 *
 * The public API accepts the bucket in flexible forms so integrators cannot
 * get it wrong:
 *   - index    0 | 1 | 2                 -> 0-5 / 6-10 / 11+
 *   - label    "0-5" | "6-10" | "11+"    -> mapped to index
 *   - range    0..5 -> 0, 6..10 -> 1, >=11 -> 2   (numeric runs)
 */

export interface BucketDef {
  index: number;
  label: string;
  min: number;
  max: number;
}

export const BUCKETS: BucketDef[] = [
  { index: 0, label: '0-5', min: 0, max: 5 },
  { index: 1, label: '6-10', min: 6, max: 10 },
  { index: 2, label: '11+', min: 11, max: Number.MAX_SAFE_INTEGER },
];

export function bucketLabel(index: number): string {
  return BUCKETS[index]?.label ?? String(index);
}

/** Which bucket a given over total (runs) falls into. */
export function bucketForRuns(runs: number): number {
  if (runs <= 5) return 0;
  if (runs <= 10) return 1;
  return 2;
}

/**
 * Normalise a client-supplied bucket into an index 0|1|2.
 * Returns null when the value cannot be interpreted.
 */
export function normalizeBucket(input: unknown): number | null {
  if (typeof input === 'string') {
    const s = input.trim();
    const byLabel = BUCKETS.find((b) => b.label === s);
    if (byLabel) return byLabel.index;
    const asNum = Number(s);
    if (!Number.isNaN(asNum)) return normalizeBucket(asNum);
    return null;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    if (input === 0 || input === 1 || input === 2) return input;
    // treat as a raw run count -> map to a bucket
    if (input >= 0 && Number.isInteger(input)) return bucketForRuns(input);
    return null;
  }
  return null;
}

/**
 * Points: 10 for the exact bucket, 3 for an adjacent bucket (off by one), else 0.
 */
export function scorePrediction(predictedIndex: number, actualIndex: number): number {
  const diff = Math.abs(predictedIndex - actualIndex);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}
