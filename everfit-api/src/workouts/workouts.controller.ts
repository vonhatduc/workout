import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateWorkoutsDto } from './dto/create-workouts.dto';
import { HistoryQueryDto } from './dto/history-query.dto';
import { PrsQueryDto } from './dto/prs-query.dto';
import { WorkoutsService } from './workouts.service';

@ApiTags('workouts')
@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  /**
   * Accept one or many workout entries (bulk). Returns 202 with the assigned ids;
   * a worker persists them asynchronously (visible via GET history shortly after).
   */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Accept workout entries (async, normalized to kg) — returns 202',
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
