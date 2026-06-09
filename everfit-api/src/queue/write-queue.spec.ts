import { Queue } from 'bullmq';
import { WorkoutWriteHandler } from '../workouts/workout-write.handler';
import { BullWriteQueue } from './bull-write.queue';
import { InlineWriteQueue } from './inline-write.queue';
import { PrComputeQueue } from './pr-queue.tokens';
import { WorkoutWriteJob, WRITE_QUEUE_NAME } from './write-queue.tokens';

const job: WorkoutWriteJob = {
  userId: 'u1',
  entries: [
    {
      id: '665f1f77bcf86cd799439011',
      key: 'k1',
      fields: {
        exerciseName: 'Bench Press',
        exerciseNameLower: 'bench press',
        date: new Date('2026-06-01T00:00:00.000Z'),
        sets: [{ reps: 5, weight: 100, unit: 'kg', weightKg: 100 }],
      },
    },
  ],
};

describe('Write queue producers', () => {
  describe('BullWriteQueue', () => {
    it('adds the job with retry/backoff options', async () => {
      const add = jest.fn().mockResolvedValue(undefined);
      await new BullWriteQueue({ add } as unknown as Queue).enqueue(job);

      expect(add).toHaveBeenCalledTimes(1);
      const [name, payload, opts] = add.mock.calls[0] as [
        string,
        unknown,
        { attempts: number; removeOnComplete: boolean },
      ];
      expect(name).toBe(WRITE_QUEUE_NAME);
      expect(payload).toBe(job);
      expect(opts.attempts).toBe(3);
      expect(opts.removeOnComplete).toBe(true);
    });
  });

  describe('InlineWriteQueue', () => {
    it('persists synchronously, then refreshes the PR read-model per exercise', async () => {
      const persist = jest.fn().mockResolvedValue(['bench press']);
      const handler = { persist } as unknown as WorkoutWriteHandler;
      const enqueue = jest.fn().mockResolvedValue(undefined);
      const prQueue = { enqueue } as PrComputeQueue;

      await new InlineWriteQueue(handler, prQueue).enqueue(job);

      expect(persist).toHaveBeenCalledWith(job);
      expect(enqueue).toHaveBeenCalledWith({
        userId: 'u1',
        exerciseNameLower: 'bench press',
      });
    });
  });
});
