import { Body, Controller, Post } from '@nestjs/common';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { WorkoutsService } from './workouts.service';

@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  /** Log one or many workout entries (bulk). Returns each entry + a `deduplicated` flag. */
  @Post()
  create(@Body() dto: CreateWorkoutsDto) {
    return this.workouts.create(dto);
  }
}
