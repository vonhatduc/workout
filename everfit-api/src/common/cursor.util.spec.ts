import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { decodeCursor, encodeCursor } from './cursor.util';

describe('cursor.util (keyset pagination cursor)', () => {
  const id = new Types.ObjectId('665f1f77bcf86cd799439011');
  const date = new Date('2026-06-01T12:34:56.000Z');

  it('round-trips: decode(encode(date, id)) returns the original date + id', () => {
    const cursor = encodeCursor(date, id);
    const decoded = decodeCursor(cursor);
    expect(decoded.date.toISOString()).toBe(date.toISOString());
    // _id is the tie-breaker — it must survive the round-trip exactly.
    expect(decoded.id).toBeInstanceOf(Types.ObjectId);
    expect(decoded.id.toString()).toBe(id.toString());
  });

  it('produces an opaque base64url string (no raw JSON leaked)', () => {
    const cursor = encodeCursor(date, id);
    expect(cursor).not.toContain('{');
    expect(cursor).not.toContain(id.toString());
  });

  describe('rejects malformed cursors with BadRequestException', () => {
    const bad: Record<string, string> = {
      'garbage base64': '@@@not-base64@@@',
      'valid base64 but not JSON': Buffer.from('hello', 'utf8').toString(
        'base64url',
      ),
      'JSON missing id': Buffer.from(
        JSON.stringify({ d: date.toISOString() }),
        'utf8',
      ).toString('base64url'),
      'JSON missing date': Buffer.from(
        JSON.stringify({ id: id.toString() }),
        'utf8',
      ).toString('base64url'),
      'id not a valid ObjectId': Buffer.from(
        JSON.stringify({ d: date.toISOString(), id: 'not-an-id' }),
        'utf8',
      ).toString('base64url'),
      'date not parseable': Buffer.from(
        JSON.stringify({ d: 'not-a-date', id: id.toString() }),
        'utf8',
      ).toString('base64url'),
    };

    it.each(Object.entries(bad))('rejects %s', (_name, cursor) => {
      expect(() => decodeCursor(cursor)).toThrow(BadRequestException);
      expect(() => decodeCursor(cursor)).toThrow('Invalid cursor');
    });
  });
});
