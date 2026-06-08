/**
 * Escape a user-supplied string so it can be used literally inside a RegExp /
 * Mongo `$regex`. Prevents regex injection (e.g. `.*`, `(`, `[`) from altering the
 * query or throwing on malformed patterns.
 */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
