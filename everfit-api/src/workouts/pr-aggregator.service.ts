import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  WorkoutEntry,
  WorkoutEntryDocument,
} from './schemas/workout-entry.schema';

/** One unwound set with its parent entry date, as returned by the PR aggregation. */
export interface PrRow {
  date: Date;
  sets: { reps: number; weight: number; unit: string; weightKg: number };
}

/** The top set per metric for a given match (each null when no data). */
export interface PrSet {
  heaviest: PrRow | null;
  volume: PrRow | null;
  oneRepMax: PrRow | null;
}

/**
 * Owns the personal-records `$facet` aggregation. Shared by the live read path
 * (WorkoutsService) and the async worker (PrComputeProcessor) so the formula and
 * tie-break rules live in exactly one place.
 */
@Injectable()
export class PrAggregatorService {
  constructor(
    @InjectModel(WorkoutEntry.name)
    private readonly model: Model<WorkoutEntryDocument>,
  ) {}

  /**
   * Run the $facet aggregation over `match`; returns the top set per metric.
   * `$sort {metric:-1, date:1, _id:1}` -> max metric, earliest date on ties.
   * 1RM/volume computed on the normalized `weightKg` so cross-unit lifts compare fairly.
   */
  async computePRs(match: Record<string, unknown>): Promise<PrSet> {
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
}
