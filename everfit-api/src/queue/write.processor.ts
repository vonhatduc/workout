import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { Job } from 'bullmq';
import { Logger } from 'nestjs-pino';
import { WorkoutWriteHandler } from '../workouts/workout-write.handler';
import { PR_QUEUE } from './pr-queue.tokens';
import type { PrComputeQueue } from './pr-queue.tokens';
import { WorkoutWriteJob, WRITE_QUEUE_NAME } from './write-queue.tokens';

/**
 * Consumes accepted write jobs: persist to MongoDB, then enqueue a PR-precompute
 * job per exercise touched. BullMQ retries (with backoff) on failure, so an
 * accepted write is durable.
 */
@Processor(WRITE_QUEUE_NAME)
export class WriteProcessor extends WorkerHost {
  constructor(
    private readonly handler: WorkoutWriteHandler,
    @Inject(PR_QUEUE) private readonly prQueue: PrComputeQueue,
    private readonly logger: Logger,
  ) {
    super();
  }

  async process(job: Job<WorkoutWriteJob>): Promise<void> {
    const exercises = await this.handler.persist(job.data);
    await Promise.all(
      exercises.map((exerciseNameLower) =>
        this.prQueue.enqueue({ userId: job.data.userId, exerciseNameLower }),
      ),
    );
    this.logger.log(
      `Persisted ${job.data.entries.length} entr(y/ies) for ${job.data.userId}`,
    );
  }
}
