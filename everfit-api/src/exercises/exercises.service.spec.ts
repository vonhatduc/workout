import {
  MUSCLE_GROUPS,
  MUSCLE_GROUP_NAMES,
} from '../config/muscle-groups.config';
import { ExercisesService } from './exercises.service';

describe('ExercisesService (muscle-group resolution from config)', () => {
  const service = new ExercisesService();

  describe('getExercisesForMuscleGroup', () => {
    it('resolves a known group to its (lowercased) exercise list', () => {
      const chest = service.getExercisesForMuscleGroup('chest');
      expect(chest).toContain('bench press');
      // Names are lowercased so they match the stored exerciseNameLower.
      expect(chest.every((name) => name === name.toLowerCase())).toBe(true);
    });

    it('returns [] for an unknown group (no throw) — exercises the `?? []` branch', () => {
      expect(service.getExercisesForMuscleGroup('wings')).toEqual([]);
    });
  });

  describe('isMuscleGroup', () => {
    it('is true for a configured group, false otherwise', () => {
      expect(service.isMuscleGroup('chest')).toBe(true);
      expect(service.isMuscleGroup('wings')).toBe(false);
    });
  });

  describe('getMuscleGroups', () => {
    it('returns exactly the keys of the config map (DTO never drifts)', () => {
      expect(service.getMuscleGroups()).toEqual(Object.keys(MUSCLE_GROUPS));
      expect(service.getMuscleGroups()).toBe(MUSCLE_GROUP_NAMES);
    });
  });
});
