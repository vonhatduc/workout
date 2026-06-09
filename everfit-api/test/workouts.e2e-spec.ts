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

// A valid entry we clone and mutate to build invalid payloads.
const validEntry = () => ({
  exerciseName: 'Bench Press',
  date: '2026-06-01T00:00:00.000Z',
  sets: [{ reps: 5, weight: 100, unit: 'kg' }],
});

describe('Workouts — POST /workouts (e2e)', () => {
  let app: INestApplication<App>;
  let mongod: MongoMemoryServer;
  let model: Model<WorkoutEntry>;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    // configuration.ts reads this; dotenv won't override an already-set env var.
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

  describe('valid bulk logging + normalization', () => {
    it('inserts many entries in one request and normalizes weight to kg', async () => {
      const res = await request(app.getHttpServer())
        .post('/workouts')
        .send({
          userId: USER_ID,
          entries: [
            validEntry(), // 100 kg
            {
              exerciseName: 'Deadlift',
              date: '2026-06-02T00:00:00.000Z',
              sets: [{ reps: 3, weight: 225, unit: 'lb' }],
            },
          ],
        })
        .expect(201);

      expect(res.body.count).toBe(2);
      expect(res.body.entries).toHaveLength(2);
      expect(res.body.entries.every((e: any) => e.deduplicated === false)).toBe(
        true,
      );
      // kg stays as-is; 225 lb -> 102.06 kg (2dp)
      expect(res.body.entries[0].sets[0].weightKg).toBe(100);
      expect(res.body.entries[1].sets[0].weightKg).toBe(102.06);
      // original value+unit preserved
      expect(res.body.entries[1].sets[0].weight).toBe(225);
      expect(res.body.entries[1].sets[0].unit).toBe('lb');
      // normalized lowercase name stored
      expect(res.body.entries[1].exerciseNameLower).toBe('deadlift');

      expect(await model.countDocuments({})).toBe(2);
    });
  });

  describe('validation rejects bad payloads (400)', () => {
    const cases: Record<string, unknown> = {
      'empty sets': { ...validEntry(), sets: [] },
      'zero reps': {
        ...validEntry(),
        sets: [{ reps: 0, weight: 100, unit: 'kg' }],
      },
      'negative weight': {
        ...validEntry(),
        sets: [{ reps: 5, weight: -100, unit: 'kg' }],
      },
      'bad unit': {
        ...validEntry(),
        sets: [{ reps: 5, weight: 100, unit: 'stone' }],
      },
      'missing date': { exerciseName: 'Bench Press', sets: validEntry().sets },
      'invalid date': { ...validEntry(), date: 'not-a-date' },
    };

    it.each(Object.entries(cases))('rejects %s', async (_name, entry) => {
      await request(app.getHttpServer())
        .post('/workouts')
        .send({ userId: USER_ID, entries: [entry] })
        .expect(400);
      expect(await model.countDocuments({})).toBe(0);
    });

    it('rejects a non-ObjectId userId', async () => {
      await request(app.getHttpServer())
        .post('/workouts')
        .send({ userId: 'not-an-id', entries: [validEntry()] })
        .expect(400);
    });

    it('rejects an empty entries array', async () => {
      await request(app.getHttpServer())
        .post('/workouts')
        .send({ userId: USER_ID, entries: [] })
        .expect(400);
    });
  });

  describe('timezone handling — only unambiguous UTC dates are accepted', () => {
    it('rejects an offset-less datetime (server-local-timezone trap) with 400', async () => {
      await request(app.getHttpServer())
        .post('/workouts')
        .send({
          userId: USER_ID,
          entries: [{ ...validEntry(), date: '2026-06-01T10:00:00' }],
        })
        .expect(400);
      expect(await model.countDocuments({})).toBe(0);
    });

    it('accepts a date-only value and stores it as UTC midnight', async () => {
      const res = await request(app.getHttpServer())
        .post('/workouts')
        .send({
          userId: USER_ID,
          entries: [{ ...validEntry(), date: '2026-06-05' }],
        })
        .expect(201);
      expect(res.body.entries[0].date).toBe('2026-06-05T00:00:00.000Z');
    });

    it('accepts a datetime with a numeric offset, normalizing to UTC', async () => {
      const res = await request(app.getHttpServer())
        .post('/workouts')
        .send({
          userId: USER_ID,
          entries: [{ ...validEntry(), date: '2026-06-01T17:00:00+07:00' }],
        })
        .expect(201);
      // 17:00 +07:00 == 10:00 UTC
      expect(res.body.entries[0].date).toBe('2026-06-01T10:00:00.000Z');
    });
  });

  describe('idempotency', () => {
    it('returns the existing entry on a duplicate (userId, key) instead of inserting twice', async () => {
      const payload = {
        userId: USER_ID,
        entries: [{ ...validEntry(), idempotencyKey: 'client-uuid-1' }],
      };

      const first = await request(app.getHttpServer())
        .post('/workouts')
        .send(payload)
        .expect(201);
      expect(first.body.entries[0].deduplicated).toBe(false);

      const second = await request(app.getHttpServer())
        .post('/workouts')
        .send(payload)
        .expect(201);
      expect(second.body.entries[0].deduplicated).toBe(true);

      // same document returned, and only one persisted
      expect(second.body.entries[0]._id).toBe(first.body.entries[0]._id);
      expect(await model.countDocuments({})).toBe(1);
    });

    it('survives a real race: N concurrent identical submits -> exactly one entry', async () => {
      const payload = {
        userId: USER_ID,
        entries: [{ ...validEntry(), idempotencyKey: 'race-key-1' }],
      };
      const N = 10;

      // Fire all submits at once — the unique partial index + E11000 catch is
      // what makes only one win the insert; the rest dedup to it.
      const responses = await Promise.all(
        Array.from({ length: N }, () =>
          request(app.getHttpServer()).post('/workouts').send(payload),
        ),
      );

      responses.forEach((r) => expect(r.status).toBe(201));
      const ids = responses.map((r) => r.body.entries[0]._id as string);
      expect(new Set(ids).size).toBe(1); // everyone resolved to the same entry
      expect(await model.countDocuments({})).toBe(1); // exactly one persisted
      // Exactly one request performed the insert; the others deduplicated.
      const inserts = responses.filter(
        (r) => r.body.entries[0].deduplicated === false,
      );
      expect(inserts).toHaveLength(1);
    });
  });
});
