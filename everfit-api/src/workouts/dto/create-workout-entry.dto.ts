import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { IsUtcDate } from '../../common/is-utc-date.decorator';
import { CreateWorkoutSetDto } from './create-workout-set.dto';

/** A single exercise entry on a given date, with one or more sets. */
export class CreateWorkoutEntryDto {
  @ApiProperty({ example: 'Bench Press' })
  @IsString()
  @IsNotEmpty()
  exerciseName: string;

  // Accept only unambiguous UTC dates (date-only or datetime with Z/offset);
  // an offset-less datetime is rejected (it would be parsed in server-local time).
  @ApiProperty({
    example: '2026-06-09T00:00:00.000Z',
    description: 'ISO-8601 UTC: a date (YYYY-MM-DD) or datetime with Z/offset.',
  })
  @IsUtcDate()
  date: Date;

  @ApiProperty({ type: [CreateWorkoutSetDto] })
  @IsArray()
  @ArrayNotEmpty() // empty sets -> 400
  @ValidateNested({ each: true })
  @Type(() => CreateWorkoutSetDto)
  sets: CreateWorkoutSetDto[];

  // Optional idempotency key for duplicate/concurrent submits.
  @ApiPropertyOptional({ example: 'client-uuid-1' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  idempotencyKey?: string;
}
