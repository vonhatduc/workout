import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { SUPPORTED_WEIGHT_UNITS } from '../../config/units.config';

/**
 * One set within a workout entry. Embedded as a subdocument (kept with its own
 * `_id`) because sets are always read and written together with their entry and
 * are small in number — no reason for a separate collection.
 *
 * Both the original `weight`+`unit` (as the user entered them) and the
 * normalized `weightKg` are stored, so we never lose the original and can still
 * compare lifts across units.
 */
@Schema()
export class WorkoutSet {
  @Prop({ required: true, min: 1 })
  reps: number;

  @Prop({ required: true, min: 0 })
  weight: number; // original value as entered

  @Prop({ required: true, enum: SUPPORTED_WEIGHT_UNITS })
  unit: string; // original unit ('kg' | 'lb')

  @Prop({ required: true, min: 0 })
  weightKg: number; // normalized — populated by the log service (Phase 3)
}

export const WorkoutSetSchema = SchemaFactory.createForClass(WorkoutSet);

export type WorkoutEntryDocument = HydratedDocument<WorkoutEntry>;

/**
 * A single logged exercise entry for a user on a given date, with embedded sets.
 */
@Schema({ collection: 'workouts', timestamps: true })
export class WorkoutEntry {
  @Prop({ type: SchemaTypes.ObjectId, required: true, ref: 'User' })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  exerciseName: string; // original, as entered

  // Normalized (lowercased + trimmed) name — what search and indexes use, so we
  // never index mixed case. Populated explicitly by the log service in Phase 3
  // (insertMany skips `save` hooks, so there is no pre-save shortcut).
  @Prop({ required: true, lowercase: true, trim: true })
  exerciseNameLower: string;

  @Prop({ required: true })
  date: Date; // when the workout was performed — a real UTC Date, never a string

  @Prop({ type: [WorkoutSetSchema], required: true })
  sets: WorkoutSet[];

  // Optional idempotency key for duplicate/concurrent submits (Phase 3).
  @Prop({ required: false })
  idempotencyKey?: string;
}

export const WorkoutEntrySchema = SchemaFactory.createForClass(WorkoutEntry);

// --- Indexes ---------------------------------------------------------------
// 1) Core history query: a user's entries, newest first / within a date range.
WorkoutEntrySchema.index({ userId: 1, date: -1 });

// 2) History filtered by exercise + per-exercise PR scans. Compound on the
//    NORMALIZED name + date so one index serves "this user's Bench Press over time".
WorkoutEntrySchema.index({ userId: 1, exerciseNameLower: 1, date: -1 });

// 2b) Cursor pagination: serves sort { date: -1, _id: -1 } with the _id tie-breaker,
//     so same-day entries page without skips/dupes.
WorkoutEntrySchema.index({ userId: 1, date: -1, _id: -1 });

// 3) Idempotency: at most one entry per (user, key). PARTIAL so entries without a
//    key are exempt (a missing key must not collapse rows into one). Phase 3 relies on this.
WorkoutEntrySchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);
