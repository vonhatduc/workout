import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EntryFields, WorkoutWriteJob } from '../queue/write-queue.tokens';
import {
  WorkoutEntry,
  WorkoutEntryDocument,
} from './schemas/workout-entry.schema';

/**
 * Persists an accepted write job into MongoDB. Shared by the BullMQ worker (prod)
 * and the inline executor (tests) so the persistence logic lives in one place.
 *
 * Redis-free: it only touches the model. PR precompute is triggered by the caller
 * (worker / inline queue), to avoid a dependency cycle with the PR queue.
 */
@Injectable()
export class WorkoutWriteHandler {
  constructor(
    @InjectModel(WorkoutEntry.name)
    private readonly model: Model<WorkoutEntryDocument>,
  ) {}

  /**
   * Insert keyless entries in one bulk round-trip, and upsert keyed entries
   * idempotently. Returns the distinct exercise names touched, so the caller can
   * refresh the PR read-model for each.
   */
  async persist(job: WorkoutWriteJob): Promise<string[]> {
    const userId = new Types.ObjectId(job.userId);

    const keyless = job.entries.filter((e) => !e.key);
    if (keyless.length > 0) {
      await this.model.insertMany(
        keyless.map((e) => ({
          _id: new Types.ObjectId(e.id), // pre-generated at the API
          userId,
          ...this.coerce(e.fields),
        })),
        { ordered: false },
      );
    }

    const keyed = job.entries.filter((e): e is typeof e & { key: string } =>
      Boolean(e.key),
    );
    await Promise.all(
      keyed.map((e) => this.upsertIdempotent(userId, e.key, e.id, e.fields)),
    );

    return [...new Set(job.entries.map((e) => e.fields.exerciseNameLower))];
  }

  /** JSON transport turns Date into a string; coerce it back before insert. */
  private coerce(fields: EntryFields): EntryFields {
    return { ...fields, date: new Date(fields.date) };
  }

  /**
   * Insert-or-return for a (userId, key) pair. The unique-partial index is the real
   * guard; the upsert + duplicate-key catch makes duplicate/concurrent submits resolve
   * to the existing entry instead of creating a duplicate or erroring.
   */
  private async upsertIdempotent(
    userId: Types.ObjectId,
    key: string,
    id: string,
    fields: EntryFields,
  ): Promise<void> {
    try {
      await this.model.findOneAndUpdate(
        { userId, idempotencyKey: key },
        {
          $setOnInsert: { _id: new Types.ObjectId(id), ...this.coerce(fields) },
        },
        { upsert: true, returnDocument: 'after' },
      );
    } catch (err: unknown) {
      // Lost a concurrent race — the winner's entry already exists; nothing to do.
      if (!this.isDuplicateKeyError(err)) throw err;
    }
  }

  private isDuplicateKeyError(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      (err as { code?: number }).code === 11000
    );
  }
}
