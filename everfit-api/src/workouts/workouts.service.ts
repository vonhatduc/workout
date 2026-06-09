import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { UnitsService } from '../units/units.service';
import { ExercisesService } from '../exercises/exercises.service';
import { escapeRegex } from '../common/escape-regex.util';
import { decodeCursor, encodeCursor } from '../common/cursor.util';
import { epleyOneRepMax } from '../common/one-rep-max.util';
import { WEIGHT_DECIMAL_PLACES } from '../config/units.config';
import { WORKOUT_WRITE_QUEUE } from '../queue/write-queue.tokens';
import type { EntryFields, WriteQueue } from '../queue/write-queue.tokens';
import { PrAggregatorService, PrRow, PrSet } from './pr-aggregator.service';
import { PersonalRecordRepository } from './personal-record.repository';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { CreateWorkoutEntryDto } from './dto/create-workout-entry.dto';
import { HistoryQueryDto } from './dto/history-query.dto';
import { PrsQueryDto } from './dto/prs-query.dto';
import {
  WorkoutEntry,
  WorkoutEntryDocument,
} from './schemas/workout-entry.schema';

/** Response to an accepted (async) write. The entries are persisted by a worker. */
export interface AcceptedWorkoutsResult {
  accepted: number;
  entries: { _id: string; exerciseName: string; status: 'accepted' }[];
}

export interface HistoryResult {
  items: Record<string, unknown>[];
  count: number;
  nextCursor: string | null;
  message?: string;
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
    private readonly aggregator: PrAggregatorService,
    private readonly prRepo: PersonalRecordRepository,
    @Inject(WORKOUT_WRITE_QUEUE) private readonly writeQueue: WriteQueue,
  ) {}

  /**
   * Accept one or many entries for async persistence. We validate + normalize to kg
   * + pre-generate each entry's _id here (so the 202 can return ids), then hand the
   * batch to the write queue. A worker persists it (and refreshes the PR read-model);
   * the entries become visible via GET history shortly after — eventual consistency.
   */
  async create(dto: CreateWorkoutsDto): Promise<AcceptedWorkoutsResult> {
    const entries = dto.entries.map((entry) => ({
      id: new Types.ObjectId().toHexString(),
      fields: this.buildFields(entry),
      key: entry.idempotencyKey,
    }));

    await this.writeQueue.enqueue({ userId: dto.userId, entries });

    return {
      accepted: entries.length,
      entries: entries.map((e) => ({
        _id: e.id,
        exerciseName: e.fields.exerciseName,
        status: 'accepted',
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

    const hasRange = Boolean(query.from || query.to);

    // All-time query (no range): prefer the precomputed read-model (O(1)); fall
    // back to the live aggregation if the worker hasn't filled it yet. Ranged
    // queries always run live — the read-model only holds all-time PRs.
    let currentPrs: PrSet | null = null;
    if (!hasRange) {
      currentPrs = await this.prRepo.findPrs(userId, exerciseNameLower);
    }
    if (!currentPrs) {
      const currentMatch: Record<string, unknown> = {
        userId,
        exerciseNameLower,
      };
      if (query.from || query.to) {
        const range: { $gte?: Date; $lte?: Date } = {};
        if (query.from) range.$gte = query.from;
        if (query.to) range.$lte = query.to;
        currentMatch.date = range;
      }
      currentPrs = await this.aggregator.computePRs(currentMatch);
    }

    const current = this.shapePeriod(
      currentPrs,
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
        await this.aggregator.computePRs({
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

  private shapePeriod(
    raw: PrSet,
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
}
