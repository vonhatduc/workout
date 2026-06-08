import { escapeRegex } from './escape-regex.util';

describe('escapeRegex (regex-injection guard)', () => {
  it('leaves ordinary text (letters, digits, spaces) unchanged', () => {
    expect(escapeRegex('Bench Press 2')).toBe('Bench Press 2');
  });

  it('escapes every regex metacharacter', () => {
    expect(escapeRegex('.*+?^${}()|[]\\')).toBe(
      '\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\',
    );
  });

  it('makes the escaped string match itself literally, not as a pattern', () => {
    // ".*" must match the literal string ".*", NOT "anything".
    const re = new RegExp('^' + escapeRegex('.*'));
    expect(re.test('.*bench')).toBe(true);
    expect(re.test('bench press')).toBe(false);
  });

  it('never throws on an unbalanced/partial pattern (the injection case)', () => {
    // "bench(" is an invalid regex on its own; escaped it is a safe literal.
    expect(() => new RegExp('^' + escapeRegex('bench('))).not.toThrow();
    const re = new RegExp('^' + escapeRegex('bench('));
    expect(re.test('bench(press)')).toBe(true);
    expect(re.test('bench press')).toBe(false);
  });
});
