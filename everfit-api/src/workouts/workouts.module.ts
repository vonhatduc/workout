import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UnitsModule } from '../units/units.module';
import { ExercisesModule } from '../exercises/exercises.module';
import { PrQueueModule } from '../queue/pr-queue.module';
import { PrSharedModule } from './pr-shared.module';
import { WorkoutsController } from './workouts.controller';
import { WorkoutsService } from './workouts.service';
import {
  WorkoutEntry,
  WorkoutEntrySchema,
} from './schemas/workout-entry.schema';

/**
 * Workouts feature. Phase 3 adds the Log endpoint (POST /workouts). History (P4)
 * and PRs (P5) extend the controller/service. UnitsModule provides the converter
 * used to normalize weights to kg on write. PrSharedModule supplies the PR
 * aggregation + read-model repo; PrQueueModule supplies the precompute producer.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkoutEntry.name, schema: WorkoutEntrySchema },
    ]),
    UnitsModule,
    ExercisesModule,
    PrSharedModule,
    PrQueueModule.forRoot(),
  ],
  controllers: [WorkoutsController],
  providers: [WorkoutsService],
})
export class WorkoutsModule {}
