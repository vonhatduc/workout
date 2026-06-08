import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { UnitsService } from '../units/units.service';
import { ExercisesService } from '../exercises/exercises.service';
import { escapeRegex } from '../common/escape-regex.util';
import { decodeCursor, encodeCursor } from '../common/cursor.util';
import { epleyOneRepMax } from '../common/one-rep-max.util';
import { WEIGHT_DECIMAL_PLACES } from '../config/units.config';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { CreateWorkoutEntryDto } from './dto/create-workout-entry.dto';
import { HistoryQueryDto } from './dto/history-query.dto';
import { PrsQueryDto } from './dto/prs-query.dto';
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

export interface HistoryResult {
  items: Record<string, unknown>[];
  count: number;
  nextCursor: string | null;
  message?: string;
}

/** One unwound set with its parent entry date, as returned by the PR aggregation. */
interface PrRow {
  date: Date;
  sets: { reps: number; weight: number; unit: string; weightKg: number };
}

interface HeaviestPr {
  weight: number;
  reps: number;
  unit: string;
  date: Date;
}
interface VolumePr extends HeaviestPr {
  volume: number;
}
interface OneRepMaxPr extends HeaviestPr {
  oneRepMax: number;
}
interface PrRange {
  from: Date;
  to: Date;
}
interface PrPeriod {
  range: PrRange | null;
  heaviestSet: HeaviestPr | null;
  highestVolumeSet: VolumePr | null;
  bestOneRepMax: OneRepMaxPr | null;
}
interface PrDeltas {
  heaviestWeight: number;
  highestVolume: number;
  bestOneRepMax: number;
}
export interface PersonalRecordsResult {
  userId: string;
  exercise: string;
  unit: string;
  current: PrPeriod;
  previous?: PrPeriod;
  deltas?: PrDeltas | null;
  message?: string;
}

const DEFAULT_HISTORY_LIMIT = 20;

const ROUND_FACTOR = 10 ** WEIGHT_DECIMAL_PLACES;
const round2 = (n: number): number =>
  Math.round(n * ROUND_FACTOR) / ROUND_FACTOR;

@Injectable()
export class WorkoutsService {
  constructor(
    @InjectModel(WorkoutEntry.name)
    private readonly model: Model<WorkoutEntryDocument>,
    private readonly units: UnitsService,
    private readonly exercises: ExercisesService,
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

  /**
   * Browse a user's entries, newest first, with filters + keyset pagination.
   * Sort {date:-1, _id:-1} with an _id tie-breaker so same-day entries never
   * skip/dupe across pages.
   */
  async findHistory(query: HistoryQueryDto): Promise<HistoryResult> {
    const limit = query.limit ?? DEFAULT_HISTORY_LIMIT;

    const base: QueryFilter<WorkoutEntryDocument> = {
      userId: new Types.ObjectId(query.userId),
    };

    if (query.from || query.to) {
      const range: { $gte?: Date; $lte?: Date } = {};
      if (query.from) range.$gte = query.from;
      if (query.to) range.$lte = query.to;
      base.date = range;
    }

    const extra: QueryFilter<WorkoutEntryDocument>[] = [];

    // Exercise: anchored (prefix) + escaped -> index-friendly and injection-safe.
    if (query.exercise) {
      extra.push({
        exerciseNameLower: {
          $regex: '^' + escapeRegex(query.exercise.toLowerCase()),
        },
      });
    }

    // Muscle group: resolved live from the config map (never denormalized).
    if (query.muscleGroup) {
      extra.push({
        exerciseNameLower: {
          $in: this.exercises.getExercisesForMuscleGroup(query.muscleGroup),
        },
      });
    }

    // Keyset cursor: everything strictly "after" the last item in sort order.
    if (query.cursor) {
      const cur = decodeCursor(query.cursor);
      extra.push({
        $or: [
          { date: { $lt: cur.date } },
          { date: cur.date, _id: { $lt: cur.id } },
        ],
      });
    }

    const filter: QueryFilter<WorkoutEntryDocument> =
      extra.length > 0 ? { $and: [base, ...extra] } : base;

    // Fetch one extra to detect whether another page exists.
    const docs = await this.model
      .find(filter)
      .sort({ date: -1, _id: -1 })
      .limit(limit + 1)
      .exec();

    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;

    if (items.length === 0) {
      return {
        items: [],
        count: 0,
        nextCursor: null,
        message: 'No workouts found for the given filters.',
      };
    }

    const last = items[items.length - 1];
    const nextCursor = hasMore ? encodeCursor(last.date, last._id) : null;

    return {
      items: items.map((doc) => this.toHistoryItem(doc, query.unit)),
      count: items.length,
      nextCursor,
    };
  }

  /** Serialize an entry, converting each set's weight to `unit` if requested. */
  private toHistoryItem(
    doc: WorkoutEntryDocument,
    unit?: string,
  ): Record<string, unknown> {
    const obj = doc.toJSON() as unknown as Record<string, unknown>;
    if (unit) {
      const sets = obj.sets as { weightKg: number }[];
      obj.sets = sets.map((s) => ({
        ...s,
        weight: this.units.fromKg(s.weightKg, unit),
        unit,
      }));
    }
    return obj;
  }

  /**
   * Personal records for a user + exercise: heaviest set, highest-volume set, and
   * best Epley 1RM — each with the date achieved. Optionally compares the given
   * range against the immediately preceding window of equal length.
   */
  async getPersonalRecords(query: PrsQueryDto): Promise<PersonalRecordsResult> {
    const unit = query.unit ?? 'kg';
    const userId = new Types.ObjectId(query.userId);
    const exerciseNameLower = query.exercise.trim().toLowerCase();

    const currentMatch: Record<string, unknown> = { userId, exerciseNameLower };
    if (query.from || query.to) {
      const range: { $gte?: Date; $lte?: Date } = {};
      if (query.from) range.$gte = query.from;
      if (query.to) range.$lte = query.to;
      currentMatch.date = range;
    }

    const current = this.shapePeriod(
      await this.computePRs(currentMatch),
      unit,
      query.from && query.to ? { from: query.from, to: query.to } : null,
    );

    const result: PersonalRecordsResult = {
      userId: query.userId,
      exercise: query.exercise.trim(),
      unit,
      current,
    };

    if (!current.heaviestSet) {
      result.message = 'No personal records for the given filters.';
    }

    // Comparison: only when a full window is given.
    if (query.from && query.to) {
      const span = query.to.getTime() - query.from.getTime();
      const prevFrom = new Date(query.from.getTime() - span);
      const previous = this.shapePeriod(
        await this.computePRs({
          userId,
          exerciseNameLower,
          date: { $gte: prevFrom, $lt: query.from },
        }),
        unit,
        { from: prevFrom, to: query.from },
      );
      result.previous = previous;
      result.deltas = this.computeDeltas(current, previous);
    }

    return result;
  }

  /** Run the $facet aggregation; returns the top set per metric (or null). */
  private async computePRs(match: Record<string, unknown>): Promise<{
    heaviest: PrRow | null;
    volume: PrRow | null;
    oneRepMax: PrRow | null;
  }> {
    const [res] = await this.model.aggregate<{
      heaviest: PrRow[];
      volume: PrRow[];
      oneRepMax: PrRow[];
    }>([
      { $match: match },
      { $unwind: '$sets' },
      {
        $addFields: {
          _w: '$sets.weightKg',
          _vol: { $multiply: ['$sets.reps', '$sets.weightKg'] },
          _orm: {
            $multiply: [
              '$sets.weightKg',
              { $add: [1, { $divide: ['$sets.reps', 30] }] },
            ],
          },
        },
      },
      {
        // One branch per metric. Sort metric desc, then earliest date, then _id
        // for a deterministic, "first achieved" winner.
        $facet: {
          heaviest: [{ $sort: { _w: -1, date: 1, _id: 1 } }, { $limit: 1 }],
          volume: [{ $sort: { _vol: -1, date: 1, _id: 1 } }, { $limit: 1 }],
          oneRepMax: [{ $sort: { _orm: -1, date: 1, _id: 1 } }, { $limit: 1 }],
        },
      },
    ]);
    return {
      heaviest: res?.heaviest[0] ?? null,
      volume: res?.volume[0] ?? null,
      oneRepMax: res?.oneRepMax[0] ?? null,
    };
  }

  private shapePeriod(
    raw: {
      heaviest: PrRow | null;
      volume: PrRow | null;
      oneRepMax: PrRow | null;
    },
    unit: string,
    range: PrRange | null,
  ): PrPeriod {
    return {
      range,
      heaviestSet: this.shapeHeaviest(raw.heaviest, unit),
      highestVolumeSet: this.shapeVolume(raw.volume, unit),
      bestOneRepMax: this.shapeOneRepMax(raw.oneRepMax, unit),
    };
  }

  private shapeHeaviest(row: PrRow | null, unit: string): HeaviestPr | null {
    if (!row) return null;
    return {
      weight: this.units.fromKg(row.sets.weightKg, unit),
      reps: row.sets.reps,
      unit,
      date: row.date,
    };
  }

  private shapeVolume(row: PrRow | null, unit: string): VolumePr | null {
    if (!row) return null;
    const weight = this.units.fromKg(row.sets.weightKg, unit);
    return {
      volume: round2(row.sets.reps * weight),
      weight,
      reps: row.sets.reps,
      unit,
      date: row.date,
    };
  }

  private shapeOneRepMax(row: PrRow | null, unit: string): OneRepMaxPr | null {
    if (!row) return null;
    const weight = this.units.fromKg(row.sets.weightKg, unit);
    return {
      oneRepMax: epleyOneRepMax(weight, row.sets.reps),
      weight,
      reps: row.sets.reps,
      unit,
      date: row.date,
    };
  }

  /** current - previous per metric. Null if either period has no data. */
  private computeDeltas(
    current: PrPeriod,
    previous: PrPeriod,
  ): PrDeltas | null {
    if (
      !current.heaviestSet ||
      !current.highestVolumeSet ||
      !current.bestOneRepMax ||
      !previous.heaviestSet ||
      !previous.highestVolumeSet ||
      !previous.bestOneRepMax
    ) {
      return null;
    }
    return {
      heaviestWeight: round2(
        current.heaviestSet.weight - previous.heaviestSet.weight,
      ),
      highestVolume: round2(
        current.highestVolumeSet.volume - previous.highestVolumeSet.volume,
      ),
      bestOneRepMax: round2(
        current.bestOneRepMax.oneRepMax - previous.bestOneRepMax.oneRepMax,
      ),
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
