import { PayoutMismatchError } from '../errors/PayoutMismatchError.js';
import { UnexpectedResponseError } from '../errors/UnexpectedResponseError.js';
import type { CreatedInvoice, DepositAddress, EventInvoice } from '../model/Invoice.js';
import type { WebhookEvent } from '../webhook/WebhookEvent.js';
import type { AnchoredLink } from './AnchoredLink.js';
import { isEvmAddress, type PayoutAnchor } from './PayoutAnchor.js';

/**
 * Builds the payment link of a new invoice, or of a subscription period invoice from its webhook, with the shop's payout anchor. The link is built from the configured site and
 * the invoice id, never taken from the answer as it is: a checkoutUrl of another site is refused, so a lying answer cannot
 * send the buyer elsewhere. Networks whose wallet the anchor does not name, or on Tron whose address is not that wallet, are
 * reported; with none left it throws.
 */
export class CheckoutLink {
  private readonly siteUrl: string;

  constructor(siteUrl = 'https://stablevoy.com') {
    const origin = CheckoutLink.httpsOrigin(siteUrl);
    // Only a bare origin: no path, query, fragment or user part, so the link cannot be bent to another place.
    if (origin === null || origin !== siteUrl.toLowerCase()) throw new RangeError('siteUrl must be a bare https origin such as https://stablevoy.com');
    this.siteUrl = origin;
  }

  private static httpsOrigin(siteUrl: string): string | null {
    try {
      const url = new URL(siteUrl);
      return url.protocol === 'https:' ? url.origin : null;
    } catch {
      return null;
    }
  }

  for(created: CreatedInvoice, anchor: PayoutAnchor): AnchoredLink {
    return this.build(created.invoice, created.checkoutUrl, anchor);
  }

  /**
   * The anchored link of the period invoice in a subscription.invoice_created or subscription.past_due event, checked the
   * same way as for(). An event without an invoice (another type, or a past_due whose invoice was refused: see
   * event.failure) throws a RangeError, so an empty link is never sent.
   */
  forEvent(event: WebhookEvent, anchor: PayoutAnchor): AnchoredLink {
    if (event.invoice === null || event.checkoutUrl === null) {
      throw new RangeError(`The ${event.type} event carries no invoice to pay; only subscription.invoice_created and subscription.past_due with an invoice do`);
    }
    return this.build(event.invoice, event.checkoutUrl, anchor);
  }

  /**
   * Only an EVM network has a deposit address of its own, a contract that pays out to payoutAddress. On Tron the buyer pays the
   * payout wallet itself, so any other address there is not the merchant's, whatever payoutAddress says.
   */
  private static leadsToPayout(deposit: DepositAddress): boolean {
    return (isEvmAddress(deposit.address) && isEvmAddress(deposit.payoutAddress)) || deposit.address === deposit.payoutAddress;
  }

  private build(invoice: EventInvoice, checkoutUrl: string, anchor: PayoutAnchor): AnchoredLink {
    if (!checkoutUrl.startsWith(`${this.siteUrl}/`)) {
      throw new UnexpectedResponseError(`The payment link of the answer is not on ${this.siteUrl}; refusing to send the buyer there`);
    }
    const addresses = invoice.depositAddresses;
    const mismatched = addresses.filter((a) => !anchor.accepts(a.payoutAddress) || !CheckoutLink.leadsToPayout(a));
    if (addresses.length > 0 && mismatched.length === addresses.length) {
      const wallets = mismatched.map((a) => `${a.network}: ${anchor.accepts(a.payoutAddress) ? a.address : a.payoutAddress}`).join(', ');
      throw new PayoutMismatchError(`No network of the invoice pays to a wallet the shop confirmed (${anchor.fragment()}); the invoice pays to ${wallets}`);
    }
    return { url: `${this.siteUrl}/pay/?i=${encodeURIComponent(invoice.id)}#${anchor.fragment()}`, mismatchedNetworks: mismatched.map((a) => a.network) };
  }
}
