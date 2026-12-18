import type { Fields } from './Fields.js';

/**
 * How much less than the amount due a store accepts on EVM networks (set in the dashboard, read only here). The smaller of
 * the two applies; 0 and 0 means an exact payment is needed. Tron invoices always need the exact amount.
 */
export interface UnderpaymentTolerance {
  /** Share of the amount due, in basis points (100 is 1%). */
  readonly percentBps: number;
  /** Ceiling in US cents. */
  readonly maxUsdCents: number;
  /** The highest percentBps the platform allows. */
  readonly capPercentBps: number;
  /** The highest maxUsdCents the platform allows. */
  readonly capUsdCents: number;
}

export function parseUnderpaymentTolerance(f: Fields): UnderpaymentTolerance {
  return { percentBps: f.int('percentBps'), maxUsdCents: f.int('maxUsdCents'), capPercentBps: f.int('capPercentBps'), capUsdCents: f.int('capUsdCents') };
}
