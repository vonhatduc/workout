import { Module } from '@nestjs/common';

/**
 * Exercise / muscle-group resolution (Phase 4): resolves an exercise to its
 * muscle group via a config map, kept out of the stored data so a config change
 * never leaves entries stale. Empty for now — established to lock in the layout.
 */
@Module({})
export class ExercisesModule {}
