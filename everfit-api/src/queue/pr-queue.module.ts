import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrSharedModule } from '../workouts/pr-shared.module';
import { BullPrQueue } from './bull-pr.queue';
import { NoopPrQueue } from './noop-pr.queue';
import { PrComputeProcessor } from './pr-compute.processor';
import { PR_QUEUE, PR_QUEUE_NAME } from './pr-queue.tokens';

/** Mirror of configuration.ts so the module wiring matches the runtime flag. */
function queueEnabled(): boolean {
  if (process.env.QUEUE_ENABLED !== undefined) {
    return process.env.QUEUE_ENABLED === 'true';
  }
  return (process.env.NODE_ENV ?? 'development') !== 'test';
}

/**
 * Provides the PR_QUEUE producer. When enabled, wires BullMQ (connection +
 * 'pr-compute' queue + worker); when disabled, binds a No-op so nothing touches
 * Redis. `forRoot()` decides at boot from the QUEUE_ENABLED / NODE_ENV flag.
 */
@Module({})
export class PrQueueModule {
  static forRoot(): DynamicModule {
    if (!queueEnabled()) {
      return {
        module: PrQueueModule,
        providers: [{ provide: PR_QUEUE, useClass: NoopPrQueue }],
        exports: [PR_QUEUE],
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
        PrSharedModule,
      ],
      providers: [
        PrComputeProcessor,
        { provide: PR_QUEUE, useClass: BullPrQueue },
      ],
      exports: [PR_QUEUE],
    };
  }
}
