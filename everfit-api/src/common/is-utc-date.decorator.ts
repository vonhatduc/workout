import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Unambiguous UTC date handling at the API boundary.
 *
 * Why: `new Date('2026-06-01T10:00:00')` (a datetime WITHOUT an offset) is parsed
 * in the *server's* local timezone — so the same payload yields different instants
 * on different machines (host vs Docker vs CI). We refuse that ambiguity instead of
 * silently guessing. Accepted forms:
 *   - date only:           2026-06-01            (interpreted as UTC midnight)
 *   - datetime with zone:  2026-06-01T10:00:00Z  or  ...+07:00
 * Everything else (offset-less datetime, garbage) is rejected with a 400.
 */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME_TZ =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Parse an accepted string into a Date (always an unambiguous UTC instant).
 * On any unaccepted/invalid input, returns the value UNCHANGED so the paired
 * validator fails with a meaningful message (rather than coercing/guessing).
 */
export function parseUtcDate(value: unknown): unknown {
  if (typeof value !== 'string') return value; // already a Date, or undefined
  const s = value.trim();
  if (!DATE_ONLY.test(s) && !DATE_TIME_TZ.test(s)) return value;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? value : d;
}

function IsUtcDateConstraint(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isUtcDate',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          // After the Transform below, an accepted input is a valid Date.
          return value instanceof Date && !Number.isNaN(value.getTime());
        },
        defaultMessage(): string {
          return `${propertyName} must be an ISO-8601 UTC date: a date (YYYY-MM-DD) or a datetime with a timezone offset/Z (e.g. 2026-06-01T10:00:00Z)`;
        },
      },
    });
  };
}

/**
 * Field decorator: transform an accepted ISO-8601 string to a UTC Date and
 * validate it. Compose with `@IsOptional()` for optional fields.
 */
export function IsUtcDate(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => parseUtcDate(value)),
    IsUtcDateConstraint(validationOptions),
  );
}
