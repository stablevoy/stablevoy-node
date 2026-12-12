import type { Fields } from './Fields.js';

/** Completed refunds of an invoice on one network and token. */
export interface RefundedAmount {
  readonly network: string;
  /** Token contract address. */
  readonly token: string;
  /** Sum of the completed refunds in the token's base units, as a decimal string. */
  readonly amount: string;
}

export function parseRefundedAmount(f: Fields): RefundedAmount {
  return { network: f.string('network'), token: f.string('token'), amount: f.string('amount') };
}
