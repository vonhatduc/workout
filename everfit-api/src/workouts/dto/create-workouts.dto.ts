import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ example: '665f1f77bcf86cd799439011' })
  @IsMongoId()
  userId: string;

  @ApiProperty({ type: [CreateWorkoutEntryDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CreateWorkoutEntryDto)
  entries: CreateWorkoutEntryDto[];
}
