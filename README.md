# Stablevoy Node.js SDK

[![CI](https://github.com/stablevoy/stablevoy-node/actions/workflows/ci.yml/badge.svg)](https://github.com/stablevoy/stablevoy-node/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/stablevoy)](https://www.npmjs.com/package/stablevoy)

Node.js and TypeScript client for [Stablevoy](https://stablevoy.com), the non-custodial gateway for USDT and USDC payments. Customers pay on chain and the money goes straight to your own wallet: USDC on Base, USDC and USDT on Arbitrum, Optimism, Polygon, BNB Chain and Avalanche, and USDT (TRC20) on Tron with no fee.

The library creates invoices, reads them, and verifies the signed webhooks that tell your shop an order is paid. It has no dependencies and runs on Node 22.12 or newer, Bun, Deno and edge runtimes (Vercel, Cloudflare Workers). Types are included.

## Install

```bash
npm install stablevoy
```

## Create an invoice and send the buyer to pay

Create an API key for your store in the [Stablevoy dashboard](https://stablevoy.com/app/).

```ts
import { Stablevoy } from 'stablevoy';

const stablevoy = Stablevoy.create({ apiKey: process.env.STABLEVOY_API_KEY ?? '' });

const created = await stablevoy.invoices.create(
  {
    amountUsdCents: 2599, // $25.99
    externalReference: 'order-1042', // your order id, sent back in webhooks
    returnUrl: 'https://shop.example/orders/1042',
  },
  { idempotencyKey: 'order-1042' }, // a retry returns the same invoice, never a second one
);

// Send the buyer to created.checkoutUrl
```

The buyer has the store's payment window to pay, or the platform default when the store sets none (`stablevoy.platform.limits()` gives it and the bounds). Pass `expiresInMinutes` (15 to 10080, that is 7 days) to set it for one invoice, for example a day or more for an invoice you send by email.

## Confirm the payout wallet in the payment link

Put the payout wallets your shop confirmed into the payment link, and the Stablevoy payment page refuses any other wallet, even one a compromised server would name. Save the wallets when the merchant confirms them in your shop; never take them from an API answer or a webhook.

```ts
import { CheckoutLink, PayoutAnchor, PayoutMismatchError } from 'stablevoy';

const anchor = new PayoutAnchor({ evm: confirmedEvmWallet, tron: confirmedTronWallet });
try {
  const link = new CheckoutLink().for(created, anchor);
  if (link.mismatchedNetworks.length > 0) {
    // The payout wallet changed for these networks: ask the merchant to confirm the new one.
  }
  // Send the buyer to link.url
} catch (error) {
  if (!(error instanceof PayoutMismatchError)) throw error;
  // No network pays to a confirmed wallet: do not send the buyer, tell the merchant.
}
```

When the merchant changes a payout wallet, every store using it gets a `store.payout_changed` webhook: show the merchant the new wallet and save it only after they confirm it in your shop.

## Prices in your own currency

A shop that prices in EUR, GBP, JPY or another supported currency sends the price as it is, in the smallest unit of the currency, instead of `amountUsdCents`:

```ts
const created = await stablevoy.invoices.create({ amount: 4999, currency: 'EUR', externalReference: 'order-1043' }); // 49.99 EUR

created.invoice.amountUsdCents; // the price converted once, at creation, rounded up to the cent
created.invoice.pricing; // { currency: 'EUR', amount: 4999, exponent: 2, usdPerUnit: '1.0992', rateSource: 'ecb', rateAt }
```

The buyer pays USDC or USDT for `amountUsdCents`; the rate is kept with the invoice and sent in every webhook. `pricing` is null on an invoice priced in USD. `stablevoy.currencies.list()` gives the supported currencies with their exponent and the market rate (ECB reference rates, checked against Coinbase); `stablevoy.currencies.forStore(storeId)` adds the store's own fixed rates, set in the dashboard, and `effective`, the rate an invoice would use now. With no usable rate the API refuses the invoice with `ApiError.EXCHANGE_RATE_UNAVAILABLE`.

A currency that is not in the list, such as the coins of a game or TZS, is added by the store in the dashboard (Settings, Invoices) with its code, decimals and price in US dollars. After that its code works like any other, in invoices, subscriptions and refunds:

```ts
await stablevoy.invoices.create({ amount: 500, currency: 'COINS', externalReference: 'order-1044' }); // 500 COINS at 0.01 USD is 5.00 USD
```

`currencies.forStore(storeId)` returns it with `custom: true` and the `name` the store gave it. A code the store has not added is refused with `ApiError.CURRENCY_NOT_SUPPORTED`.

To check a cart total against the store's invoice range before creating the invoice, convert it the way the API does:

```ts
import { estimateUsdCents, invoiceRangeContains } from 'stablevoy';

const eur = (await stablevoy.currencies.forStore(storeId)).find((c) => c.code === 'EUR');
const cents = eur === undefined ? null : estimateUsdCents(eur, 4999);
if (cents === null || !invoiceRangeContains(store.invoiceRange, cents)) {
  // No usable rate now, or outside the amounts the store accepts: hide the payment method for this order.
}
```

`estimateUsdCents` uses integer math and rounds up to the cent, so at the rate in `effective` it gives the API's amount exactly; it returns null when `effective` is null. The API still converts the real price when it creates the invoice, and the rate may have moved by then.

## Subscriptions

A subscription bills a fixed price every period by invoice: when a period starts the API creates its invoice and sends `subscription.invoice_created`, and your shop sends the buyer the payment link. Nothing is taken from the buyer's wallet on its own. The price is in USD cents or, as for invoices, in another currency, converted when each period invoice is created.

```ts
import { CheckoutLink, SubscriptionInterval } from 'stablevoy';

const created = await stablevoy.subscriptions.create(
  { amountUsdCents: 1999, interval: SubscriptionInterval.MONTH, externalReference: 'customer-77-gold' },
  { idempotencyKey: `subscription-order-${orderId}` },
);
if (created.invoice !== null) {
  // A subscription that starts now carries its first invoice, which gets no subscription.invoice_created event.
  const link = new CheckoutLink().for(created.invoice, anchor);
}
```

Take the idempotency key from the order that started this subscription, not from the customer: a key used before returns the subscription it made, also a cancelled one, so a customer who comes back would get no new one.

Also `intervalCount` (every 2 weeks), `startsAt` (a later start, up to a year ahead; the first invoice then comes with the event), `endsAfter` (a number of periods) or `endsAt`, `paymentWindowMinutes` (how long each period invoice stays payable, shorter than one period) and `returnUrl`. Read one with `stablevoy.subscriptions.get(id)`, which adds its last 24 `periods` with their invoices, or walk them with `stablevoy.subscriptions.all({ status, externalReference, createdFrom })`.

When a period goes unpaid (its invoice expired, or no invoice could be made within 24 hours) the subscription becomes `past_due` and the API makes a second invoice for that period. Paid in time, it is `active` again; otherwise it is cancelled with `cancelReason` `payment_failed`. The events all carry `event.subscription`:

- `subscription.invoice_created` and `subscription.past_due`: the period invoice in `event.invoice` and its `event.checkoutUrl`; build the link with `new CheckoutLink().forEvent(event, anchor)`. A `past_due` whose invoice could not be made has `event.invoice` null and the reason in `event.failure`.
- `subscription.invoice_failed`: the invoice of a period could not be made; `event.failure` has the `reason`, `message`, `nextAttemptAt` and `givesUpAt`.
- `subscription.recovered` (paid while past due), `subscription.cancelled` and `subscription.ended` (the last period is over).

```ts
import { CheckoutLink, SubscriptionEventType } from 'stablevoy';

if (event.type === SubscriptionEventType.INVOICE_CREATED || event.type === SubscriptionEventType.PAST_DUE) {
  if (event.invoice !== null) {
    const link = new CheckoutLink().forEvent(event, anchor);
    // Send link.url to the customer event.subscription?.externalReference.
  }
}
```

Payments of period invoices come as the usual `invoice.*` events; their `invoice.source` has `kind` `subscription`, the `subscriptionId`, `periodIndex` and `periodAttempt` (1, or 2 for the past-due invoice).

Cancelling needs an explicit choice, there is no default:

```ts
await stablevoy.subscriptions.cancel(id, { atPeriodEnd: true }); // no further period; the current invoice can still be paid
await stablevoy.subscriptions.cancel(id, { atPeriodEnd: false }); // now, with its open invoices
```

The API refuses with these codes in `ApiError.code`: `subscription_not_cancellable` (already cancelled or ended), `invalid_interval`, `invalid_subscription_start`, `invalid_subscription_end`, `invalid_payment_window`, `invalid_price` and `subscriptions_unavailable_with_plugin` (the store is connected to a WooCommerce, Easy Digital Downloads or WHMCS plugin, which does not handle subscriptions yet: use a separate store whose webhooks go to your own code).

## Cancel an unpaid invoice

When the order is cancelled before the buyer pays, cancel its invoice. The payment page then tells the buyer not to pay, and the webhook `invoice.cancelled` is sent. Cancelling it again returns it unchanged.

```ts
import { ApiError, InvoiceStatus } from 'stablevoy';

try {
  const invoice = await stablevoy.invoices.cancel(invoiceId);
  console.log(invoice.status === InvoiceStatus.CANCELLED);
} catch (error) {
  // A payment has already been seen on chain: fulfil or refund the order instead.
  if (error instanceof ApiError && error.code === ApiError.INVOICE_NOT_CANCELLABLE) console.log(error.detail);
  else throw error;
}
```

Money that still arrives after a cancel reaches your payout wallet as always and makes the invoice `paid_late`.

Read an invoice with `stablevoy.invoices.get(id)`, or walk them all:

```ts
for await (const invoice of stablevoy.invoices.all({ status: 'paid' })) {
  console.log(invoice.externalReference, invoice.amountUsdCents);
}
```

Narrow the list by source, created days (UTC, both ends included) or a search by invoice id or the start of your order reference. Each invoice says where it came from:

```ts
import { InvoiceSourceFilter } from 'stablevoy';

for await (const invoice of stablevoy.invoices.all({ source: InvoiceSourceFilter.PaymentLink, createdFrom: '2026-11-01', createdTo: '2026-11-30' })) {
  console.log(invoice.id, invoice.source.kind);
}
```

A store can have up to 1,000 invoices awaiting payment at once; over that `invoices.create()` fails with `ApiError.OPEN_INVOICE_LIMIT_REACHED`, so cancel the ones you no longer need. `stablevoy.platform.limits()` gives this and the other per-store limits.

## Refund a payment

Refund an invoice in full or in part. Stablevoy never holds the money, so a refund is a request: the buyer names a wallet on a refund page (or you pass one you already know), and you send the stablecoins from your payout wallet. Stablevoy sees the transfer on chain and marks the refund completed.

```ts
import { RefundStatus } from 'stablevoy';

// The idempotency key makes a retried request return the same refund instead of a second one.
const { refund, refundUrl } = await stablevoy.refunds.create(
  invoiceId,
  { amount: '12.50', currency: 'EUR', reason: 'Out of stock' },
  { idempotencyKey: `order-${orderId}-refund-1` },
);
// Send refundUrl to the buyer. It is shown only in this answer: null when you passed refundAddress
// and on a repeated request with the same key (make a new one with refunds.newLink()).
console.log(refund.status === RefundStatus.AWAITING_ADDRESS, refundUrl);
```

With no input the whole confirmed amount is refunded. `amount` and `currency` go together; `network`, `token` and `refundAddress` pick the payment and the wallet when you know them.

`refunds.list(invoiceId)` gives the refunds of an invoice and, per network and token, what is still left to refund. `refunds.get(id)` reads one, `refunds.cancel(id)` withdraws one whose transfer was not seen yet, so the amount can be refunded again, and `refunds.newLink(id)` makes a new buyer link when the old one was lost. A refund also tells which wallets paid the invoice (`paidFrom`: compare them with `refundAddress` before you send), when the buyer link was last replaced and by which key (`linkReplacement`), and the last transaction sent from the dashboard (`sent`, which may still fail; `transfer` is the one that counts). An invoice also carries `refundedAmount` and `fullyRefunded`.

The webhooks `refund.address_provided`, `refund.completed` and `refund.cancelled` carry the refund in `event.refund`; `event.invoice` is null for them, read it with `invoices.get(event.refund.invoiceId)` when you need it. `isRefundEvent(event.type)` tells them apart.

## Export to CSV

Download the transactions or the invoices of a period of UTC days (both ends included, at most 366 days) as CSV for accounting:

```ts
import { writeFile } from 'node:fs/promises';

const csv = await stablevoy.exports.transactions({ createdFrom: '2026-11-01', createdTo: '2026-11-30' });
// The string has no byte order mark; add one so Excel opens the file as UTF-8.
await writeFile('stablevoy-2026-11.csv', `\ufeff${csv}`);

const paid = await stablevoy.exports.invoices({ createdFrom: '2026-11-01', createdTo: '2026-11-30', status: 'paid' });
```

The transactions file has one row per confirmed payment and per completed refund, with fees and transaction hashes. The invoices file has one row per invoice and takes the same `status` and `source` filters as `invoices.list()`.

## Totals for a period

Count the invoices of a period and add up what they brought, instead of walking the list. Pass a ready-made period or your own UTC days; one request covers at most 92 days, so ask for a year in four parts.

```ts
import { SummaryPeriod } from 'stablevoy';

const week = await stablevoy.invoices.summary({ period: SummaryPeriod.LAST_7_DAYS });
console.log(week.invoiceCount, week.invoicesByStatus.paid, week.invoicedUsdCents, week.receivedUsdMicros);
for (const total of week.byNetwork) console.log(total.network, total.token, total.receivedUsdMicros);

const october = await stablevoy.invoices.summary({ createdFrom: '2026-10-01', createdTo: '2026-10-31' });
```

`invoicedUsdCents` leaves out cancelled and expired invoices. `receivedUsdMicros` (millionths of a dollar, as a string) counts the confirmed payments that passed sanctions screening.

## Where buyers stop on the payment page

The payment page and the widget note which steps the buyer of an invoice reached, once per invoice and without anything about the buyer (no IP address, cookie, device or wallet). The funnel counts them for the invoices created in a range, with the same periods as the summary; the trail lists the steps of one invoice.

```ts
import { CheckoutStep, SummaryPeriod } from 'stablevoy';

const funnel = await stablevoy.stores.checkoutFunnel({ period: SummaryPeriod.LAST_30_DAYS });
console.log(funnel.invoices, funnel.steps[CheckoutStep.OPENED], funnel.steps[CheckoutStep.TX_SENT], funnel.detected, funnel.paid);
console.log(funnel.openedOn.page, funnel.openedOn.widget);

const trail = await stablevoy.invoices.checkoutTrail(invoice.id);
for (const s of trail.steps) console.log(s.at.toISOString(), s.step, s.surface ?? s.reason ?? '');
```

`reason`, `network` and `connection` tell what went wrong in a wallet: on `wallet_failed` the reason (`WalletFailureReason`), the network the buyer was paying on and how the wallet was connected (`WalletConnection`); on `tx_failed`, a transaction that failed on the network, the network and the connection. They are null on every other step and when the payment page did not report them.

Steps, reasons and connections come as strings, so a value added to the API later reaches you by its name; `CheckoutStep` and the two lists above hold the known ones. A buyer who pays from another device or by hand may skip page steps, so read the numbers as a guide, not as a count of visits.

## Unmatched transfers

On Tron the buyer pays your own wallet and the last digits of the amount pick the invoice. A transfer whose amount matched no invoice, usually from an exchange that took its fee out of it, is listed here. Attach it to an invoice in the Stablevoy dashboard; an API key can only read the list.

```ts
for (const transfer of await stablevoy.unmatchedTransfers.list()) {
  console.log(transfer.amountUsdMicros, transfer.fromAddress, transfer.explorerTxUrl + transfer.txHash.replace(/^0x/, ''));
}
```

Several of your stores can pay out to the same wallet, so each transfer has `sharedWithStores`: how many active stores offer this network and use that wallet. 1 means it is certainly this store's, more means it may belong to any of that many of your stores.

## Check the store before going live

Invoices need a payout wallet for at least one network the store accepts; without one every invoice is refused with `payout_address_not_set`. An EVM payout wallet that is a smart contract wallet or an EIP-7702 delegation must be confirmed in the dashboard, and confirmed again when it changes; until then new invoices leave out the EVM networks, and a store with nothing else is refused with `payout_address_unacknowledged`. Read the store of the key to find out in advance, and tell the merchant about networks buyers will not be offered:

```ts
import { canAcceptPayments, evmPayoutNeedsReview, invoiceRangeContains } from 'stablevoy';

const store = await stablevoy.stores.current();
if (!canAcceptPayments(store)) {
  // Hide the payment method: set the payout address in the Stablevoy dashboard first.
}
if (store.networksWithoutPayout.length > 0) {
  // These enabled networks have no payout wallet, so buyers do not see them.
}
console.log(store.payoutAddresses); // { evm: '0x...', tron: null }: where this store's payouts go, read only
console.log(store.payoutSources); // { evm: 'store', tron: null }: the store's own wallet, or 'account' for the account one
console.log(store.accountPayoutAddresses); // the account wallets, also when the store has its own
if (evmPayoutNeedsReview(store)) {
  // The EVM payout wallet is not confirmed: store.evmNetworksBlocked are not offered until the merchant reviews it in the dashboard.
}
if (!invoiceRangeContains(store.invoiceRange, orderTotalUsdCents)) {
  // Outside the amounts this store accepts now: hide the payment method for this order.
}
```

`store.invoiceRange` is the range that applies to the store now: the account bounds (the platform ones, or a higher or lower cap set for the account on request) narrowed by the store minimum and maximum. Use it instead of computing a range from `platform.limits()`.

`store.underpaymentTolerance` tells how much less than the amount due the store's new EVM invoices accept (`percentBps` and `maxUsdCents`, the smaller applies; both 0 means the exact amount). The merchant sets it in the dashboard; Tron invoices always need the exact amount. A paid invoice accepted below its amount carries the difference in `invoice.shortfallUsdCents` (0 when paid in full).

## Connect a shop in one click

A shop integration can get its API key and webhook secret without the merchant copying them: it sends the merchant to the Stablevoy dashboard with a PKCE challenge, gets a code back on its callback URL and redeems it. This call needs no API key, since the shop has none yet. The code works once, so the call is never retried.

```ts
import { StablevoyConnect } from 'stablevoy';

const connected = await StablevoyConnect.create().exchange({ code, codeVerifier, site: 'https://shop.example.com' });
// Store connected.apiKey and connected.webhookSecret; connected.storeName is the store the merchant chose.
```

The answer holds the key and the secret in plain text, so save them and never log the object.

When the merchant disconnects the shop, give the key up so it stops working at once. A key that is already revoked answers with `AuthenticationError`, which for a disconnect means the same:

```ts
await stablevoy.stores.revokeCurrentKey();
```

## Verify webhooks

Stablevoy posts an event to your webhook URL when an invoice is paid, overpaid, underpaid, expired, paid late or put on hold. One more, `invoice.payment_flagged`, comes when a later transfer to an invoice that is already paid is flagged by sanctions screening: the invoice keeps its paid status, so this event is not a new payment; the flagged transfer is in `event.data.payment`. Another, `store.payout_attention`, comes when the EVM payout wallet this store uses (its own or the account's) becomes unconfirmed and again when it is fine: it carries no invoice, `event.data.payout` has the new `status`, its `source` (`store` or `account`), the `blockedNetworks` and a `dashboardUrl`; read `stablevoy.stores.current()` again for the current state. Two more carry no invoice either: `api_key.leaked` when GitHub found an API key of the store in public code (the key is already revoked: connect again or create a new key) and `webhook_secret.leaked` for the webhook signing secret (rotate it in the dashboard). The `subscription.*` events are described under [Subscriptions](#subscriptions). Check the signature before you trust it, using the signing secret shown when you set the webhook in the dashboard. Pass the raw body, exactly as received: a body parsed to JSON and serialised again no longer matches the signature.

Express:

```ts
import express from 'express';
import { SignatureError, WebhookVerifier, isPaidStatus } from 'stablevoy';

const verifier = WebhookVerifier.create(process.env.STABLEVOY_WEBHOOK_SECRET ?? '');
const app = express();

app.post('/stablevoy/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const event = await verifier.verify(req.body, req.get('X-Stablevoy-Signature'));
    if (event.invoice !== null && isPaidStatus(event.invoice.status)) {
      const { id, amountUsdCents } = event.invoice;
      // In one transaction: UPDATE orders SET status = 'paid' WHERE invoice_id = ? AND amount_usd_cents = ? AND status = 'waiting'
      // with id and amountUsdCents. One row changed: give the goods. None: it was done before, or the amount differs; log it.
    }
    res.sendStatus(200);
  } catch (error) {
    if (error instanceof SignatureError) return res.sendStatus(401);
    throw error;
  }
});
```

Answer 401 when the check fails. A 400 works too, Stablevoy retries both the same way, but with a 401 the delivery log shows at once that the signature was refused.

Give the goods once per invoice, not once per event. One invoice can send several events with a paid status, each with its own `event.id`: a buyer who sends more after `invoice.paid` causes `invoice.overpaid`, and `invoice.payment_flagged` reports a transfer to an invoice that keeps its paid status. They can also arrive out of order. `event.id` only recognises a repeated delivery. Save the `id` and `amountUsdCents` of the invoice with the order when you create it and compare both here; never find the order by `externalReference` alone, which is free text and not unique. `isPaidStatus` is also true for `paid_late`, when the money came after the invoice had ended: decide yourself whether to deliver or refund.

Next.js route handler:

```ts
import { SignatureError, WebhookVerifier } from 'stablevoy';

const verifier = WebhookVerifier.create(process.env.STABLEVOY_WEBHOOK_SECRET ?? '');

export async function POST(request: Request) {
  try {
    const event = await verifier.verify(await request.text(), request.headers.get('X-Stablevoy-Signature'));
    // ...
    return new Response(null, { status: 200 });
  } catch (error) {
    if (error instanceof SignatureError) return new Response(null, { status: 401 });
    throw error;
  }
}
```

An endpoint that keeps failing is paused: after 10 failed attempts `store.webhookHealth.status` is `failing` and `pausesAt` says when it will be paused; after 24 hours of failures it is `paused` and new events wait up to 30 days. The merchant resumes it in the dashboard. Show it in your settings page so the merchant sees it before orders go unconfirmed:

```ts
import { WEBHOOK_HEALTH_STATUS } from 'stablevoy';

const { webhookHealth } = await stablevoy.stores.current();
if (webhookHealth?.status === WEBHOOK_HEALTH_STATUS.PAUSED) {
  // Webhooks are paused: tell the merchant to fix the endpoint and resume it in the Stablevoy dashboard.
}
```

Check that events reach your server, for example after a connect or a move to another hosting. A firewall, a security plugin or country blocking can refuse them before your code runs, and only a test shows it. Send a test event, wait a few seconds and read what your endpoint answered (10 test events an hour per store):

```ts
import { WEBHOOK_DELIVERY_STATUS } from 'stablevoy';

const store = await stablevoy.stores.current();
const eventId = await stablevoy.stores.sendTestWebhook(store.id);

// A few seconds later:
const event = await stablevoy.stores.webhookEvent(store.id, eventId);
if (event.deliveryStatus !== WEBHOOK_DELIVERY_STATUS.DELIVERED && event.attempts > 0) {
  console.log(event.lastError); // for example "Endpoint answered HTTP 403"
}
```

## Check a pasted key

API keys are `svk_live_...` or `svk_test_...` and webhook signing secrets `svwhsec_...`; both end in a checksum. Keys made before this format (`sk_live_`, `sk_test_`, `whsec_`) keep working.

```ts
import { checkApiKey } from 'stablevoy';

if (checkApiKey(input) === 'mistyped') console.log('A character is wrong or missing: copy the key again from the dashboard.');
```

`checkApiKey` and `checkWebhookSecret` answer `ok`, `mistyped` or `not_a_key`, without any request.

## Errors and retries

Every error extends `StablevoyError`. API errors are `ApiError` with the HTTP `status`, a stable `code`, a readable `detail` and a link to the [error catalog](https://stablevoy.com/docs/api/errors/); the ones you may want to handle on their own are `AuthenticationError`, `ValidationError` (with `issues`), `NotFoundError`, `RateLimitedError` and `MaintenanceError`. `TransportError` means no answer at all.

Reads, and creates that carry an idempotency key, are retried on rate limits, maintenance, gateway errors while the API restarts (502, 504, 520 to 524) and failed connections, at most twice and only for waits of up to 10 seconds. Anything longer reaches you with `retryAfterSeconds`, so a request never hangs. An answer over 16 MiB, or an export over 256 MiB, is refused with `UnexpectedResponseError`.

```ts
import { RetryPolicy, Stablevoy } from 'stablevoy';

const stablevoy = Stablevoy.create({ apiKey, retries: new RetryPolicy(3, 30) });
```

## Questions and bugs

Ask questions in [GitHub Discussions](https://github.com/orgs/stablevoy/discussions/categories/sdks), category SDKs. Open an issue in this repository for a bug, with the version and the smallest example that shows it. Never paste a key, not even a test one.

## Links

- [API reference](https://stablevoy.com/docs/api/)
- [Docs](https://stablevoy.com/docs/)
- [PHP SDK](https://github.com/stablevoy/stablevoy-php)
- [WooCommerce plugin](https://wordpress.org/plugins/stablevoy-for-woocommerce/)

## License

MIT
