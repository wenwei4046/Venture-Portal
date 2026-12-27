What is said of 2990's products is written in Marketing View and its POS shows it; what they cost, and what of them is sold, stays the POS's.

> Marketing View 送去 2990 POS 的不只是 story，spec 等产品资料（spec、story、category）也要送过去，POS 以 Marketing View 这边为准，不要两边各写一份。价钱、combo、哪个尺寸和 compartment 有卖，还是由 POS（Modular）决定，Marketing View 不要改这些。
> 这个 publish 谁都可以，但是要放一个通知给 manager 和 assistant manager，让他们知道.

**What changes for Marketing**
- Beside *Publish* stands what the tablets will show (*RM 3,990, now RM 2,990*), then where it is (*On the tablets 15:07*): only once the POS said that it has exactly this.
- Words go as they are typed; a series, and a first story after a spec, with the next *Publish*. The list says *Waits for Publish*.
- A price is read, never typed. A series' words that name another one: *In the POS: RM 3,990* under them.
- *Mei published 2392 · Beyond · RM 3,990* in the managers' bell and on their phones, never whoever pressed.

**The feed** (`docs/pos-sync/contract.md`)
- `GET /api/pos/v1/products`: the POS asks, with the key its feed has. Spec, story with the long page, photos and homes, kind, series; what was taken back. No price: the suite looks at every key of an answer.
- `POST /api/pos/v1/product-stories` goes on; from the switch on it is read for prices alone.
- The switch turns by itself when the POS says that it has put an answer in. **Nothing on a tablet changes by it but what was published here**: held on both halves, each as it stands today.
- Photos: a public bucket with copies of what published stories show, and nothing else.

**To do, in this order**
1. The migration `20261227223000_marketing_products_to_the_pos.sql` (six live functions, their md5 in its head; two tables; a public bucket's row), then this deploy. Nothing changes on a tablet, and nothing is asked yet.
2. The POS's own PR (its migration is `docs/pos-sync/2990s-side/0240_products_from_marketing_view.sql`, the same file), merged and deployed. Still off; its editor is open.
3. `UPDATE vp_feed.portal_products_state SET enabled = true;` on the POS's database. The way back is in the contract, run by the suite.

**Left as it is**: a series made here is none the POS knows; a long page laid out by hand in the POS is not carried over (none is).

Tests: `validate-marketing-products-to-the-pos.mjs` (227 checks, both sides' SQL in one run), the page, the model, the feed both ways, the photos' copies, the hourly job, the bell. Looked at on the sample at 1440, 1280, 390 and 360.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01Gi6ixbgJnubLrSgcLMJwsx
