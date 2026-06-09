import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrComputeJob, PrComputeQueue, PR_QUEUE_NAME } from './pr-queue.tokens';

/**
 * Real producer: pushes a PR-precompute job onto the BullMQ queue. The jobId is
 * the (user, exercise) pair so a burst of writes for the same exercise collapses
 * to one pending job (de-dupe), and failed jobs retry with backoff.
 */
@Injectable()
export class BullPrQueue implements PrComputeQueue {
  constructor(@InjectQueue(PR_QUEUE_NAME) private readonly queue: Queue) {}

  async enqueue(job: PrComputeJob): Promise<void> {
    await this.queue.add(PR_QUEUE_NAME, job, {
      // BullMQ forbids ':' in a custom jobId, so use '__' as the separator.
      jobId: `${job.userId}__${job.exerciseNameLower}`,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      removeOnFail: 100,
    });
  }
}
