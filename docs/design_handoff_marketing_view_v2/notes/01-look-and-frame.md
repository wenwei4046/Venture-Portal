# 01 · The look and the frame

**Pictures** 01a shell and + menu · 01b notifications · 01c account · 01d Appearance · 01e menu folded · 18b phone menu
**Design** `Main.dc.html`, `mkt.css` (class prefix `ap_`) · **Portal today** `components/mkt/shell`, `lib/marketing/nav.ts`, `look.ts`

## The frame
- **Menu**, white, 232 px, folds to 54 px (icons, the count as a small black disc). Rows 36 px, radius 18, 14 px; the page you are on: weight 600 on a tint of its own colour.
- Order: **My Space** (count: to accept) · **Work List** · **Calendar** · **Claim** (count: waits for my yes) · **Performance** › Overview, Ads, Products, Social Media · **Library** · **Product** — a gap — **Tracking Dashboard** · **Builder** · **Billing** · **Pool** (managers only) — at the foot **Settings** and the person's name.
- Performance opens its four pages under it. Folded, they come as a list beside the icon.
- At the top the view's name, *HOUZS Marketing*, is the view switcher: the portal's own for those who have it, and *Change view* (the CRM) for those with CRM · View.
- **Top bar**: a floating glass capsule, 52 px high, radius 26, 12 px from the edges; the page scrolls under it. From the left: ‹ when there is a way back, the title (17 px, 650), what belongs to the page (month, tabs), then its view toggle, **+**, the bell.
- **+** on every page: New Task · New Minutes · New Campaign. Where a page makes one thing only, the orange button says it (*New Workflow*, *New bill*, *New*).
- **Account** (the name at the foot): name and role, Change password, Change email, My documents, Working Buddy, IT support, Sign out. The first three and IT support are the portal's own pages.
- **Settings** is a window with two tabs: Working Buddy (note 04) and Appearance: text size S / M / L / XL, font Inter / Nunito / Plex, density Compact / Comfortable, with a live sample. It is today's `vp-mkt-look` cookie, drawn again.

## Tokens (put them under `.mkt-shell`, names of your choice; no hex in components)
| | |
|---|---|
| Ground · sheet · ink · grey | `rgb(239 232 222)` · `#fff` · `rgb(29 29 31)` · `rgb(104 104 110)` |
| Orange, + and New only | `rgb(233 154 83)`, ink on it |
| Late · on the way · waits · sent back · done | `rgb(200 16 30)` · `oklch(.5 .14 250)` · `oklch(.5 .11 65)` · `oklch(.5 .16 305)` · `oklch(.5 .12 155)` |
| Companies (`--co-*`) | 2990 `238 108 53` · Carres `206 38 84` · Dreamcrafter `178 142 28` · Houzs Century `44 104 196` · Hookka `44 142 88` · The Conts `132 84 196`; changed in the Library (note 14) |
| Menu icons | My Space `oklch(.62 .15 50)` · Work List `.55 .17 250` · Calendar `.58 .18 350` · Claim `.56 .13 155` · Performance `.55 .18 295` · Overview `.57 .1 195` · Ads `.54 .12 235` · Products `.56 .17 285` · Social `.58 .18 350` · Library `.6 .12 80` · Product `.56 .12 128` · Tracking `.55 .17 270` · Builder `.57 .18 320` · Billing `.56 .13 145` · Pool `.56 .13 240` |
| Type | Inter. 12 small · 14 text · 17 titles; large figures 28 to 34, 650. Nothing under 11 |
| Shape | controls 36 px high, radius 18; cards radius 26, padding 18, no border and no shadow; gap 8 |
| Glass (bar, lists, chat) | `rgb(255 255 255 / .64)`, `blur(22px) saturate(1.8)`, a hairline `0 0 0 .5px rgb(0 0 0 / .1)`, `0 10px 30px -10px rgb(0 0 0 / .16)` |
| Black button | white words on ink, radius 18; grey button `rgb(0 0 0 / .06)` |

Icons are line icons, 24 px grid, 1.75 stroke, drawn as masks in the CSS (`.ap_i-*`); no emoji anywhere.

## Kept from the portal
The view switcher, *View as*, the read-only banner, notices, the update prompt, permissions by tab. `PortalFrame` must go on drawing Marketing's pages the same in every view.

## Done when
- Every row leads where it says, for a manager and for a staff login; staff do not see Tracking, Builder, Billing, Pool.
- The bar never hides the first or the last line of a page, at 1440, 1180 and 390 px.
- Text size XL and Compact break nothing.
