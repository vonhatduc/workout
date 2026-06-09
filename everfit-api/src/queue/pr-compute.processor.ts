import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Types } from 'mongoose';
import { Logger } from 'nestjs-pino';
import { PrAggregatorService } from '../workouts/pr-aggregator.service';
import { PersonalRecordRepository } from '../workouts/personal-record.repository';
import { PrComputeJob, PR_QUEUE_NAME } from './pr-queue.tokens';

/**
 * Consumes PR-precompute jobs: recompute the all-time PRs for one (user, exercise)
 * via the shared aggregation and upsert the read-model. A full recompute makes the
 * job idempotent and self-healing — re-running it always converges to the truth.
 */
@Processor(PR_QUEUE_NAME)
export class PrComputeProcessor extends WorkerHost {
  constructor(
    private readonly aggregator: PrAggregatorService,
    private readonly repo: PersonalRecordRepository,
    private readonly logger: Logger,
  ) {
    super();
  }

  async process(job: Job<PrComputeJob>): Promise<void> {
    const { userId, exerciseNameLower } = job.data;
    const oid = new Types.ObjectId(userId);
    const prs = await this.aggregator.computePRs({
      userId: oid,
      exerciseNameLower,
    });
    await this.repo.upsert(oid, exerciseNameLower, prs);
    this.logger.log(
      `PR read-model updated for ${userId} / ${exerciseNameLower}`,
    );
  }
}
