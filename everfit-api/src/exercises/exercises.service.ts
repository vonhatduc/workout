import { Injectable } from '@nestjs/common';
import {
  MUSCLE_GROUP_NAMES,
  MUSCLE_GROUPS,
} from '../config/muscle-groups.config';

/**
 * Resolves muscle groups to their exercises via the config map. Keeps the
 * group->exercise relationship out of stored data so a config change never
 * leaves persisted entries stale.
 */
@Injectable()
export class ExercisesService {
  /** All configured muscle-group names, e.g. ['chest','back',...]. */
  getMuscleGroups(): string[] {
    return MUSCLE_GROUP_NAMES;
  }

  isMuscleGroup(group: string): boolean {
    return Object.prototype.hasOwnProperty.call(MUSCLE_GROUPS, group);
  }

  /** Lowercased exercise names that train a muscle group (empty if unknown). */
  getExercisesForMuscleGroup(group: string): string[] {
    return MUSCLE_GROUPS[group] ?? [];
  }
}
