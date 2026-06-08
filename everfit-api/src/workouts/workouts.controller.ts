import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { HistoryQueryDto } from './dto/history-query.dto';
import { PrsQueryDto } from './dto/prs-query.dto';
import { WorkoutsService } from './workouts.service';

@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  /** Log one or many workout entries (bulk). Returns each entry + a `deduplicated` flag. */
  @Post()
  create(@Body() dto: CreateWorkoutsDto) {
    return this.workouts.create(dto);
  }

  /** Browse a user's history with filters, unit conversion, and cursor pagination. */
  @Get('history')
  history(@Query() query: HistoryQueryDto) {
    return this.workouts.findHistory(query);
  }

  /** Personal records for a user + exercise, with optional range comparison. */
  @Get('prs')
  prs(@Query() query: PrsQueryDto) {
    return this.workouts.getPersonalRecords(query);
  }
}
