import { parseUtcDate } from './is-utc-date.decorator';

describe('parseUtcDate (boundary UTC date handling)', () => {
  const asDate = (v: unknown): Date => {
    expect(v).toBeInstanceOf(Date);
    return v as Date;
  };

  describe('accepts unambiguous forms -> UTC Date', () => {
    it('date-only is treated as UTC midnight', () => {
      const d = asDate(parseUtcDate('2026-06-01'));
      expect(d.toISOString()).toBe('2026-06-01T00:00:00.000Z');
    });

    it('datetime with Z', () => {
      const d = asDate(parseUtcDate('2026-06-01T10:00:00Z'));
      expect(d.toISOString()).toBe('2026-06-01T10:00:00.000Z');
    });

    it('datetime with a numeric offset is normalized to the same UTC instant', () => {
      const d = asDate(parseUtcDate('2026-06-01T17:00:00+07:00'));
      expect(d.toISOString()).toBe('2026-06-01T10:00:00.000Z');
    });

    it('datetime with milliseconds + Z', () => {
      const d = asDate(parseUtcDate('2026-06-01T10:00:00.250Z'));
      expect(d.toISOString()).toBe('2026-06-01T10:00:00.250Z');
    });
  });

  describe('rejects ambiguous/invalid input (returns it unchanged so validation fails)', () => {
    it('offset-less datetime — the server-local-timezone trap', () => {
      // No Z / offset: would otherwise be parsed in the server timezone.
      expect(parseUtcDate('2026-06-01T10:00:00')).toBe('2026-06-01T10:00:00');
    });

    it('garbage string', () => {
      expect(parseUtcDate('not-a-date')).toBe('not-a-date');
    });

    it('space-separated (non-ISO) datetime', () => {
      expect(parseUtcDate('2026-06-01 10:00:00Z')).toBe('2026-06-01 10:00:00Z');
    });
  });

  describe('pass-through for non-strings', () => {
    it('leaves undefined untouched (so @IsOptional can skip it)', () => {
      expect(parseUtcDate(undefined)).toBeUndefined();
    });

    it('leaves an existing Date untouched', () => {
      const now = new Date('2026-06-01T00:00:00.000Z');
      expect(parseUtcDate(now)).toBe(now);
    });
  });
});
