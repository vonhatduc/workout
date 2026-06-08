import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { HistoryQueryDto } from './dto/history-query.dto';
import { PrsQueryDto } from './dto/prs-query.dto';
import { WorkoutsService } from './workouts.service';

@ApiTags('workouts')
@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  /** Log one or many workout entries (bulk). Returns each entry + a `deduplicated` flag. */
  @Post()
  @ApiOperation({
    summary: 'Log one or many workout entries (bulk), normalized to kg',
  })
  create(@Body() dto: CreateWorkoutsDto) {
    return this.workouts.create(dto);
  }

  /** Browse a user's history with filters, unit conversion, and cursor pagination. */
  @Get('history')
  @ApiOperation({
    summary: 'Browse history with filters, unit conversion, cursor pagination',
  })
  history(@Query() query: HistoryQueryDto) {
    return this.workouts.findHistory(query);
  }

  /** Personal records for a user + exercise, with optional range comparison. */
  @Get('prs')
  @ApiOperation({
    summary:
      'Personal records (heaviest / volume / Epley 1RM) + range comparison',
  })
  prs(@Query() query: PrsQueryDto) {
    return this.workouts.getPersonalRecords(query);
  }
}
