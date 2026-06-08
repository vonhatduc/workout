/**
 * Seed script — inserts SEED_COUNT (default 50,000) workout entries for one user
 * so we can demonstrate the indexes, history pagination, and PR aggregation at scale.
 *
 *   npm run seed                 # 50k entries for the default user
 *   SEED_COUNT=100000 npm run seed
 *
 * It boots a Nest application context (not an HTTP server) to REUSE the real
 * Mongoose model + UnitsService.toKg, so seeded data is normalized exactly like
 * the production write path. Deterministic: same inputs -> same data (a fixed
 * anchor date + a small seeded PRNG, no wall-clock dependency).
 */
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Logger } from 'nestjs-pino';
import { Model, Types } from 'mongoose';
import { AppModule } from './app.module';
import { UnitsService } from './units/units.service';
import { MUSCLE_GROUPS } from './config/muscle-groups.config';
import {
  WorkoutEntry,
  WorkoutEntryDocument,
} from './workouts/schemas/workout-entry.schema';

const SEED_COUNT = parseInt(process.env.SEED_COUNT ?? '50000', 10);
const SEED_USER_ID = process.env.SEED_USER_ID ?? '665f1f77bcf86cd799439011';
const BATCH_SIZE = 5000;
// Fixed anchor so runs are reproducible regardless of when they execute.
const ANCHOR = Date.UTC(2025, 0, 1); // 2025-01-01
const DAY_MS = 24 * 60 * 60 * 1000;

/** Lowercased exercise names from the muscle-group config (single source of truth). */
const EXERCISES = Object.values(MUSCLE_GROUPS).flat();

/** Tiny deterministic PRNG (mulberry32) — reproducible pseudo-randomness. */
function makeRng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function titleCase(name: string): string {
  return name.replace(/\b\w/g, (c) => c.toUpperCase());
}

async function seed() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  const logger = app.get(Logger);
  app.enableShutdownHooks();

  const model = app.get<Model<WorkoutEntryDocument>>(
    getModelToken(WorkoutEntry.name),
  );
  const units = app.get(UnitsService);
  const config = app.get(ConfigService);
  const userId = new Types.ObjectId(SEED_USER_ID);
  const rng = makeRng(0x9e3779b9);

  logger.log(
    `Seeding ${SEED_COUNT} entries for user ${SEED_USER_ID} -> ${config.get('mongoUri')}`,
  );
  const started = process.hrtime.bigint();

  let inserted = 0;
  while (inserted < SEED_COUNT) {
    const batch = Math.min(BATCH_SIZE, SEED_COUNT - inserted);
    const docs = Array.from({ length: batch }, (_v, i) => {
      const n = inserted + i;
      const lower = EXERCISES[n % EXERCISES.length];
      // Spread dates across ~18 months, deterministically by index.
      const date = new Date(ANCHOR + (n % 540) * DAY_MS);
      const setCount = 1 + Math.floor(rng() * 3); // 1..3 sets
      const sets = Array.from({ length: setCount }, () => {
        const reps = 1 + Math.floor(rng() * 12); // 1..12
        const usesLb = rng() < 0.3; // ~30% logged in lb to exercise normalization
        const unit = usesLb ? 'lb' : 'kg';
        const weight = usesLb
          ? 45 + Math.floor(rng() * 360) // 45..405 lb
          : 20 + Math.floor(rng() * 180); // 20..200 kg
        return { reps, weight, unit, weightKg: units.toKg(weight, unit) };
      });
      return {
        userId,
        exerciseName: titleCase(lower),
        exerciseNameLower: lower,
        date,
        sets,
      };
    });

    await model.insertMany(docs, { ordered: false });
    inserted += batch;
    logger.log(`  inserted ${inserted}/${SEED_COUNT}`);
  }

  const total = await model.countDocuments({ userId });
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  logger.log(
    `Done: ${inserted} inserted in ${elapsedMs.toFixed(0)}ms. Total for user: ${total}.`,
  );

  await app.close(); // graceful: closes the Mongoose connection
}

void seed();
