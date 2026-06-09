import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsNumber, Min } from 'class-validator';
import { SUPPORTED_WEIGHT_UNITS } from '../../config/units.config';

/** One set in a logged entry. `weightKg` is derived server-side, not accepted here. */
export class CreateWorkoutSetDto {
  @ApiProperty({ example: 5 })
  @IsInt()
  @Min(1) // rejects zero/negative reps
  reps: number;

  @ApiProperty({ example: 100 })
  @IsNumber()
  @Min(0) // rejects negative weight; 0 is allowed (bodyweight)
  weight: number;

  // Accept only units declared in the registry — the single source of truth.
  @ApiProperty({ example: 'kg', enum: SUPPORTED_WEIGHT_UNITS })
  @IsIn(SUPPORTED_WEIGHT_UNITS)
  unit: string;
}
