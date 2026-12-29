# Changelog

## 2.4.1

- The webhook examples in the README answer 401 to a request that fails the signature check, the code the WooCommerce and Easy Digital Downloads plugins use. A 400 works too, so an endpoint that answers 400 needs no change.
- The Next.js example answers a bad signature itself. Without that the error reached Next.js, which answered 500.
- The code of the package is unchanged. Dev dependencies unchanged; not taken: typescript 7 (major), typescript-eslint 8.79.0 (released less than 3 days ago).

## 2.4.0

- `stores.sendTestWebhook(storeId)` sends a test event to your webhook URL and returns its id, and `stores.webhookEvent(storeId, eventId)` returns the event with every delivery attempt: the HTTP status your endpoint answered, the error and the time it took (`WebhookEventRecord`, `WebhookDeliveryAttempt`). With the API key of the store, so a shop can check by itself that events reach it.
- `ApiError.WEBHOOK_NOT_CONFIGURED`: the store has no webhook URL to test.
- An id that is not text is refused by every method with a `RangeError`, before a request. Only the refund methods checked the type.
- The bundled OpenAPI snapshot is refreshed.
- Dev dependencies unchanged. Not taken: typescript 7 (major), typescript-eslint 8.79.0 (released less than 3 days ago). The package itself still has no runtime dependencies.

## 2.3.0

Security fixes and new refund fields. Updating is recommended for every shop.

- Read this if your webhook handler adds a balance or sends a key: one invoice can send several events with a paid status (`invoice.paid`, then `invoice.overpaid` when the buyer sends more, and `invoice.payment_flagged`), each with its own `event.id`. Give the goods once per `event.invoice.id`, not once per event. The README example and the comment of `WebhookEvent` say so and show how.
- `CheckoutLink` reports a Tron network as mismatched when its address is not the payout wallet itself, and throws `PayoutMismatchError` when no other network is left. On Tron the buyer pays that wallet directly, so another address there is never right.
- The client works on Cloudflare Workers: every call failed there. A redirect of the API, which it never sends, is now an `ApiError` with the code `http_302` instead of a `TransportError`, and is not retried.
- An export without its header row is refused with `UnexpectedResponseError` instead of being returned as an empty file.
- Answers and events are read by one strict rule, the same in the Node, PHP and Python SDKs: counts and amounts are whole and not negative, a date has seconds and a time zone and is a day that exists, and a signature in the webhook header is exactly 64 hex characters.
- An answer over 16 MiB is refused. Exports keep their limit of 256 MiB.
- `createdFrom` and `createdTo` with a day that does not exist, such as 2026-02-31, are refused before a request.
- `Refund` gains `paidFrom`, `linkReplacement` and `sent` with the types `RefundLinkReplacement` and `RefundSending`. They are absent only in a webhook event recorded before the API sent them.
- `ConnectedApp` gains `loginAddress` and `access`.
- Releases are built in a job without publishing rights; the job that publishes installs nothing.
- Dev dependencies unchanged. The package itself still has no runtime dependencies.

## 2.2.2

- `checkApiKey()` and `checkWebhookSecret()` answer `'mistyped'` for an older key or secret (`sk_live_`, `sk_test_`, `whsec_`) with a space, a line break or a character outside printable ASCII inside. They answered `'ok'`, although the client and the webhook verifier refuse such a value.
- Dev dependencies unchanged. Not taken: typescript 7 (major). The package itself still has no runtime dependencies.

## 2.2.1

Security fixes. Updating is recommended for every shop; no code has to change.

- An API key or a webhook secret that is blank, or that has a space, a line break or a character outside printable ASCII, is refused when the client or the verifier is built, and the message never repeats the value. A blank webhook secret used to be accepted. Spaces and line breaks around the value are dropped, so a key read from a file works in every case.
- The API key no longer shows when the client or one of its resources is logged or turned into JSON.
- An answer over 256 MiB is refused with `UnexpectedResponseError` instead of being read whole.
- Dev dependencies unchanged. Not taken: typescript 7 (major). The package itself still has no runtime dependencies.

## 2.2.0

- A store can add its own currency in the dashboard (game coins, or a national currency such as TZS), and its code works in `invoices.create`, `subscriptions.create` and `refunds.create`. The code check before a request takes 3 to 10 capital letters and digits, the first a letter; it was exactly three letters. Which codes a store can use is still decided by the API.
- `Currency` gains `name` and `custom`: the name the store gave its own currency (null for a listed one) and whether the store added it. Both are optional, an answer without them is read as before.
- README: the networks and tokens in the first paragraph are corrected, USDT is not offered on Base.
- The bundled OpenAPI snapshot is refreshed with the new fields.
- Dev dependency updated: typescript-eslint 8.77.0. Not taken: typescript 7 (major). The package itself still has no runtime dependencies.

## 2.1.0

- `CheckoutTrailStep` gains `reason`, `network` and `connection`: why a payment from the buyer's wallet failed (on `wallet_failed`), the network the buyer was paying on and how the wallet was connected (on `wallet_failed` and `tx_failed`). Each is a string, or null where it does not belong or was not reported. An answer without one of them is refused with `UnexpectedResponseError` naming the field, like every other field.
- `CheckoutStep.TX_FAILED`: the transaction the wallet sent failed on the network. In the trail and in `CheckoutFunnel.steps`.
- `WalletFailureReason` and `WalletConnection` hold the known values.
- Code that builds a `CheckoutTrailStep` by hand, for example in its own tests, adds the three fields.
- The bundled OpenAPI snapshot is refreshed with the new step and fields.
- Dev dependencies unchanged. Not taken: typescript-eslint 8.77.0 (released less than 3 days ago), typescript 7 (major). The package itself still has no runtime dependencies.

## 2.0.0

Breaking:

- `Invoice` from the API is complete: `pricing` (`InvoicePricing | null`, null when priced in US dollars), `source`, `refundedAmount`, `fullyRefunded` and `shortfallUsdCents` are always there. An answer without one of them is refused with `UnexpectedResponseError` naming the field, like every other required field. Upgrade: drop the `?.` and `?? ...` you used on these fields of invoices read with `invoices.create`, `get`, `list`, `all` and `cancel`.
- `WebhookEvent.invoice` is an `EventInvoice`: the same invoice with these five fields optional, because a webhook event is stored when it happens and can be redelivered from the dashboard at any time, and an event recorded before a field existed does not carry it. Upgrade: code that reads `event.invoice` keeps its checks for these fields; code that passes `event.invoice` where an `Invoice` is expected takes `EventInvoice` instead.
- `WebhookVerifier`: the constructor takes `(secret, toleranceSeconds, clock)`, all required; `WebhookVerifier.create(secret, { toleranceSeconds? })` gives the verifier with the system clock and 300 seconds by default. `WebhookVerifierOptions` no longer has `clock`. Upgrade: `new WebhookVerifier(secret)` becomes `WebhookVerifier.create(secret)`, `new WebhookVerifier(secret, { toleranceSeconds: 600 })` becomes `WebhookVerifier.create(secret, { toleranceSeconds: 600 })`; a test with its own clock calls the constructor.

Also in this release:

- `Invoice.shortfallUsdCents`: how much less than the amount due a paid invoice was accepted with under the store's underpayment tolerance, in US cents rounded up; 0 when it was paid in full or is not paid. Also in webhook events; absent only in webhook events created before the underpayment tolerance (a stored event can be redelivered at any time).
- `InvoiceSummary.shortfallUsdMicros` and `shortfallInvoiceCount`: the shortfall the paid invoices of the range were accepted with under the underpayment tolerance, in millionths of a dollar as a string, and how many of them.
- `Store.underpaymentTolerance` (`UnderpaymentTolerance`: `percentBps`, `maxUsdCents`, `capPercentBps`, `capUsdCents`): how much less than the amount due new EVM invoices of the store accept, the smaller of the two applying. Read only; it is set in the dashboard with a wallet signature. Tron invoices always need the exact amount.
- The bundled OpenAPI snapshot is refreshed with the underpayment tolerance.
- Internal: one `Fields` helper reads every list of objects in an answer (the nested lists and the networks, currencies and unmatched transfers answers); error messages and the public API are unchanged.
- Dev dependencies updated: @types/node 26.6.12, eslint 10.17.0, typescript-eslint 8.76.0 (now pinned exactly). Not taken: typescript 7 (major). The package itself still has no runtime dependencies.

## 1.16.0

- Refunds: `refunds.create(invoiceId, input, { idempotencyKey })` asks for a full or partial refund (`amount` with `currency`, `network`, `token`, `refundAddress`, `reason`, all optional) and returns the refund with the buyer's `refundUrl` (null when the wallet was passed); `refunds.list(invoiceId)` adds what is left to refund per network and token; `refunds.get(id)`, `refunds.cancel(id)` and `refunds.newLink(id)`. The input is checked before any request.
- `RefundStatus` and `RefundEventType` hold the known values; `isRefundEvent(type)`. `WebhookEvent` reads `refund.address_provided`, `refund.completed` and `refund.cancelled`: `event.refund`, with `event.invoice` null. Other events have `event.refund` null.
- `Invoice.refundedAmount` (per network and token, in base units) and `Invoice.fullyRefunded`, read when the API sends them.
- CSV exports: `exports.transactions({ createdFrom, createdTo })` and `exports.invoices({ createdFrom, createdTo, status?, source? })` return the file as a string without the byte order mark. `Transport` gains `getText(path, query)`.
- `Limits.fileVerifiedMaxInvoiceUsdCents` and `Limits.dnsVerifiedMaxInvoiceUsdCents`: the per-invoice caps of a store with a verified website domain.
- `Stablevoy` takes `Refunds` and `Exports` as its seventh and eighth constructor arguments; `Stablevoy.create()` and `Stablevoy.fromTransport()` are unchanged.
- The bundled OpenAPI snapshot is refreshed with the refund and export routes.
- Dev dependency updated: typescript-eslint 8.75.0. Not taken: @types/node 26.6.12 and eslint 10.17.0 (released less than 3 days ago), typescript 7 (major). The package itself still has no runtime dependencies.
- Needs the API with refunds and exports (December 2026).

## 1.15.0

- Subscriptions billed by invoice: `subscriptions.create(input, { idempotencyKey })` returns the subscription and, when it starts now, its first invoice with the `checkoutUrl`; `subscriptions.get(id)` adds the last 24 periods with their invoices; `subscriptions.list()` and `subscriptions.all()` filter by status, external reference and created day; `subscriptions.cancel(id, { atPeriodEnd })` cancels at the end of the period or now, with no default. The price is `amountUsdCents` or an `amount` and `currency`, as for invoices.
- `SubscriptionStatus`, `SubscriptionInterval`, `SubscriptionCancelReason`, `SubscriptionPeriodStatus` and `SubscriptionEventType` hold the known values; `isSubscriptionEvent(type)`.
- `WebhookEvent` reads the six `subscription.*` events: `event.subscription`, the period invoice in `event.invoice` with `event.checkoutUrl` (on `invoice_created` and `past_due`) and `event.failure` (on `invoice_failed`, and on a `past_due` whose invoice could not be made). `invoice.*` events read as before and have these fields null.
- `new CheckoutLink().forEvent(event, anchor)`: the anchored payment link of the period invoice of an event, with the same checks as `for()`.
- `Invoice.source` of a period invoice: `kind` `subscription`, with `subscriptionId`, `periodIndex` and `periodAttempt` (null for other kinds); `InvoiceSourceFilter.Subscription` lists them.
- `estimateUsdCents(currency, amount)`: an amount in another currency as US cents at the rate in `effective`, rounded up with integer math exactly as the API rounds it; null when the currency has no usable rate.
- `Stablevoy` takes `Subscriptions` as a sixth constructor argument; `Stablevoy.create()` and `Stablevoy.fromTransport()` are unchanged.
- The bundled OpenAPI snapshot is refreshed with the subscription routes, events and error codes.
- Dev dependencies updated (vitest 5.1.2, eslint 10.16.0, typescript-eslint 8.74.0, @types/node 26.6.11); the dev-only advisories of cross-spawn and minimatch are fixed. The package itself still has no runtime dependencies.
- Needs the API with subscriptions (December 2026).

## 1.14.0

- Payout wallets in payment links: `PayoutAnchor` (the EVM and Tron wallets your shop confirmed) and `new CheckoutLink().for(created, anchor)`, which returns an `AnchoredLink`: the payment link built from the site and the invoice id with `#payout=...`, and the networks whose wallet the anchor does not name. The Stablevoy payment page then refuses every other wallet, even one a compromised server would name. With no network left it throws `PayoutMismatchError`; a `checkoutUrl` on another site is refused.
- The `store.payout_changed` webhook event (the payout wallet a store uses changed) is documented on `WebhookEvent`.
- The webhook secret is documented as `svwhsec_...`; older `whsec_...` secrets keep working.
- The bundled OpenAPI snapshot lists the new errors `return_url_off_site` and `return_url_without_website` (a return URL must be on the store website) and the key-public sign-in and payout errors.

## 1.13.0

- `Store.invoiceRange` (`InvoiceRange`) and `invoiceRangeContains(range, amountUsdCents)`: the amounts an invoice of the store may have now, in US cents. It is the account bounds (the platform ones, or a higher or lower cap set for the account on request) narrowed by the store minimum and maximum; use it instead of computing a range from `platform.limits()`, which shows only the platform default.
- Needs the API with per-account invoice caps (November 2026); an older answer without the field is refused as an unexpected response.

## 1.12.0

- `stores.checkoutFunnel({ period })` or `stores.checkoutFunnel({ createdFrom, createdTo })`: where buyers stop on the payment page, for the store's invoices created in a range of UTC days. How many opened the page (and where: `openedOn.page`, `openedOn.widget`), changed the network or token, copied the payment details, started a wallet, cancelled it or had it fail, sent the transaction, and how many saw a payment (`detected`) and were paid. The same range rules as `invoices.summary()`.
- `invoices.checkoutTrail(invoiceId)`: the steps of one invoice, oldest first, each with the time it was first reached, from its creation to the outcome.
- `CheckoutStep` and `CheckoutSurface` hold the known step and surface names; responses keep them as strings, so a new step does not break this version.
- Needs the API with the payment page funnel (November 2026).

## 1.11.0

- Invoices priced in another currency: `invoices.create({ amount, currency })` with the amount in the smallest unit of the currency (4999 is 49.99 EUR), instead of `amountUsdCents`. Give one form or the other, never both. The API converts the price once, at creation, rounded up to the cent, and keeps the rate.
- `Invoice.pricing`: the currency, amount, exponent, `usdPerUnit`, `rateSource` (`ecb` or `merchant`) and `rateAt` of an invoice priced in another currency; null for a USD invoice; absent only on webhook events recorded before 19 November 2026.
- `currencies.list()`: every supported currency with its exponent and the market rate in use. `currencies.forStore(storeId)`: the same with the store's own fixed rates and the rate an invoice of the store would use now. A store's own rate is set in the dashboard only.
- New `ApiError.EXCHANGE_RATE_UNAVAILABLE` and `ApiError.CURRENCY_NOT_SUPPORTED`.
- `Stablevoy` takes `Currencies` as a fifth constructor argument; `Stablevoy.create()` and `Stablevoy.fromTransport()` are unchanged.

## 1.10.0

- `Store.webhookHealth`: the state of the store's webhook endpoint, null when the store has no webhook URL. `status` is `active`, `failing` (at least 10 failed attempts, `pausesAt` says when it will be paused if it keeps failing) or `paused` (failed for 24 hours; new events wait up to 30 days), values in `WEBHOOK_HEALTH_STATUS`; also `failingSince`, `failedAttempts`, `pausedAt` and `pauseReason`. The merchant resumes a paused endpoint in the dashboard. Needs the API with paused endpoints (November 2026); an older answer without the field is refused as an unexpected response.
- `UnmatchedTransfer.sharedWithStores` is documented as it is counted: the active stores that offer the network and pay out to the same wallet.

## 1.9.0

- A store can pay out to its own address instead of the account one (set in the dashboard). `Store.payoutAddresses` are now the addresses this store's new invoices use; `Store.payoutSources` says for each family whether it is the store's own (`store`) or the account's (`account`), values in `PAYOUT_SOURCE`; `Store.accountPayoutAddresses` lists the account addresses. `evmPayoutStatus` and `evmNetworksBlocked` follow the EVM address the store uses.
- `Store.archivedAt`: when the store was archived, null while it is not.
- The webhook types `api_key.leaked` and `webhook_secret.leaked` are documented, and `store.payout_attention` carries `data.payout.source`.
- These need the API with store payout addresses (November 2026); an older answer without the new store fields is refused as an unexpected response.

## 1.8.0

- Stablevoy is moving to its own key formats: API keys `svk_live_...` / `svk_test_...` and webhook signing secrets `svwhsec_...`, each ending in a checksum. The SDK accepts them and the older `sk_live_` / `sk_test_` / `whsec_` in connect answers; older keys keep working.
- `checkApiKey(value)` and `checkWebhookSecret(value)` tell a pasted key apart: `ok`, `mistyped` (a new-format key whose checksum does not match, so a character is wrong or missing) or `not_a_key`.

## 1.7.0

- `invoices.summary({ period })` or `invoices.summary({ createdFrom, createdTo })`: totals of the invoices created in a range of UTC days, with the count per status, the invoiced amount and the money received, also per network and token. Periods are in `SummaryPeriod`; one request covers at most 92 days, and a longer range is refused with `ApiError.INVALID_INVOICE_FILTER`.
- `unmatchedTransfers.list()`: transfers to the payout wallet that matched no invoice, on the networks of the key's store, each with `sharedWithStores`. Read only; they are attached to an invoice in the dashboard.
- `Limits` carries `apiKeysPerStore` (`plugin`, `mcp`, `api`), `openInvoicesPerStore` and `invoicesPerMinutePerStore`. New `ApiError.OPEN_INVOICE_LIMIT_REACHED`. These need the API of 7 November 2026; an older answer without them is refused as an unexpected response.
- `Stablevoy` takes `UnmatchedTransfers` as a fourth constructor argument; `Stablevoy.create()` and `Stablevoy.fromTransport()` are unchanged.

## 1.6.0

- `invoices.cancel(id)` cancels an invoice that is still waiting for its first payment: the payment page tells the buyer not to pay and the webhook `invoice.cancelled` is sent. Cancelling it again returns it unchanged. Once a payment has been seen the API refuses with `ApiError.INVOICE_NOT_CANCELLABLE`; money that still arrives after a cancel makes the invoice `paid_late`. New status `InvoiceStatus.CANCELLED` and webhook type `invoice.cancelled`.
- `invoices.create()` takes `expiresInMinutes`: how long the buyer has to pay this invoice, 15 to 10080 minutes (7 days). Outside the bounds the API answers `ApiError.INVALID_INVOICE_LIFETIME`.
- `Store.invoiceLifetimeMinutes`: the store's payment window, null for the platform default. `Limits` carries `defaultInvoiceLifetimeMinutes`, `minInvoiceLifetimeMinutes` and `maxInvoiceLifetimeMinutes`. Both need the API of 6 November 2026; an older answer without them is refused as an unexpected response.

## 1.5.0

- `Store.payoutAddresses`: the account's payout wallets per network family (`evm`, `tron`), null when not set. Read only; they are changed in the dashboard with a wallet signature. Needs the API that sends the field (November 2026); an older answer without it is refused as an unexpected response.
- `StablevoyConnect.exchangeApp()` redeems the code an app on the merchant's own computer got from the dashboard (the Stablevoy MCP server's login) for one API key per approved store. Never retried, since the code works once.

## 1.4.0

- `Store` carries `evmPayoutStatus` (`plain`, `acknowledged`, `unacknowledged`, `unchecked`, or null without an EVM payout wallet, values in `EVM_PAYOUT_STATUS`) and `evmNetworksBlocked`: the enabled EVM networks new invoices leave out while the EVM payout wallet is not confirmed in the dashboard. `evmPayoutNeedsReview(store)` tells it.
- `canAcceptPayments(store)` also counts the blocked EVM networks, so it is false for a store whose only networks are blocked.
- `ApiError.PAYOUT_ADDRESS_UNACKNOWLEDGED` names the error code an invoice gets when the EVM payout wallet is not confirmed and the store has no other network.
- New webhook type `store.payout_attention`: the EVM payout wallet of the account became unconfirmed, or is fine again. It carries no invoice; the data has `store` and `payout` (status, blocked networks, dashboard link).

## 1.3.0

- New webhook type `invoice.payment_flagged`: a payment of an invoice that is already paid, overpaid or paid late was flagged by sanctions screening. The invoice keeps its status; the flagged payment is in the event data under `payment`.
- `Store.connectedPlatform`: the plugin connected to the store in one click, or null. `Network` carries `forwarderImplementation`, `explorerAddressUrl` and `rpcUrl`. `ApiError.limitUsdCents` gives the limit an amount was refused for. All three were sent by the API and dropped.
- `WebhookVerifier.verify()` refuses a body of bytes that is not UTF-8 with `SignatureError`, like every other bad webhook. Before, it threw a plain `TypeError`, which a `catch (SignatureError)` did not cover. A leading byte order mark is kept, so the checked text is exactly what arrived.
- `invoices.create()` checks the idempotency key before sending: 1 to 255 printable ASCII characters without spaces, as the API requires. Before, a key with a non-Latin-1 letter made fetch throw, and the call was retried and reported as "Cannot reach the Stablevoy API".
- Webhook events now carry `source` on their invoice, as the API answers do. Events recorded before 3 November 2026 have none, and still verify.
- One-click connect: `StablevoyConnect.create().exchange({ code, codeVerifier, site })` redeems a connect code for the shop's API key and webhook secret (`ConnectedStore`). It needs no API key and is never retried, since the code works once.
- `stores.revokeCurrentKey()` revokes the key of the client, for a shop that disconnects. It is retried like a read.
- `Transport` has `delete()`. Your own implementation of `Transport` needs it too. The connection options shared by both clients are exported as `ConnectionOptions`.
- Reads, and creates that carry an idempotency key, are also retried on the gateway errors 502, 504 and 520 to 524. nginx and Cloudflare answer with them for the few seconds the API restarts, so a call made then no longer fails at once. A 500 is still not retried.

## 1.2.0

- `Store` carries `networksWithoutPayout`: the enabled networks with no payout wallet for their family (EVM or Tron) on the account. Buyers are not offered them.
- `canAcceptPayments(store)` is false when no enabled network has a payout wallet, so every invoice would be refused. Check it before offering the payment method.
- `ApiError.PAYOUT_ADDRESS_NOT_SET` names the error code an invoice gets in that case.

## 1.1.0

- `invoices.list()` and `all()` take more filters: `source` (payment link, WooCommerce, Easy Digital Downloads, WHMCS, an API key made by hand, or not recorded; see `InvoiceSourceFilter`), `createdFrom` and `createdTo` (UTC days as YYYY-MM-DD, both ends included) and `search` (an invoice id or the start of the external reference).
- Invoices carry `source`: how the invoice was made and, for a key, which one, on `list()`, `all()`, `get()` and `create()`.

## 1.0.1

- Every attempt now times out, after 30 seconds by default (`timeoutSeconds` option, more than 0 and at most 600). Before, a server that never answered could keep a request waiting forever. The timeout also covers reading the body, so a server that sends headers and then stalls is cut off too. A timed-out or broken attempt is retried where a repeat is safe, and otherwise reported as a `TransportError`.
- Security review of the change: no key in timeout messages, out-of-range timeouts refused at construction (a huge value would overflow the timer and abort at once), a broken body is a `TransportError`, not a raw runtime error.

## 1.0.0

First release: invoices (create with an idempotency key, read, list and walk all pages), the store of the API key, limits, pricing and networks, typed errors with retries where a repeat is safe, and webhook signature verification with Web Crypto. No runtime dependencies; Node 22.12 or newer, Bun, Deno and edge runtimes.

Security: the base URL must be https (http only for localhost) and only a host, invoice ids must be UUIDs, and redirects are never followed, so the API key cannot leak or reach another path.
