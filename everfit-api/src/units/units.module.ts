import { Module } from '@nestjs/common';
import { WEIGHT_UNIT_REGISTRY } from '../config/units.config';
import { UnitsService } from './units.service';
import { UNIT_REGISTRY } from './units.tokens';

/**
 * Weight-unit abstraction (Phase 1): a unit registry (`unit -> toKgFactor`)
 * provided via DI so it's swappable, plus a converter service. Adding a unit
 * like "stone" is a one-line change in `config/units.config.ts`.
 */
@Module({
  providers: [
    UnitsService,
    { provide: UNIT_REGISTRY, useValue: WEIGHT_UNIT_REGISTRY },
  ],
  exports: [UnitsService],
})
export class UnitsModule {}
