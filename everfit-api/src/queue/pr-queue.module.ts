import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrSharedModule } from '../workouts/pr-shared.module';
import { BullPrQueue } from './bull-pr.queue';
import { BullWriteQueue } from './bull-write.queue';
import { InlineWriteQueue } from './inline-write.queue';
import { NoopPrQueue } from './noop-pr.queue';
import { PrComputeProcessor } from './pr-compute.processor';
import { WriteProcessor } from './write.processor';
import { PR_QUEUE, PR_QUEUE_NAME } from './pr-queue.tokens';
import { WORKOUT_WRITE_QUEUE, WRITE_QUEUE_NAME } from './write-queue.tokens';

/** Mirror of configuration.ts so the module wiring matches the runtime flag. */
function queueEnabled(): boolean {
  if (process.env.QUEUE_ENABLED !== undefined) {
    return process.env.QUEUE_ENABLED === 'true';
  }
  return (process.env.NODE_ENV ?? 'development') !== 'test';
}

/**
 * Provides the queue producers used by WorkoutsService:
 *  - WORKOUT_WRITE_QUEUE: accepts writes (POST returns 202; worker persists).
 *  - PR_QUEUE: precomputes the personal-records read-model.
 *
 * Enabled (prod/dev): real BullMQ queues + workers. Disabled (test / QUEUE_ENABLED
 * =false): the write producer persists INLINE (synchronously, no Redis) and the PR
 * producer is a No-op — so the suite runs without Redis and read-after-write holds.
 */
@Module({})
export class PrQueueModule {
  static forRoot(): DynamicModule {
    if (!queueEnabled()) {
      return {
        module: PrQueueModule,
        imports: [PrSharedModule],
        providers: [
          { provide: PR_QUEUE, useClass: NoopPrQueue },
          { provide: WORKOUT_WRITE_QUEUE, useClass: InlineWriteQueue },
        ],
        exports: [PR_QUEUE, WORKOUT_WRITE_QUEUE],
      };
    }

    return {
      module: PrQueueModule,
      imports: [
        BullModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            connection: {
              host: config.get<string>('redisHost'),
              port: config.get<number>('redisPort'),
            },
          }),
        }),
        BullModule.registerQueue({ name: PR_QUEUE_NAME }),
        BullModule.registerQueue({ name: WRITE_QUEUE_NAME }),
        PrSharedModule,
      ],
      providers: [
        PrComputeProcessor,
        WriteProcessor,
        { provide: PR_QUEUE, useClass: BullPrQueue },
        { provide: WORKOUT_WRITE_QUEUE, useClass: BullWriteQueue },
      ],
      exports: [PR_QUEUE, WORKOUT_WRITE_QUEUE],
    };
  }
}
