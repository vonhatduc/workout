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

describe('Workouts — GET /workouts/history (e2e)', () => {
  let app: INestApplication<App>;
  let mongod: MongoMemoryServer;
  let model: Model<WorkoutEntry>;

  // POST is async (202); under test the inline executor persists synchronously,
  // so a following GET sees the data.
  const post = (entries: unknown[], userId = USER_ID) =>
    request(app.getHttpServer())
      .post('/workouts')
      .send({ userId, entries })
      .expect(202);

  const history = (query: Record<string, unknown>) =>
    request(app.getHttpServer()).get('/workouts/history').query(query);

  const entry = (
    exerciseName: string,
    date: string,
    weight = 100,
    unit = 'kg',
  ) => ({ exerciseName, date, sets: [{ reps: 5, weight, unit }] });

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

  describe('cursor pagination with same-day tie-breaker', () => {
    it('pages through entries sharing one date with no skips or dupes', async () => {
      const sameDay = '2026-06-01T00:00:00.000Z';
      await post([
        entry('Bench Press', sameDay),
        entry('Squat', sameDay),
        entry('Deadlift', sameDay),
        entry('Overhead Press', sameDay),
        entry('Plank', sameDay),
      ]);

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res = await history({
          userId: USER_ID,
          limit: 2,
          ...(cursor ? { cursor } : {}),
        }).expect(200);
        res.body.items.forEach((i: any) => seen.push(i._id));
        cursor = res.body.nextCursor;
        pages += 1;
        expect(pages).toBeLessThanOrEqual(5); // guard against infinite loop
      } while (cursor);

      expect(seen).toHaveLength(5);
      expect(new Set(seen).size).toBe(5); // every entry exactly once
      expect(pages).toBe(3); // 2 + 2 + 1
    });
  });

  describe('exercise prefix filter (escaped, index-friendly)', () => {
    beforeEach(async () => {
      await post([
        entry('Bench Press', '2026-06-01T00:00:00.000Z'),
        entry('Incline Bench Press', '2026-06-02T00:00:00.000Z'),
        entry('Squat', '2026-06-03T00:00:00.000Z'),
      ]);
    });

    it('matches by prefix only', async () => {
      const res = await history({ userId: USER_ID, exercise: 'bench' }).expect(
        200,
      );
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].exerciseName).toBe('Bench Press');
    });

    it('treats regex metacharacters literally (no injection, no 500)', async () => {
      const res = await history({ userId: USER_ID, exercise: '.*' }).expect(200);
      expect(res.body.items).toHaveLength(0); // ".*" is literal -> matches nothing
      expect(res.body.message).toBeDefined();

      await history({ userId: USER_ID, exercise: 'bench(' }).expect(200); // does not crash
    });
  });

  describe('muscle group filter via config map', () => {
    beforeEach(async () => {
      await post([
        entry('Bench Press', '2026-06-01T00:00:00.000Z'), // chest
        entry('Squat', '2026-06-02T00:00:00.000Z'), // legs
      ]);
    });

    it('returns only exercises in the group', async () => {
      const res = await history({
        userId: USER_ID,
        muscleGroup: 'chest',
      }).expect(200);
      expect(res.body.items.map((i: any) => i.exerciseName)).toEqual([
        'Bench Press',
      ]);
    });

    it('rejects an unknown muscle group (400)', async () => {
      await history({ userId: USER_ID, muscleGroup: 'wings' }).expect(400);
    });
  });

  describe('unit conversion on output', () => {
    beforeEach(async () => {
      await post([entry('Bench Press', '2026-06-01T00:00:00.000Z', 100, 'kg')]);
    });

    it('keeps the logged unit by default', async () => {
      const res = await history({ userId: USER_ID }).expect(200);
      expect(res.body.items[0].sets[0]).toMatchObject({
        weight: 100,
        unit: 'kg',
      });
    });

    it('converts to the requested unit', async () => {
      const res = await history({ userId: USER_ID, unit: 'lb' }).expect(200);
      // 100 kg -> 220.46 lb; weightKg preserved
      expect(res.body.items[0].sets[0]).toMatchObject({
        weight: 220.46,
        unit: 'lb',
        weightKg: 100,
      });
    });
  });

  describe('date range filter', () => {
    it('returns only entries within [from, to]', async () => {
      await post([
        entry('A', '2026-06-01T00:00:00.000Z'),
        entry('B', '2026-06-15T00:00:00.000Z'),
        entry('C', '2026-06-30T00:00:00.000Z'),
      ]);
      const res = await history({
        userId: USER_ID,
        from: '2026-06-10T00:00:00.000Z',
        to: '2026-06-20T00:00:00.000Z',
      }).expect(200);
      expect(res.body.items.map((i: any) => i.exerciseName)).toEqual(['B']);
    });
  });

  describe('user isolation', () => {
    it('returns only the requesting user’s entries, never another user’s', async () => {
      await post([entry('Bench Press', '2026-06-01T00:00:00.000Z')], USER_ID);
      await post([entry('Squat', '2026-06-01T00:00:00.000Z')], OTHER_USER);

      const res = await history({ userId: USER_ID }).expect(200);
      expect(res.body.items.map((i: any) => i.exerciseName)).toEqual([
        'Bench Press',
      ]);
      // OTHER_USER's Squat must not leak into A's history.
      expect(
        res.body.items.some((i: any) => i.exerciseName === 'Squat'),
      ).toBe(false);
    });
  });

  describe('empty result + validation', () => {
    it('returns 200 with a message when nothing matches', async () => {
      const res = await history({ userId: OTHER_USER }).expect(200);
      expect(res.body.items).toEqual([]);
      expect(res.body.nextCursor).toBeNull();
      expect(res.body.message).toBeDefined();
    });

    it('rejects a bad userId, oversized limit, and malformed cursor', async () => {
      await history({ userId: 'nope' }).expect(400);
      await history({ userId: USER_ID, limit: 999 }).expect(400);
      await history({ userId: USER_ID, cursor: 'not-a-valid-cursor' }).expect(
        400,
      );
    });
  });
});
