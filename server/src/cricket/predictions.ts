import type { PredictionBucket } from '../types.js';

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function isValidBucket(value: unknown): value is PredictionBucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Scoring rule (M4):
 * - Exact bucket match: 10 points
 * - Adjacent bucket match (0-5 <-> 6-10, 6-10 <-> 11+): 3 points
 * - Otherwise (0-5 vs 11+): 0 points
 */
export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  actualBucket: PredictionBucket;
  points: number;
  outcome: 'exact' | 'adjacent' | 'miss';
} {
  const actualBucket = bucketForRuns(actualRuns);
  if (predicted === actualBucket) {
    return { actualBucket, points: 10, outcome: 'exact' };
  }
  const predIdx = PREDICTION_BUCKETS.indexOf(predicted);
  const actIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (Math.abs(predIdx - actIdx) === 1) {
    return { actualBucket, points: 3, outcome: 'adjacent' };
  }
  return { actualBucket, points: 0, outcome: 'miss' };
}

/**
 * Returns true if the specified over has already started or passed (so predictions must be locked).
 */
export function isOverLocked(
  currentInnings: number,
  targetInnings: number,
  targetOver: number,
  highestStartedOverInTargetInnings: number
): boolean {
  if (targetInnings < currentInnings) return true;
  if (targetInnings > currentInnings) return false;
  return targetOver <= highestStartedOverInTargetInnings;
}
