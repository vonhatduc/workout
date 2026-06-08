import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';

/**
 * Opaque keyset-pagination cursor encoding the last item's (date, _id). The `_id`
 * is the tie-breaker so entries sharing a date are never skipped or duplicated
 * across pages. Encoded as base64url JSON — opaque to clients.
 */
export interface Cursor {
  date: Date;
  id: Types.ObjectId;
}

export function encodeCursor(date: Date, id: Types.ObjectId): string {
  const payload = JSON.stringify({ d: date.toISOString(), id: id.toString() });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): Cursor {
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as { d?: string; id?: string };
    if (!parsed.d || !parsed.id || !Types.ObjectId.isValid(parsed.id)) {
      throw new Error('malformed cursor');
    }
    const date = new Date(parsed.d);
    if (Number.isNaN(date.getTime())) {
      throw new Error('malformed cursor date');
    }
    return { date, id: new Types.ObjectId(parsed.id) };
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}
