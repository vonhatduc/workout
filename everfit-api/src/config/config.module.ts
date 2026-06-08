import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import configuration from './configuration';

/**
 * Global configuration module. Exposes `ConfigService` everywhere so no other
 * module needs to touch `process.env`. `envFilePath` lets a local `.env`
 * override defaults; in Docker the values come from the container environment.
 */
@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
      envFilePath: '.env',
    }),
  ],
})
export class ConfigModule {}
