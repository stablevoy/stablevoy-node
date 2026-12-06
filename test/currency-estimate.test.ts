import { describe, expect, it } from 'vitest';
import { UnexpectedResponseError } from '../src/errors/UnexpectedResponseError.js';
import type { Currency } from '../src/model/Currency.js';
import { estimateUsdCents } from '../src/model/CurrencyEstimate.js';

function currency(code: string, exponent: number, usdPerUnit: string | null): Currency {
  return { code, exponent, market: null, store: null, effective: usdPerUnit === null ? null : { usdPerUnit, source: 'ecb' } };
}

describe('estimateUsdCents', () => {
  it('rounds up to the cent as the API does', () => {
    expect(estimateUsdCents(currency('EUR', 2, '1.0992'), 4999)).toBe(5495);
    expect(estimateUsdCents(currency('JPY', 0, '0.0066'), 1500)).toBe(990);
    expect(estimateUsdCents(currency('JPY', 0, '0.0066'), 1501)).toBe(991);
    expect(estimateUsdCents(currency('USD', 2, '1'), 1999)).toBe(1999);
    expect(estimateUsdCents(currency('EUR', 2, '1.0992'), 0)).toBe(0);
  });

  it('is exact where floating point is a cent off', () => {
    // 0.50 EUR at 1.1 is exactly 55 cents; ceil(50 * 1.1) in floating point gives 56.
    expect(estimateUsdCents(currency('EUR', 2, '1.1'), 50)).toBe(55);
    expect(estimateUsdCents(currency('XXX', 2, '0.07'), 100)).toBe(7);
  });

  it('reads a rate with ten decimal places', () => {
    expect(estimateUsdCents(currency('KRW', 0, '0.0006849315'), 100000)).toBe(6850);
  });

  it('gives null when no invoice in the currency can be made now', () => {
    expect(estimateUsdCents(currency('EUR', 2, null), 4999)).toBeNull();
  });

  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])('refuses the amount %s', (amount) => {
    expect(() => estimateUsdCents(currency('EUR', 2, '1.0992'), amount)).toThrow(RangeError);
  });

  it('refuses a result past the safe integer range', () => {
    expect(() => estimateUsdCents(currency('EUR', 0, '99999.9'), Number.MAX_SAFE_INTEGER)).toThrow(/too large/);
  });

  it.each(['1e3', '-1.1', '1.12345678901', '', ' 1.1'])('refuses a rate that is not a plain decimal: %j', (rate) => {
    expect(() => estimateUsdCents(currency('EUR', 2, rate), 100)).toThrow(UnexpectedResponseError);
  });
});
