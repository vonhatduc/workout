/**
 * Muscle-group configuration: maps a muscle group to the (lowercased) exercise
 * names that train it. This is the single source of truth, kept OUT of the stored
 * workout data — so changing the map never leaves persisted entries stale, and a
 * history query resolves muscle groups live via this config.
 *
 * Adding/retagging an exercise is a config-only change here.
 */
export type MuscleGroupRegistry = Record<string, string[]>;

export const MUSCLE_GROUPS: MuscleGroupRegistry = {
  chest: [
    'bench press',
    'incline bench press',
    'dumbbell press',
    'chest fly',
    'push up',
  ],
  back: ['deadlift', 'pull up', 'barbell row', 'lat pulldown', 'seated row'],
  legs: [
    'squat',
    'front squat',
    'leg press',
    'lunge',
    'leg curl',
    'leg extension',
  ],
  shoulders: ['overhead press', 'lateral raise', 'arnold press', 'face pull'],
  arms: ['bicep curl', 'hammer curl', 'tricep extension', 'skullcrusher'],
  core: ['plank', 'crunch', 'hanging leg raise', 'russian twist'],
};

/** Valid muscle-group names — derived so DTO validation never drifts from the map. */
export const MUSCLE_GROUP_NAMES: string[] = Object.keys(MUSCLE_GROUPS);
