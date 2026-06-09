import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { IsUtcDate } from '../../common/is-utc-date.decorator';
import { SUPPORTED_WEIGHT_UNITS } from '../../config/units.config';
import { MUSCLE_GROUP_NAMES } from '../../config/muscle-groups.config';

/** Query params for GET /workouts/history. */
export class HistoryQueryDto {
  @IsMongoId()
  userId: string;

  // Prefix match on the normalized exercise name (escaped in the service).
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  exercise?: string;

  @IsOptional()
  @IsUtcDate()
  from?: Date;

  @IsOptional()
  @IsUtcDate()
  to?: Date;

  // Validated against the config map so it never drifts from the source of truth.
  @IsOptional()
  @IsIn(MUSCLE_GROUP_NAMES)
  muscleGroup?: string;

  // Output conversion unit; default keeps each set's logged unit.
  @IsOptional()
  @IsIn(SUPPORTED_WEIGHT_UNITS)
  unit?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  cursor?: string;
}
