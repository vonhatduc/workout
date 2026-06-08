import { Module } from '@nestjs/common';
import { ExercisesService } from './exercises.service';

/**
 * Exercise / muscle-group resolution. Resolves an exercise's muscle group via a
 * config map (config/muscle-groups.config.ts), used by history filtering (Phase 4).
 */
@Module({
  providers: [ExercisesService],
  exports: [ExercisesService],
})
export class ExercisesModule {}
