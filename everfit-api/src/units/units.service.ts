import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { WEIGHT_DECIMAL_PLACES } from '../config/units.config';
import type { WeightUnit, WeightUnitRegistry } from '../config/units.config';
import { UNIT_REGISTRY } from './units.tokens';

/**
 * Pure weight conversion over an injected unit registry. Holds no state and
 * stores nothing — callers keep the original weight+unit and persist the
 * normalized `weightKg` (Phase 2/3). Every result is rounded so equivalent
 * lifts in different units normalize to the same value.
 */
@Injectable()
export class UnitsService {
  private readonly factor = 10 ** WEIGHT_DECIMAL_PLACES;

  constructor(
    @Inject(UNIT_REGISTRY) private readonly registry: WeightUnitRegistry,
  ) {}

  /** Units this service can convert, e.g. ['kg', 'lb']. */
  getSupportedUnits(): WeightUnit[] {
    return Object.keys(this.registry);
  }

  isSupported(unit: WeightUnit): boolean {
    return Object.prototype.hasOwnProperty.call(this.registry, unit);
  }

  /** Normalize a weight in `unit` to kilograms. */
  toKg(weight: number, unit: WeightUnit): number {
    return this.round(weight * this.factorFor(unit));
  }

  /** Convert a kilogram value back into `unit`. */
  fromKg(weightKg: number, unit: WeightUnit): number {
    return this.round(weightKg / this.factorFor(unit));
  }

  /** Convert a weight from one unit to another (via kg). */
  convert(weight: number, from: WeightUnit, to: WeightUnit): number {
    return this.fromKg(this.toKg(weight, from), to);
  }

  /** Resolve a unit's kg factor, or reject an unsupported unit. */
  private factorFor(unit: WeightUnit): number {
    const factor = this.registry[unit];
    if (factor === undefined) {
      throw new BadRequestException(
        `Unsupported weight unit "${unit}". Supported: ${this.getSupportedUnits().join(', ')}`,
      );
    }
    return factor;
  }

  private round(value: number): number {
    return Math.round(value * this.factor) / this.factor;
  }
}
