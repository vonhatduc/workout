import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/** The single error shape every failed request returns. */
export interface ErrorResponse {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
  timestamp: string;
  path: string;
}

/** What `resolve()` distills any thrown value down to. */
interface ResolvedError {
  status: number;
  message: string;
  details?: unknown;
}

/** Reason phrases for the statuses this API actually emits. */
const REASON_PHRASES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'Unprocessable Entity',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'Internal Server Error',
};

/**
 * Catches every exception and renders it as one consistent {@link ErrorResponse}.
 *
 * Design goals:
 * - One shape for all failures (validation, not-found, conflicts, crashes).
 * - 5xx never leak internals: clients get a generic message; the real error is logged.
 * - Registered as an APP_FILTER provider (see AppModule) so it also runs under tests.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const { status, message, details } = this.resolve(exception);

    // Log the true error (with stack) for anything we treat as a server fault,
    // since the client response is intentionally generic.
    if (status >= 500) {
      this.logger.error(
        `Unhandled ${status} on ${req.method} ${req.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorResponse = {
      statusCode: status,
      error: REASON_PHRASES[status] ?? 'Error',
      message,
      ...(details !== undefined ? { details } : {}),
      timestamp: new Date().toISOString(),
      path: req.url,
    };

    res.status(status).json(body);
  }

  /** Map any thrown value to a status + safe message (+ optional details). */
  private resolve(exception: unknown): ResolvedError {
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    // Mongo duplicate-key — defence in depth; the service handles idempotency
    // races itself, but any other unique-index hit lands here as a 409.
    if (this.isDuplicateKeyError(exception)) {
      return {
        status: HttpStatus.CONFLICT,
        message: 'Resource already exists',
      };
    }

    // Mongoose validation / cast errors — shouldn't occur (we validate at the
    // boundary) but map to 400 rather than leaking as a 500 if they do.
    const name = this.errorName(exception);
    if (name === 'ValidationError' || name === 'CastError') {
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Invalid request data',
      };
    }

    // Anything else is an unexpected server fault: stay generic on the wire.
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    };
  }

  private fromHttpException(exception: HttpException): ResolvedError {
    const status = exception.getStatus();
    const response = exception.getResponse();

    // String response (e.g. `new BadRequestException('Invalid cursor')`).
    if (typeof response === 'string') {
      return { status, message: response };
    }

    // Object response. ValidationPipe emits `{ message: string[], error, statusCode }`.
    const body = response as { message?: unknown; error?: unknown };
    if (Array.isArray(body.message)) {
      return {
        status,
        message: 'Validation failed',
        details: body.message,
      };
    }

    const message =
      typeof body.message === 'string' ? body.message : exception.message;
    return { status, message };
  }

  private isDuplicateKeyError(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      (err as { code?: number }).code === 11000
    );
  }

  private errorName(err: unknown): string | undefined {
    if (typeof err === 'object' && err !== null) {
      const name = (err as { name?: unknown }).name;
      return typeof name === 'string' ? name : undefined;
    }
    return undefined;
  }
}
