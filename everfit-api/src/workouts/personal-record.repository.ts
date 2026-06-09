import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PrRow, PrSet } from './pr-aggregator.service';
import {
  PersonalRecord,
  PersonalRecordDocument,
  PrSetSnapshot,
} from './schemas/personal-record.schema';

/** Persists / reads the precomputed PR read-model for one (user, exercise). */
@Injectable()
export class PersonalRecordRepository {
  constructor(
    @InjectModel(PersonalRecord.name)
    private readonly model: Model<PersonalRecordDocument>,
  ) {}

  /** Upsert the all-time PRs for a (user, exercise). Called by the worker. */
  async upsert(
    userId: Types.ObjectId,
    exerciseNameLower: string,
    prs: PrSet,
  ): Promise<void> {
    await this.model.updateOne(
      { userId, exerciseNameLower },
      {
        $set: {
          heaviest: toSnapshot(prs.heaviest),
          volume: toSnapshot(prs.volume),
          oneRepMax: toSnapshot(prs.oneRepMax),
        },
      },
      { upsert: true },
    );
  }

  /**
   * Read the precomputed PRs, mapped back to the aggregation's PrRow shape so the
   * service shapes read-model and live results through one path. Null if not yet
   * computed (caller falls back to the live aggregation).
   */
  async findPrs(
    userId: Types.ObjectId,
    exerciseNameLower: string,
  ): Promise<PrSet | null> {
    const doc = await this.model.findOne({ userId, exerciseNameLower }).lean();
    if (!doc) return null;
    return {
      heaviest: toRow(doc.heaviest),
      volume: toRow(doc.volume),
      oneRepMax: toRow(doc.oneRepMax),
    };
  }
}

function toSnapshot(row: PrRow | null): PrSetSnapshot | null {
  if (!row) return null;
  return { reps: row.sets.reps, weightKg: row.sets.weightKg, date: row.date };
}

function toRow(snap: PrSetSnapshot | null | undefined): PrRow | null {
  if (!snap) return null;
  // weight/unit are unused by shaping (it recomputes weight from weightKg).
  return {
    date: snap.date,
    sets: { reps: snap.reps, weight: 0, unit: 'kg', weightKg: snap.weightKg },
  };
}
