import { Queue } from 'bullmq';
import { BullPrQueue } from './bull-pr.queue';
import { NoopPrQueue } from './noop-pr.queue';
import { PR_QUEUE_NAME } from './pr-queue.tokens';

describe('PR queue producers', () => {
  describe('NoopPrQueue', () => {
    it('resolves without doing anything (queue disabled / tests)', async () => {
      await expect(new NoopPrQueue().enqueue()).resolves.toBeUndefined();
    });
  });

  describe('BullPrQueue', () => {
    it('adds a job keyed by (user, exercise) so a burst de-dupes to one', async () => {
      const add = jest.fn().mockResolvedValue(undefined);
      const queue = { add } as unknown as Queue;

      await new BullPrQueue(queue).enqueue({
        userId: 'u1',
        exerciseNameLower: 'bench press',
      });

      expect(add).toHaveBeenCalledTimes(1);
      const [name, payload, opts] = add.mock.calls[0] as [
        string,
        unknown,
        { jobId: string; attempts: number; removeOnComplete: boolean },
      ];
      expect(name).toBe(PR_QUEUE_NAME);
      expect(payload).toEqual({
        userId: 'u1',
        exerciseNameLower: 'bench press',
      });
      // Same (user, exercise) -> same jobId -> collapses a burst into one pending job.
      // '__' (not ':') because BullMQ forbids a colon in custom job ids.
      expect(opts.jobId).toBe('u1__bench press');
      expect(opts.attempts).toBe(3);
      expect(opts.removeOnComplete).toBe(true);
    });
  });
});
