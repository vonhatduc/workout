/** DI token for the write producer (Bull when enabled, inline when disabled). */
export const WORKOUT_WRITE_QUEUE = 'WORKOUT_WRITE_QUEUE';

/** Name of the BullMQ queue carrying workout-write jobs. */
export const WRITE_QUEUE_NAME = 'workout-write';

/** Server-built, normalized entry fields (weight already converted to kg). */
export interface EntryFields {
  exerciseName: string;
  exerciseNameLower: string;
  date: Date;
  sets: { reps: number; weight: number; unit: string; weightKg: number }[];
}

/** One entry to persist. `id` is pre-generated at the API so the 202 can return it. */
export interface WorkoutWriteEntry {
  id: string;
  fields: EntryFields;
  key?: string;
}

/** A batch of entries accepted for one user, to be persisted by the worker. */
export interface WorkoutWriteJob {
  userId: string;
  entries: WorkoutWriteEntry[];
}

/**
 * Producer abstraction. `POST /workouts` calls `enqueue` and returns 202 — it does
 * not know whether a real queue persists asynchronously (prod) or the inline
 * executor persists synchronously (tests / QUEUE_ENABLED=false).
 */
export interface WriteQueue {
  enqueue(job: WorkoutWriteJob): Promise<void>;
}
