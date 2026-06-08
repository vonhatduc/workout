import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

const USER_ID = '665f1f77bcf86cd799439011';

/** Every failure must come back as one envelope: statusCode/error/message/timestamp/path. */
describe('Error shape (e2e)', () => {
  let app: INestApplication<App>;
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri('everfit_test');
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  const expectEnvelope = (
    body: Record<string, unknown>,
    statusCode: number,
    error: string,
    path: string,
  ) => {
    expect(body.statusCode).toBe(statusCode);
    expect(body.error).toBe(error);
    expect(typeof body.message).toBe('string');
    expect(typeof body.timestamp).toBe('string');
    expect(new Date(body.timestamp as string).toISOString()).toBe(
      body.timestamp,
    );
    expect(body.path).toBe(path);
  };

  it('POST /workouts with an invalid set -> 400 envelope with validation details', async () => {
    const res = await request(app.getHttpServer())
      .post('/workouts')
      .send({
        userId: USER_ID,
        entries: [
          {
            exerciseName: 'Bench Press',
            date: '2026-06-01T00:00:00.000Z',
            sets: [{ reps: 0, weight: -5, unit: 'kg' }], // reps<1, weight<0
          },
        ],
      })
      .expect(400);

    expectEnvelope(res.body, 400, 'Bad Request', '/workouts');
    expect(res.body.message).toBe('Validation failed');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  it('POST /workouts with an unknown property -> 400 (forbidNonWhitelisted)', async () => {
    const res = await request(app.getHttpServer())
      .post('/workouts')
      .send({ userId: USER_ID, entries: [], hacker: true })
      .expect(400);
    expectEnvelope(res.body, 400, 'Bad Request', '/workouts');
  });

  it('GET /workouts/prs without exercise -> 400 envelope', async () => {
    const res = await request(app.getHttpServer())
      .get('/workouts/prs')
      .query({ userId: USER_ID })
      .expect(400);
    // Path carries the query string here, so assert it with `toContain`.
    expect(res.body.statusCode).toBe(400);
    expect(res.body.error).toBe('Bad Request');
    expect(typeof res.body.message).toBe('string');
    expect(typeof res.body.timestamp).toBe('string');
    expect(res.body.path).toContain('/workouts/prs');
  });

  it('GET /workouts/prs with a bad userId -> 400 envelope', async () => {
    const res = await request(app.getHttpServer())
      .get('/workouts/prs')
      .query({ userId: 'not-an-id', exercise: 'Bench Press' })
      .expect(400);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.error).toBe('Bad Request');
  });

  it('GET /workouts/history with a malformed cursor -> 400 "Invalid cursor"', async () => {
    const res = await request(app.getHttpServer())
      .get('/workouts/history')
      .query({ userId: USER_ID, cursor: '@@not-base64@@' })
      .expect(400);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.message).toBe('Invalid cursor');
    expect(res.body.details).toBeUndefined();
  });

  it('GET an unknown route -> 404 envelope', async () => {
    const res = await request(app.getHttpServer())
      .get('/does-not-exist')
      .expect(404);
    expectEnvelope(res.body, 404, 'Not Found', '/does-not-exist');
  });
});
