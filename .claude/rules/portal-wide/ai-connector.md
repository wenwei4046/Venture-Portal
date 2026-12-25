---
paths:
  - "src/lib/mcp/**"
  - "src/app/api/mcp/**"
  - "src/app/.well-known/**"
  - "src/app/*/oauth/**"
  - "src/app/*/ai-connector/**"
  - "src/test/tab-reads.ts"
  - "src/test/page-reads-scan.ts"
  - "src/test/server-graph.ts"
  - "src/components/member/AgentConsentForm.tsx"
  - "supabase/migrations/*ai_connector*"
  - "tests/member-sql/validate-ai-connector*.mjs"
---

# The AI connector — an AI agent reads the portal (MCP)

**AN AI AGENT READS THE PORTAL AS THE PERSON WHO CONNECTED IT, AND WRITES NOTHING (2026-12-24 — the owner: "i want build a ai connecter, for venture portal that can have a mcp to let duet connet, to read and access all the fucntion by using ai agent"):**
- **The address:** `https://erp.houzsventure.com/api/mcp/v1`, a remote MCP server (Streamable HTTP, one JSON answer a message, no session, no stream). Duet is read as Claude's Duet, which reaches MCP servers through the person's Claude connectors (said to the owner; another agent is a host in `TRUSTED_HOSTS`, `lib/mcp/consent.ts`).
- **Signing in** is Supabase Auth's own OAuth 2.1 server (beta): the 401 names `/.well-known/oauth-protected-resource/api/mcp/v1`, that names `<project>.supabase.co/auth/v1`, which sends the person to **`/oauth/consent`**. Needs, on the Supabase dashboard: Authentication › OAuth Server on, Authorization Path `/oauth/consent`, dynamic registration on, Site URL the portal's. Turning the OAuth Server off turns the connector off.
- **Who:** whoever the Principal allows on AI Connector, and Ultimate full access (`view_switch`) without asking — `ai_connector_mine()`, asked on the consent page, on every message and by the catalogue function. EACH PERSON'S AI, below.
- **Where the key may go:** any program may register itself as "Claude", so the consent page allows only a return address on claude.ai / claude.com, and checks it again on Allow.
- **Read-only by the database.** PostgREST runs a GET in a READ ONLY transaction, where PostgreSQL refuses every write, a DEFINER function's included (25006). `readsOnly` (`lib/mcp/caller.ts`) lets the client send only GET / HEAD and the two POSTs that write a question down: `ai_connector_asked`, `ai_connector_answered`. Never add another; never the service role.
- **What it may ask for** is `ai_connector_catalogue()` (mig `20261224090000`), read live: every table / view and column `authenticated` may SELECT and every function it may EXECUTE that is not VOLATILE — of the functions, since 2026-12-25, only those a page of the portal asks (`REPORTS`, `lib/mcp/page-data.ts`): 200 of 460 were the database's own helpers, noise in every search. Give a new one a COMMENT, which is what the agent reads; without one it is told the pages that read it. Kept back by name: `KEPT_BACK` (`lib/mcp/catalogue.ts`).
- **What is hidden** (`lib/mcp/hide.ts`), on top of the database's own: NRICs (by name and by shape), passports, secrets, public links' codes, signatures; account numbers show their last four. By the field's NAME, so a new private field is named as the others are, or added there. A hidden column cannot be filtered or sorted by, and columns are exact names (an alias would carry one out). Salaries, customers and chats ARE read.
- **Written down:** every tool call, before it reads, in `access_log` (`resource_type` `ai_connector`, the OAuth client and arguments in `metadata`); if that fails nothing is read. How it came out is added to the same line after the answer has gone.
- **Known, left:** the OAuth key is a session token of the person's. Our endpoint only reads with it, but whoever held the key itself could call the database directly as that person. It goes to Claude's servers alone. Closing that means refusing writes to a token with a `client_id` in a PostgREST pre-request function, which would run on every request the portal makes — its own decision.
- **Writes are not built.** An action's rules live in its Server Action (journals, revalidation, the page's boxes), so an agent must never call a write RPC straight; each would be its own tool over the same code the page uses, proposed and then confirmed by the person.
- Tests: `lib/mcp/mcp.test.ts`, `(auth)/oauth/consent/page.test.tsx`, `tests/member-sql/validate-ai-connector.mjs`.

**EACH PERSON'S AI READS THEIR OWN PAGES, LESS WHAT THE PRINCIPAL TAKES OFF (2026-12-24 — the owner: "我需要一个 AI Connector，能够调每个人接过来 MCP 后能看到东西的权限（比如能 read 哪一个 page 本身）… 我不要每个人接了之后可以乱读，所以要跟着他自己的 access，来定制化他自己的 MCP access … 我可以看到有一个 link，同时我能够按 block 去移除他们的 access"; mig `20261224200000`):**
- **The page:** Principal's view › Setting › AI Connector, `/ai-connector`, on Settings' own box (`pri.settings`: View reads, Edit changes). The link to connect by; everybody active with their status (Connected · Allowed · Blocked · Not allowed), the linked app, when it last asked; *Allow* / *Block*; *Pages* — a tick per page of theirs, and *Disconnect*. Never while viewing as.
- **Nobody is let in by default but Ultimate full access:** what an AI reads leaves the portal for the AI provider, so the Principal says who first (our choice, said to the owner).
- **Only what was TAKEN OFF is stored** (`ai_connector_access.off`), so the rest follows the person's own tabs (`userTabs`): a page they lose is lost to their AI at once, a page they do not open cannot be given. A save sends only the pages that moved.
- **A page is the tables and reports its screens read** — `TAB_DATA` (`lib/mcp/page-data.ts`): the portal's pages are scanned from the source into `tab-reads.generated.ts`, the Revenue app's written by hand. **After a page reads something new: `npm run ai:pages`** — until then a person's AI lacks the new thing (Ultimate full access with nothing off reads everything, unscoped). `tab-reads.test.ts` fails only when the list names something a page no longer reads, or a tab has no entry.
- **Tables are shared:** a page taken off closes only what no page left on reads too; the window says so (*Partly read on …*, `alsoReadOn`). The Overview gives its summaries alone, never rows.
- **What a page hides by itself, the scope hides** (`lib/mcp/scope.ts`): payroll by person — without `payroll_payouts` / `hr_costing`, `payment_vouchers` loses the payroll vouchers and the journals, approvals and voucher parts are not there at all (`gl_net_by_account` still gives balances); Comm Cal, Sales Groups and Rules are left out for somebody who does not reach every sub-department there; the audit history only with Audit Log and nothing taken off. **A page that starts hiding something in the app alone adds it here.**
- **Block** signs their AI apps out (`auth.oauth_consents` revoked, the apps' own `auth.sessions` deleted — never the person's own sign-ins) and holds until Allow; **Disconnect** signs out and they may connect again. Both count at the next question: the key itself lives up to an hour, so `ai_connector_mine()` asks whether its session does. (*Known, left*, above, still holds for that hour.)
- Tests: `lib/mcp/mcp.test.ts` › one person's pages, `ai-connector/_components/AiConnectorView.test.tsx`, `tests/member-sql/validate-ai-connector-access.mjs`.

**EVERY FUNCTION OF THE PORTAL IS A TOOL, AND THE PAGE SAYS WHAT EACH AI ASKED (2026-12-25 — the owner: "要确保每个 function 本身都 list 出来，到底哪些 tools 是可以用的 … 我要能够知道是谁有 connected，同时他的 activity 是怎样 … 去看有什么功能本身是我没有写到、做成 tools"; mig `20261225200000`):**
- **Why:** the connector had five general tools, and what a page works out in TypeScript was reachable by none of them: people's AIs searched "P&L", "cash flow", "who has not replied" and found nothing, or added raw rows up themselves.
- **A tool stands for pages of the portal and runs THE PAGE'S OWN READER** — `lib/mcp/toolkit/<view>.ts`, written with `tool` / `listTool` (`lib/mcp/tool.ts`). Never a rule copied into a tool: a read that sits in `page.tsx` moves word for word into a `_lib/…-read.ts` both call. So its figures are the page's, and a page changed is a tool changed.
- **How a reader runs without a browser:** inside `asAgent` (`lib/mcp/session.ts`) `createClient()` answers with the person's own read-only session, `getUser()` / `requirePage()` / `requireActionOn()` with the person, their tabs less the ones taken off, and `adminClient()` throws. Every `.rpc()` goes out as a GET: a null argument is left out, so one with no DEFAULT needs a real value.
- **It opens for whoever its page opens for:** `pages: ['/route']` is the tab, `may` the page's own gate — BOTH are asked, and what the page narrows inside (payroll by department, the sub-departments reached, masked pay) the tool narrows with the same helper. A tool with neither is about the caller alone, and is named in `toolkit.test.ts`.
- **A NEW PAGE GETS A TOOL, OR A REASON** in `lib/mcp/coverage.ts`: `toolkit.test.ts` fails until it has one; the page lists the reasons under the tools. Forms and prints need neither. A page that reads through the service role cannot be a tool.
- **Nothing a tool imports may be a screen's own code** — a 'use client' file, a module of hooks (`test/server-graph.ts`; the same test). Vitest runs it without a word; Next refuses the build, or calls a function that is not there. Put the pure half in a `.ts` beside it.
- **Few words:** an AI app may carry every tool's definition in each conversation — `about` in one to three sentences, 600 characters at most.
- **An AI app may keep the list of tools it got when it was connected** (Claude's phone and desktop apps; the web app and Claude Code ask again): `run_report` takes any tool's name, `find_data` finds them first, `whoami` lists them. For the new ones to show by name there: remove the connector and add it again.
- **Try one on the real data**, read-only and written down nowhere: `lib/mcp/live.test.ts` (its head says how).
- **What each AI asked:** `ai_connector_asked` writes the question under an AI app's key alone, `ai_connector_answered` how it came out — answered with how many rows, nothing found, not open to them (in the words the AI was told), the portal's error. Never the answer itself. Read back by `ai_connector_activity` / `_usage` / `_people`, on Settings · View.
- **Who has which tool** is worked out as the connector does it (`lib/mcp/reader.ts`, `tool-list.ts`), from `ai_connector_persons()` — everybody let in, each answered as themselves.
- **The apps shown are the ones signed in** (`auth.sessions`), not consents: one whose app never came for its key is no connection.
- **Writes are still not built**: the owner's to decide.
- Tests: `lib/mcp/{named,toolkit,tool-list,activity}.test.ts`, `ai-connector/_components/AiConnectorView.test.tsx`, `ai-connector/export/route.test.ts`, `tests/member-sql/validate-ai-connector-activity.mjs`.
