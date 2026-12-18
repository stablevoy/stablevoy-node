import type { Transport } from '../http/Transport.js';
import { Fields } from '../model/Fields.js';
import { parseUnmatchedTransfer, type UnmatchedTransfer } from '../model/UnmatchedTransfer.js';

/** Transfers to the payout wallet that matched no invoice, on the networks of the key's store. Read only. */
export class UnmatchedTransfers {
  constructor(private readonly transport: Transport) {}

  /** Newest first, at most 100. The API allows 30 calls a minute per store. */
  async list(): Promise<UnmatchedTransfer[]> {
    return Fields.listOf(await this.transport.get('/v1/unmatched-transfers'), 'unmatchedTransfers', parseUnmatchedTransfer);
  }
}
