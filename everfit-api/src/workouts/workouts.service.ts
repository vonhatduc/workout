import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UnitsService } from '../units/units.service';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { CreateWorkoutEntryDto } from './dto/create-workout-entry.dto';
import {
  WorkoutEntry,
  WorkoutEntryDocument,
} from './schemas/workout-entry.schema';

/** Entry fields built server-side, minus userId/idempotencyKey (those come from context). */
interface EntryFields {
  exerciseName: string;
  exerciseNameLower: string;
  date: Date;
  sets: { reps: number; weight: number; unit: string; weightKg: number }[];
}

interface PreparedEntry {
  index: number;
  fields: EntryFields;
  key?: string;
}

interface EntryResult {
  doc: WorkoutEntryDocument;
  deduplicated: boolean;
}

export interface CreateWorkoutsResult {
  count: number;
  entries: Record<string, unknown>[];
}

@Injectable()
export class WorkoutsService {
  constructor(
    @InjectModel(WorkoutEntry.name)
    private readonly model: Model<WorkoutEntryDocument>,
    private readonly units: UnitsService,
  ) {}

  async create(dto: CreateWorkoutsDto): Promise<CreateWorkoutsResult> {
    const userId = new Types.ObjectId(dto.userId);

    const prepared: PreparedEntry[] = dto.entries.map((entry, index) => ({
      index,
      fields: this.buildFields(entry),
      key: entry.idempotencyKey,
    }));

    const results: EntryResult[] = new Array<EntryResult>(prepared.length);

    // Keyless entries: one bulk round-trip, all newly created.
    const keyless = prepared.filter((p) => !p.key);
    if (keyless.length > 0) {
      const inserted = await this.model.insertMany(
        keyless.map((p) => ({ ...p.fields, userId })),
        { ordered: false },
      );
      keyless.forEach((p, i) => {
        results[p.index] = { doc: inserted[i], deduplicated: false };
      });
    }

    // Keyed entries: concurrent idempotent upserts.
    const keyed = prepared.filter((p): p is PreparedEntry & { key: string } =>
      Boolean(p.key),
    );
    await Promise.all(
      keyed.map(async (p) => {
        results[p.index] = await this.upsertIdempotent(userId, p.key, p.fields);
      }),
    );

    return {
      count: results.length,
      entries: results.map((r) => ({
        ...r.doc.toJSON(),
        deduplicated: r.deduplicated,
      })),
    };
  }

  /** Normalize one entry: trim/lowercase name and convert every set's weight to kg. */
  private buildFields(entry: CreateWorkoutEntryDto): EntryFields {
    const name = entry.exerciseName.trim();
    return {
      exerciseName: name,
      exerciseNameLower: name.toLowerCase(),
      date: entry.date,
      sets: entry.sets.map((s) => ({
        reps: s.reps,
        weight: s.weight, // original, as entered
        unit: s.unit, // original unit
        weightKg: this.units.toKg(s.weight, s.unit), // normalized
      })),
    };
  }

  /**
   * Insert-or-return for a (userId, key) pair. The unique-partial index is the real
   * guard; the upsert + duplicate-key catch makes duplicate/concurrent submits return
   * the existing entry instead of creating a duplicate or erroring.
   */
  private async upsertIdempotent(
    userId: Types.ObjectId,
    key: string,
    fields: EntryFields,
  ): Promise<EntryResult> {
    try {
      const res = await this.model.findOneAndUpdate(
        { userId, idempotencyKey: key },
        { $setOnInsert: fields }, // fields exclude userId/key -> no path conflict on insert
        {
          upsert: true,
          returnDocument: 'after',
          includeResultMetadata: true,
        },
      );
      // `upserted` is set only when this call performed the insert.
      const deduplicated = !res.lastErrorObject?.upserted;
      return { doc: res.value as WorkoutEntryDocument, deduplicated };
    } catch (err: unknown) {
      if (this.isDuplicateKeyError(err)) {
        // Lost a concurrent race — the winner's entry already exists.
        const existing = await this.model.findOne({
          userId,
          idempotencyKey: key,
        });
        return { doc: existing as WorkoutEntryDocument, deduplicated: true };
      }
      throw err;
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
