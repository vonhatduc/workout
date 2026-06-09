import { Inject, Injectable } from '@nestjs/common';
import { WorkoutWriteHandler } from '../workouts/workout-write.handler';
import { PR_QUEUE } from './pr-queue.tokens';
import type { PrComputeQueue } from './pr-queue.tokens';
import { WorkoutWriteJob, WriteQueue } from './write-queue.tokens';

/**
 * Bound when the queue is disabled (tests, or QUEUE_ENABLED=false). Persists the
 * write SYNCHRONOUSLY in-process — so the same code path runs without Redis, and
 * read-after-write holds in tests — then refreshes the PR read-model (a no-op when
 * the PR queue is also disabled).
 */
@Injectable()
export class InlineWriteQueue implements WriteQueue {
  constructor(
    private readonly handler: WorkoutWriteHandler,
    @Inject(PR_QUEUE) private readonly prQueue: PrComputeQueue,
  ) {}

  async enqueue(job: WorkoutWriteJob): Promise<void> {
    const exercises = await this.handler.persist(job);
    await Promise.all(
      exercises.map((exerciseNameLower) =>
        this.prQueue.enqueue({ userId: job.userId, exerciseNameLower }),
      ),
    );
  }
}
