/**
 * Weight-unit configuration — the single source of truth for which units exist
 * and how they convert to kilograms. This is data, deliberately kept out of the
 * converter's business logic so the unit set is swappable.
 *
 * Adding a new unit is a one-line change: add `unit: <kg per 1 unit>` below.
 */

/** A weight unit identifier, e.g. 'kg' or 'lb'. */
export type WeightUnit = string;

/** Maps each unit to how many kilograms one of that unit weighs. */
export type WeightUnitRegistry = Record<WeightUnit, number>;

export const WEIGHT_UNIT_REGISTRY: WeightUnitRegistry = {
  kg: 1,
  lb: 0.45359237, // 1 lb = 0.45359237 kg (exact, international avoirdupois pound)
  // stone: 6.35029318,   // <-- adding a unit is literally this one line
};

/** Units accepted by the API — derived from the registry so it never drifts. */
export const SUPPORTED_WEIGHT_UNITS: WeightUnit[] =
  Object.keys(WEIGHT_UNIT_REGISTRY);

/**
 * Decimal places the normalized kg value is rounded to. Rounding makes equal
 * lifts logged in different units compare equal and prevents float drift from
 * picking the wrong set in PR comparisons. Tunable in one place.
 */
export const WEIGHT_DECIMAL_PLACES = 2;
