import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  @ApiProperty({ example: '665f1f77bcf86cd799439011' })
  @IsMongoId()
  userId: string;

  // Prefix match on the normalized exercise name (escaped in the service).
  @ApiPropertyOptional({ example: 'Bench' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  exercise?: string;

  @ApiPropertyOptional({ example: '2026-06-01T00:00:00.000Z' })
  @IsOptional()
  @IsUtcDate()
  from?: Date;

  @ApiPropertyOptional({ example: '2026-06-30T00:00:00.000Z' })
  @IsOptional()
  @IsUtcDate()
  to?: Date;

  // Validated against the config map so it never drifts from the source of truth.
  @ApiPropertyOptional({ enum: MUSCLE_GROUP_NAMES })
  @IsOptional()
  @IsIn(MUSCLE_GROUP_NAMES)
  muscleGroup?: string;

  // Output conversion unit; default keeps each set's logged unit.
  @ApiPropertyOptional({ enum: SUPPORTED_WEIGHT_UNITS, example: 'kg' })
  @IsOptional()
  @IsIn(SUPPORTED_WEIGHT_UNITS)
  unit?: string;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Opaque cursor from a previous response.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  cursor?: string;
}
