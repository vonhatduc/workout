import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PrAggregatorService } from './pr-aggregator.service';
import { PersonalRecordRepository } from './personal-record.repository';
import {
  PersonalRecord,
  PersonalRecordSchema,
} from './schemas/personal-record.schema';
import {
  WorkoutEntry,
  WorkoutEntrySchema,
} from './schemas/workout-entry.schema';

/**
 * Redis-free building blocks shared by the live read path (WorkoutsService) and
 * the async worker (PrComputeProcessor): the PR aggregation + the read-model repo.
 * Kept separate so the worker can reuse them without importing WorkoutsModule
 * (which would create a cycle via the queue producer).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkoutEntry.name, schema: WorkoutEntrySchema },
      { name: PersonalRecord.name, schema: PersonalRecordSchema },
    ]),
  ],
  providers: [PrAggregatorService, PersonalRecordRepository],
  exports: [PrAggregatorService, PersonalRecordRepository, MongooseModule],
})
export class PrSharedModule {}
