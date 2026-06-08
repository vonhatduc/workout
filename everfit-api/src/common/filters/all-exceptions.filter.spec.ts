import {
  ArgumentsHost,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { AllExceptionsFilter, ErrorResponse } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;

  // Capture whatever the filter writes to the response.
  const run = (exception: unknown): { status: number; body: ErrorResponse } => {
    let status = 0;
    let body: ErrorResponse = {} as ErrorResponse;
    const res = {
      status: (code: number) => {
        status = code;
        return res;
      },
      json: (payload: ErrorResponse) => {
        body = payload;
        return res;
      },
    };
    const host = {
      switchToHttp: () => ({
        getResponse: () => res,
        getRequest: () => ({ url: '/workouts', method: 'POST' }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(exception, host);
    return { status, body };
  };

  beforeEach(() => {
    filter = new AllExceptionsFilter();
    // Silence the expected 5xx error log in this suite.
    jest.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
  });

  it('always emits the full envelope shape', () => {
    const { body } = run(new NotFoundException('Cannot GET /nope'));
    expect(body.statusCode).toBe(404);
    expect(body.error).toBe('Not Found');
    expect(body.message).toBe('Cannot GET /nope');
    expect(body.path).toBe('/workouts');
    expect(body.details).toBeUndefined();
    // ISO timestamp.
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });

  it('maps a ValidationPipe error to 400 with details = the message array', () => {
    const exception = new BadRequestException({
      statusCode: 400,
      message: ['reps must not be less than 1', 'unit must be one of kg, lb'],
      error: 'Bad Request',
    });
    const { status, body } = run(exception);
    expect(status).toBe(400);
    expect(body.error).toBe('Bad Request');
    expect(body.message).toBe('Validation failed');
    expect(body.details).toEqual([
      'reps must not be less than 1',
      'unit must be one of kg, lb',
    ]);
  });

  it('keeps the plain message for a string HttpException', () => {
    const { status, body } = run(new BadRequestException('Invalid cursor'));
    expect(status).toBe(400);
    expect(body.message).toBe('Invalid cursor');
    expect(body.details).toBeUndefined();
  });

  it('maps a Mongo duplicate-key error to 409', () => {
    const { status, body } = run({ code: 11000, message: 'E11000 dup key' });
    expect(status).toBe(409);
    expect(body.error).toBe('Conflict');
    expect(body.message).toBe('Resource already exists');
  });

  it('maps a Mongoose ValidationError/CastError to 400', () => {
    const { status, body } = run({
      name: 'CastError',
      message: 'bad ObjectId',
    });
    expect(status).toBe(400);
    expect(body.message).toBe('Invalid request data');
  });

  it('hides internals for an unknown error: 500 + generic message', () => {
    const { status, body } = run(
      new Error('secret db connection string leaked'),
    );
    expect(status).toBe(500);
    expect(body.error).toBe('Internal Server Error');
    expect(body.message).toBe('Internal server error');
    expect(body.details).toBeUndefined();
    // The real message must never reach the client.
    expect(JSON.stringify(body)).not.toContain('secret');
  });
});
