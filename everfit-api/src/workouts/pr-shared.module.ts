import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PrAggregatorService } from './pr-aggregator.service';
import { PersonalRecordRepository } from './personal-record.repository';
import { WorkoutWriteHandler } from './workout-write.handler';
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
 * the async workers: the PR aggregation, the read-model repo, and the write
 * persistence handler. Kept separate so the workers can reuse them without
 * importing WorkoutsModule (which would create a cycle via the queue producers).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkoutEntry.name, schema: WorkoutEntrySchema },
      { name: PersonalRecord.name, schema: PersonalRecordSchema },
    ]),
  ],
  providers: [
    PrAggregatorService,
    PersonalRecordRepository,
    WorkoutWriteHandler,
  ],
  exports: [
    PrAggregatorService,
    PersonalRecordRepository,
    WorkoutWriteHandler,
    MongooseModule,
  ],
})
export class PrSharedModule {}
