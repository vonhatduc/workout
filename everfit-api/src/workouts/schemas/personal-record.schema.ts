import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/**
 * Read-model: the precomputed all-time personal records for one (user, exercise).
 * Maintained ASYNCHRONOUSLY by the PR-compute worker after each write, so the PRs
 * endpoint can serve the common all-time query in O(1) instead of re-running the
 * `$facet` aggregation over every set on each request.
 *
 * Each metric stores the WINNING set's normalized weight (kg), reps, and the date
 * achieved — the same minimal shape the live aggregation returns, so the service
 * reuses one shaping path for both sources.
 */
@Schema({ _id: false })
export class PrSetSnapshot {
  @Prop({ required: true })
  reps: number;

  @Prop({ required: true })
  weightKg: number;

  @Prop({ required: true })
  date: Date;
}
const PrSetSnapshotSchema = SchemaFactory.createForClass(PrSetSnapshot);

export type PersonalRecordDocument = HydratedDocument<PersonalRecord>;

@Schema({ collection: 'personal_records', timestamps: true })
export class PersonalRecord {
  @Prop({ type: SchemaTypes.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  exerciseNameLower: string;

  @Prop({ type: PrSetSnapshotSchema, default: null })
  heaviest: PrSetSnapshot | null;

  @Prop({ type: PrSetSnapshotSchema, default: null })
  volume: PrSetSnapshot | null;

  @Prop({ type: PrSetSnapshotSchema, default: null })
  oneRepMax: PrSetSnapshot | null;
}

export const PersonalRecordSchema =
  SchemaFactory.createForClass(PersonalRecord);

// One read-model doc per (user, exercise); the worker upserts on this key.
PersonalRecordSchema.index(
  { userId: 1, exerciseNameLower: 1 },
  { unique: true },
);
