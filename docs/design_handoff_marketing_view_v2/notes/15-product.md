# 15 · Product

**Pictures** 15a which brand · 15b its products · 15c a series · 15d the story · 15e the spec · 15f what AI knows · 18k phone
**Design** `Product.dc.html`, `product.css` · **Portal today** nothing; Analysis shows the POS's published stories (`pos_product_stories`)

Loo, 25 Dec: every product that comes out of Modular in the 2990 POS's SKU Master, on or off, so that Marketing sets its **spec** and its **story** here, with photos, its series and the series' description, "这里的反馈，我要全部直接转过来这边". Not the page where one sells. Carres the same, with a brand to choose first.

## The way in
**2990 or Carres** → its products. The menu asks again each time.

- **Series** on top as cards in their own colours: Signature RM 2,990 · Beyond RM 3,990 · Atelier from RM 4,990 · Non-series, and more can be made. One opens to its *Description*, *Tone* (how it should feel and sound), *Features* (what sets it apart), and takes many products at once.
- **Products** by kind, with *No info*, *Draft* or *Published*, search, cards or list.

## One product: what is written at the left, what customers see at the right
- **Story**: items such as About, Featured, Recliner, Seat. Each: name, heading, one or two sentences, *Read more*, a photo or film, or **two positions** the salesperson switches between. Each kind of product is offered its usual items (`product-questions.json`).
- **Spec**: what SKU Master knows comes by itself (sizes, modules, fabrics) and can be hidden from customers; under it what Marketing fills in (material, frame, foam, legs, care, warranty …).
- **Photos**, and **Homes**: photos from customers' homes, shown only with *Customer agreed*.
- **Right**: *Sales view* as on the POS tablet (the whole picture, the next one by swiping), *Full story* as the long page, *Phone*, *AI*. It follows every letter.
- **Published** is a switch; until then only Marketing sees it.

## AI
One card for every product of every brand, the same parts in the same order, with what is missing marked and leading to its place. An agent reads it through three functions that only read: `find_products`, `read_product`, `read_series`. **Only what customers may see is on it**, no cost, no margin, no home without a yes.

## Data
- The list: models and SKUs of the 2990 POS (`erp_products`, `erp_product_models` are here already) and of the Carres Portal, which has no feed yet.
- New: `mkt_product_stories` (brand, model id, series, `story jsonb`, `spec jsonb`, photos, homes, `published_at`) and `mkt_product_series`.
- **One master.** Today Marketing writes stories in the POS, and they come here once a minute (`pos/v1/product-stories`). Moving the writing here turns that feed round: the portal keeps the story, the POS reads it. **That is a change on the POS's side, and Loo's decision** (note 20). Suggested: 1. build it here and import what the POS has; 2. publish from here to the POS; 3. close the editor in the POS. Never two places to write.
- The POS's own shape of a story is its `publicStory` (`docs/pos-sync/contract.md`); keep what this page makes convertible to it.

## Done when
- A story published here is on the POS tablet within a minute, once step 2 is agreed.
- An AI answers "is the 2392's cover washable?" with the spec's words, or says that it is not filled in.
