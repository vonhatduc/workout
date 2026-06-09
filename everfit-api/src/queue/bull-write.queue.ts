import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import {
  WorkoutWriteJob,
  WriteQueue,
  WRITE_QUEUE_NAME,
} from './write-queue.tokens';

/** Real producer: pushes the accepted write job onto the BullMQ queue. */
@Injectable()
export class BullWriteQueue implements WriteQueue {
  constructor(@InjectQueue(WRITE_QUEUE_NAME) private readonly queue: Queue) {}

  async enqueue(job: WorkoutWriteJob): Promise<void> {
    await this.queue.add(WRITE_QUEUE_NAME, job, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      removeOnFail: 100,
    });
  }
}
