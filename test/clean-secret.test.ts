import { describe, expect, it } from 'vitest';
import { cleanSecret } from '../src/keys/cleanSecret.js';

describe('cleanSecret', () => {
  it.each(['sk_live_abc', 'sk_live_abc\n', 'sk_live_abc\r\n', ' \t sk_live_abc \t '])('drops spaces and line breaks around %j', (value) => {
    expect(cleanSecret(value)).toBe('sk_live_abc');
  });

  it.each(['', ' ', '\n', '\r\n\t', 'sk_live\nabc', 'sk_live abc', 'sk_live_\u00e9', '\u00a0', 'sk_live_\u0000', 'sk_live_\u007f'])('refuses %j', (value) => {
    expect(cleanSecret(value)).toBeNull();
  });
});
