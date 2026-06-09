import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

async function bootstrap() {
  // bufferLogs holds early logs until the pino logger is attached below, so
  // even bootstrap messages go through the structured logger.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  // Close Nest (and the Mongoose connection) cleanly on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  // Allow browser clients (coach web apps, the Swagger "Try it out" button) to
  // call the API from another origin. Open in dev; lock to known origins in prod.
  app.enableCors();

  // The global ValidationPipe + exception filter are registered as APP_PIPE /
  // APP_FILTER providers in AppModule so they apply consistently in tests too.

  // OpenAPI docs at /docs. DTO schemas are inferred via the @nestjs/swagger
  // CLI plugin (see nest-cli.json), so no manual @ApiProperty is needed.
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Everfit Workout Logging API')
    .setDescription(
      'Log workouts, browse history, and compute personal records.',
    )
    .setVersion('1.0')
    .build();
  SwaggerModule.setup(
    'docs',
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
  );

  const config = app.get(ConfigService);
  const port = config.get<number>('port') ?? 3000;
  await app.listen(port);
}
void bootstrap();
