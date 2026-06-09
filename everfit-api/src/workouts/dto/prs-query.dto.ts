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
  @IsMongoId()
  userId: string;

  @IsString()
  @IsNotEmpty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  exercise: string;

  // Together, from+to define the "current" window; "previous" = the preceding
  // equal-length window. Provide both for comparison.
  @IsOptional()
  @IsUtcDate()
  from?: Date;

  @IsOptional()
  @IsUtcDate()
  to?: Date;

  // Output unit; PRs are computed in kg and converted on output. Default kg.
  @IsOptional()
  @IsIn(SUPPORTED_WEIGHT_UNITS)
  unit?: string;
}
