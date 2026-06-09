import { Types } from 'mongoose';
import { PrSet } from './pr-aggregator.service';
import { PersonalRecordRepository } from './personal-record.repository';

describe('PersonalRecordRepository (read-model mapping)', () => {
  const userId = new Types.ObjectId('665f1f77bcf86cd799439011');
  const date = new Date('2026-06-01T00:00:00.000Z');

  const row = (reps: number, weightKg: number) => ({
    date,
    sets: { reps, weight: 0, unit: 'kg', weightKg },
  });

  describe('upsert', () => {
    it('maps each PrRow to a minimal snapshot and upserts on (user, exercise)', async () => {
      const updateOne = jest.fn().mockResolvedValue(undefined);
      const repo = new PersonalRecordRepository({ updateOne } as never);

      const prs: PrSet = {
        heaviest: row(3, 110),
        volume: row(10, 90),
        oneRepMax: null,
      };
      await repo.upsert(userId, 'bench press', prs);

      expect(updateOne).toHaveBeenCalledTimes(1);
      const [filter, update, opts] = updateOne.mock.calls[0] as [
        Record<string, unknown>,
        { $set: Record<string, unknown> },
        { upsert: boolean },
      ];
      expect(filter).toEqual({ userId, exerciseNameLower: 'bench press' });
      expect(opts.upsert).toBe(true);
      expect(update.$set).toEqual({
        heaviest: { reps: 3, weightKg: 110, date },
        volume: { reps: 10, weightKg: 90, date },
        oneRepMax: null, // absent metric stored as null
      });
    });
  });

  describe('findPrs', () => {
    it('maps a stored doc back to the aggregation PrRow shape', async () => {
      const doc = {
        heaviest: { reps: 3, weightKg: 110, date },
        volume: null,
        oneRepMax: { reps: 5, weightKg: 100, date },
      };
      const findOne = jest.fn().mockReturnValue({
        lean: () => Promise.resolve(doc),
      });
      const repo = new PersonalRecordRepository({ findOne } as never);

      const prs = await repo.findPrs(userId, 'bench press');
      expect(prs?.heaviest?.sets).toEqual({
        reps: 3,
        weight: 0,
        unit: 'kg',
        weightKg: 110,
      });
      expect(prs?.heaviest?.date).toBe(date);
      expect(prs?.volume).toBeNull();
      expect(prs?.oneRepMax?.sets.weightKg).toBe(100);
    });

    it('returns null when the read-model has no doc yet (caller falls back to live)', async () => {
      const findOne = jest.fn().mockReturnValue({
        lean: () => Promise.resolve(null),
      });
      const repo = new PersonalRecordRepository({ findOne } as never);

      await expect(repo.findPrs(userId, 'squat')).resolves.toBeNull();
    });
  });
});
