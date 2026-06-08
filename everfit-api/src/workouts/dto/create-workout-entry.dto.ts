import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDate,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { CreateWorkoutSetDto } from './create-workout-set.dto';

/** A single exercise entry on a given date, with one or more sets. */
export class CreateWorkoutEntryDto {
  @IsString()
  @IsNotEmpty()
  exerciseName: string;

  // ISO string -> Date (transform); @IsDate rejects missing/invalid dates.
  @Type(() => Date)
  @IsDate()
  date: Date;

  @IsArray()
  @ArrayNotEmpty() // empty sets -> 400
  @ValidateNested({ each: true })
  @Type(() => CreateWorkoutSetDto)
  sets: CreateWorkoutSetDto[];

  // Optional idempotency key for duplicate/concurrent submits.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  idempotencyKey?: string;
}
