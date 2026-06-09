import { Injectable } from '@nestjs/common';
import { PrComputeQueue } from './pr-queue.tokens';

/**
 * Bound when the queue is disabled (tests, or QUEUE_ENABLED=false). Enqueue is a
 * no-op, so writes never need Redis and the PR endpoint simply serves live results.
 */
@Injectable()
export class NoopPrQueue implements PrComputeQueue {
  enqueue(): Promise<void> {
    return Promise.resolve();
  }
}
