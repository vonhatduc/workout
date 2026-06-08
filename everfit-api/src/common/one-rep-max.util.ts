import { WEIGHT_DECIMAL_PLACES } from '../config/units.config';

/**
 * Estimated one-rep max using the Epley formula: `weight × (1 + reps/30)`.
 * Unit-agnostic — pass a weight already in the unit you want the result in
 * (the PR aggregation selects on normalized kg, then we recompute for output).
 * Rounded to the same precision as stored weights.
 */
export function epleyOneRepMax(weight: number, reps: number): number {
  const factor = 10 ** WEIGHT_DECIMAL_PLACES;
  return Math.round(weight * (1 + reps / 30) * factor) / factor;
}
