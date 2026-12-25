# Venture Portal → Lead Gen OS: 2990's orders (2026-12-24)

Lead Gen OS is Marketing's dashboard of the ads behind each showroom (its own product, its own database). It asked for
what 2990's Home sold, so the products that sell can stand beside the ads that ran. The portal already keeps that for the
report's 2990 Sales screen (`report_erp_orders`, mig `20261214100000`); this hands the same orders to one more reader.

**The fourth machine system, and the only one that READS.** The three before it push data in. This one is asked, answers,
and writes nothing: no table, no log row, no function call.

| | |
|---|---|
| Reader | Lead Gen OS's server, once a day (and when somebody opens a page whose orders are a day old) |
| Address | `GET https://<portal-host>/api/leadgen/v1/orders?from=YYYY-MM-DD` (`src/app/api/leadgen/v1/orders/route.ts`, `src/lib/leadgen-feed/orders.ts`) |
| `from` | the first order day to answer. None: 45 days back. At most 400 days back, as the report reads |
| Key | `x-sync-secret` (`Authorization: Bearer` is taken too). Made inside Lead Gen OS's database Vault and never shown; the portal keeps its SHA-256, in `LEADGEN_FEED_KEY_SHA256`. Compared in constant time; an unset or malformed hash answers 503 |
| Service role | for one thing: reading `report_erp_orders` (company 2), and `erp_products` / `erp_product_models` for the names of their lines |
| Answer | `{ ok, service: "venture-portal", feed: "leadgen-orders", version: 1, from, lastAt, catalogue, orders: [{ id, day, venue, state, by, total, lines }] }` |
| A line | `g` item group · `c` item code · `n` name · `q` quantity · `a` amount (RM) · `f` / `fl` fabric · `sh` seat height · `up` upgrades · `k` category · `m` model · `mod` module · `sz` size: what `report_erp_read` hands the report |
| Left out | an order that is `DRAFT`, `CANCELLED` or `DELETED`, as in the report's figures |

**What never travels.** A customer's name, phone and address were never in `report_erp_orders` (the ERP strips them before
it sends, the receiver strips them again), and a line is rebuilt here from the named fields above, so a remark somebody
typed cannot ride along. No cost, no margin, no commission: the copy holds none.

`catalogue: false` means the product names could not be read; the orders are still whole, their lines without `k`, `m`,
`mod`, `sz`.

Answers: 200 the orders · 401 wrong key · 422 a `from` that is not a day or is too far back, with the reason · 500 a
database fault · 503 no key set. Each read is one line in the server's log (`[leadgen] orders read`), with the first day
and the number of orders.

**A new key:** make one in Lead Gen OS's Vault (`select feed_key_make('<name>')` answers with the hash alone), then change
`LEADGEN_FEED_KEY_SHA256`. Never through a chat or a file.

**Not here, and each needs its own decision:** who the customer is (gender, age, race), and anything that would tie an
order to the enquiry it came from (a fingerprint of the phone number).
