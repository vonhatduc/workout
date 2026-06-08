import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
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
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  // Output unit; PRs are computed in kg and converted on output. Default kg.
  @IsOptional()
  @IsIn(SUPPORTED_WEIGHT_UNITS)
  unit?: string;
}
