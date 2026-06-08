import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { UnitsModule } from './units/units.module';
import { ExercisesModule } from './exercises/exercises.module';
import { WorkoutsModule } from './workouts/workouts.module';

@Module({
  imports: [
    ConfigModule,
    // Structured JSON logging with a per-request id. Level/format vary by env:
    // pretty + verbose in dev, JSON at 'info' in prod, silent under test so the
    // suite output stays clean and no pretty-transport worker lingers.
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const env = config.get<string>('nodeEnv') ?? 'development';
        const isDev = env === 'development';
        return {
          pinoHttp: {
            level: env === 'test' ? 'silent' : isDev ? 'debug' : 'info',
            transport: isDev
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
            autoLogging: env !== 'test',
          },
        };
      },
    }),
    // Connect to MongoDB using the URI from config. The default retry behaviour
    // tolerates Mongo not being ready yet (e.g. compose `depends_on` ordering).
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('mongoUri'),
      }),
    }),
    UnitsModule,
    ExercisesModule,
    WorkoutsModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Validate every request payload at the boundary. Registered as a global
    // provider (not in main.ts) so it also applies when tests boot AppModule.
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    // Render every failure as one structured error shape. Global provider (not
    // main.ts) so it also applies when tests boot AppModule.
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule {}
