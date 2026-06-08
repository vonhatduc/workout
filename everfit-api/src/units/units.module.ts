import { Module } from '@nestjs/common';

/**
 * Weight-unit abstraction (Phase 1): a unit registry (`unit -> toKgFactor`) plus
 * a converter service so adding a new unit like "stone" is a one-line change.
 * Empty for now — established here to lock in the module layout.
 */
@Module({})
export class UnitsModule {}
