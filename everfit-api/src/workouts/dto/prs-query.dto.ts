import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { IsUtcDate } from '../../common/is-utc-date.decorator';
import { SUPPORTED_WEIGHT_UNITS } from '../../config/units.config';

/** Query params for GET /workouts/prs. PRs are per user + a specific exercise. */
export class PrsQueryDto {
  @ApiProperty({ example: '665f1f77bcf86cd799439011' })
  @IsMongoId()
  userId: string;

  @ApiProperty({ example: 'Bench Press' })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  exercise: string;

  // Together, from+to define the "current" window; "previous" = the preceding
  // equal-length window. Provide both for comparison.
  @ApiPropertyOptional({ example: '2026-06-01T00:00:00.000Z' })
  @IsOptional()
  @IsUtcDate()
  from?: Date;

  @ApiPropertyOptional({ example: '2026-06-30T00:00:00.000Z' })
  @IsOptional()
  @IsUtcDate()
  to?: Date;

  // Output unit; PRs are computed in kg and converted on output. Default kg.
  @ApiPropertyOptional({ enum: SUPPORTED_WEIGHT_UNITS, example: 'kg' })
  @IsOptional()
  @IsIn(SUPPORTED_WEIGHT_UNITS)
  unit?: string;
}
