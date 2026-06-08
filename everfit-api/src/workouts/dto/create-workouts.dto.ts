import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsMongoId,
  ValidateNested,
} from 'class-validator';
import { CreateWorkoutEntryDto } from './create-workout-entry.dto';

/** Body of POST /workouts — log one or many entries for a user. */
export class CreateWorkoutsDto {
  @IsMongoId()
  userId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CreateWorkoutEntryDto)
  entries: CreateWorkoutEntryDto[];
}
