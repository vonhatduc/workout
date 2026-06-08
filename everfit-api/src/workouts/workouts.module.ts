import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  WorkoutEntry,
  WorkoutEntrySchema,
} from './schemas/workout-entry.schema';

/**
 * Workouts feature (Phases 2-5). Phase 2 registers the WorkoutEntry schema with
 * Mongoose. Controller, service and the Log/History/PR endpoints arrive in their
 * respective phases.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkoutEntry.name, schema: WorkoutEntrySchema },
    ]),
  ],
})
export class WorkoutsModule {}
