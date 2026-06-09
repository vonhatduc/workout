import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { WorkoutEntry } from './../src/workouts/schemas/workout-entry.schema';

const USER_ID = '665f1f77bcf86cd799439011';
const OTHER_USER = '665f1f77bcf86cd7994390ff';

describe('Workouts — GET /workouts/prs (e2e)', () => {
  let app: INestApplication<App>;
  let mongod: MongoMemoryServer;
  let model: Model<WorkoutEntry>;

  // POST is async (202); the inline executor persists synchronously under test.
  const post = (entries: unknown[]) =>
    request(app.getHttpServer())
      .post('/workouts')
      .send({ userId: USER_ID, entries })
      .expect(202);

  const prs = (query: Record<string, unknown>) =>
    request(app.getHttpServer()).get('/workouts/prs').query(query);

  const bench = (
    date: string,
    reps: number,
    weight: number,
    unit = 'kg',
  ) => ({ exerciseName: 'Bench Press', date, sets: [{ reps, weight, unit }] });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri('everfit_test');
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    model = moduleRef.get<Model<WorkoutEntry>>(getModelToken(WorkoutEntry.name));
  });

  afterEach(async () => {
    await model.deleteMany({});
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('PR selection — each metric picks the right set + date', () => {
    beforeEach(async () => {
      await post([
        bench('2026-06-05T00:00:00.000Z', 5, 100), // 1RM 116.67, vol 500
        bench('2026-06-10T00:00:00.000Z', 3, 110), // heaviest 110, 1RM 121, vol 330
        bench('2026-06-15T00:00:00.000Z', 10, 90), // vol 900 (max), 1RM 120
        bench('2026-06-20T00:00:00.000Z', 8, 100), // 1RM 126.67 (max), vol 800
      ]);
    });

    it('heaviest set = max weight, with its date', async () => {
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
      }).expect(200);
      expect(res.body.current.heaviestSet).toMatchObject({
        weight: 110,
        reps: 3,
        unit: 'kg',
      });
      expect(res.body.current.heaviestSet.date).toContain('2026-06-10');
    });

    it('highest-volume set = max reps×weight, with its date', async () => {
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
      }).expect(200);
      expect(res.body.current.highestVolumeSet).toMatchObject({
        volume: 900,
        weight: 90,
        reps: 10,
      });
      expect(res.body.current.highestVolumeSet.date).toContain('2026-06-15');
    });

    it('best 1RM = max Epley, with its date and exact number', async () => {
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
      }).expect(200);
      // 100 × (1 + 8/30) = 126.67
      expect(res.body.current.bestOneRepMax).toMatchObject({
        oneRepMax: 126.67,
        weight: 100,
        reps: 8,
      });
      expect(res.body.current.bestOneRepMax.date).toContain('2026-06-20');
    });

    it('converts output to the requested unit', async () => {
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
        unit: 'lb',
      }).expect(200);
      // 110 kg -> 242.51 lb
      expect(res.body.current.heaviestSet).toMatchObject({
        weight: 242.51,
        unit: 'lb',
      });
    });
  });

  describe('tie-break — earliest date wins', () => {
    it('returns the earlier date when two sets tie the max', async () => {
      await post([
        bench('2026-07-10T00:00:00.000Z', 1, 120),
        bench('2026-07-01T00:00:00.000Z', 1, 120),
      ]);
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
      }).expect(200);
      expect(res.body.current.heaviestSet.weight).toBe(120);
      expect(res.body.current.heaviestSet.date).toContain('2026-07-01');
    });
  });

  describe('current-vs-previous range comparison', () => {
    it('returns current, previous, and deltas', async () => {
      await post([
        bench('2026-06-10T00:00:00.000Z', 5, 100), // current (June)
        bench('2026-05-15T00:00:00.000Z', 5, 90), // previous (~29d preceding window)
      ]);
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
        from: '2026-06-01T00:00:00.000Z',
        to: '2026-06-30T00:00:00.000Z',
      }).expect(200);

      expect(res.body.current.heaviestSet.weight).toBe(100);
      expect(res.body.previous.heaviestSet.weight).toBe(90);
      expect(res.body.deltas).toMatchObject({
        heaviestWeight: 10,
        highestVolume: 50, // 500 - 450
        bestOneRepMax: 11.67, // 116.67 - 105
      });
    });
  });

  describe('multi-set entry — PRs unwind sets within a single entry', () => {
    it('picks the right set across sets logged in one entry, not per-entry', async () => {
      await post([
        {
          exerciseName: 'Bench Press',
          date: '2026-06-05T00:00:00.000Z',
          sets: [
            { reps: 5, weight: 100, unit: 'kg' }, // 1RM 116.67, vol 500
            { reps: 3, weight: 110, unit: 'kg' }, // heaviest 110, 1RM 121 (max)
            { reps: 10, weight: 90, unit: 'kg' }, // vol 900 (max)
          ],
        },
      ]);
      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
      }).expect(200);

      expect(res.body.current.heaviestSet).toMatchObject({
        weight: 110,
        reps: 3,
      });
      expect(res.body.current.highestVolumeSet).toMatchObject({
        volume: 900,
        weight: 90,
        reps: 10,
      });
      // 110 × (1 + 3/30) = 121 — the best 1RM is the 3×110 set, not the heaviest-volume one.
      expect(res.body.current.bestOneRepMax).toMatchObject({
        oneRepMax: 121,
        weight: 110,
        reps: 3,
      });
    });
  });

  describe('user isolation', () => {
    it('never counts another user’s lifts in the PRs', async () => {
      await post([bench('2026-06-05T00:00:00.000Z', 5, 100)]); // USER_ID: 100 kg
      // OTHER_USER logs a heavier lift on the same exercise + date.
      await request(app.getHttpServer())
        .post('/workouts')
        .send({
          userId: OTHER_USER,
          entries: [bench('2026-06-05T00:00:00.000Z', 5, 200)],
        })
        .expect(202);

      const res = await prs({
        userId: USER_ID,
        exercise: 'Bench Press',
      }).expect(200);
      // Must be A's 100 kg, not B's 200 kg.
      expect(res.body.current.heaviestSet.weight).toBe(100);
    });
  });

  describe('no data + validation', () => {
    it('returns 200 with nulls + message for an exercise with no data', async () => {
      const res = await prs({
        userId: USER_ID,
        exercise: 'Does Not Exist',
      }).expect(200);
      expect(res.body.current.heaviestSet).toBeNull();
      expect(res.body.current.highestVolumeSet).toBeNull();
      expect(res.body.current.bestOneRepMax).toBeNull();
      expect(res.body.message).toBeDefined();
    });

    it('rejects missing exercise / bad userId (400)', async () => {
      await prs({ userId: USER_ID }).expect(400); // exercise required
      await prs({ userId: 'nope', exercise: 'Bench Press' }).expect(400);
    });
  });
});
