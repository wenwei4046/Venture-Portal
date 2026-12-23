---
paths:
  - "src/lib/mcp/**"
  - "src/app/api/mcp/**"
  - "src/app/.well-known/**"
  - "src/app/*/oauth/**"
  - "src/components/member/AgentConsentForm.tsx"
  - "supabase/migrations/*ai_connector*"
  - "tests/member-sql/validate-ai-connector.mjs"
---

# The AI connector — an AI agent reads the portal (MCP)

**AN AI AGENT READS THE PORTAL AS THE PERSON WHO CONNECTED IT, AND WRITES NOTHING (2026-12-24 — the owner: "i want build a ai connecter, for venture portal that can have a mcp to let duet connet, to read and access all the fucntion by using ai agent"):**
- **The address:** `https://erp.houzsventure.com/api/mcp/v1`, a remote MCP server (Streamable HTTP, one JSON answer a message, no session, no stream). Duet is read as Claude's Duet, which reaches MCP servers through the person's Claude connectors (said to the owner; another agent is a host in `TRUSTED_HOSTS`, `lib/mcp/consent.ts`).
- **Signing in** is Supabase Auth's own OAuth 2.1 server (beta): the 401 names `/.well-known/oauth-protected-resource/api/mcp/v1`, that names `<project>.supabase.co/auth/v1`, which sends the person to **`/oauth/consent`**. Needs, on the Supabase dashboard: Authentication › OAuth Server on, Authorization Path `/oauth/consent`, dynamic registration on, Site URL the portal's. Turning the OAuth Server off turns the connector off.
- **Who:** Ultimate full access (`view_switch`) — asked on the consent page, on every message and by the catalogue function. A narrower template is NOT let in: a closed tab hides some things in the page alone, and the agent has no page. Opening it to others needs that answered first.
- **Where the key may go:** any program may register itself as "Claude", so the consent page allows only a return address on claude.ai / claude.com, and checks it again on Allow.
- **Read-only by the database.** PostgREST runs a GET in a READ ONLY transaction, where PostgreSQL refuses every write, a DEFINER function's included (25006). `readsOnly` (`lib/mcp/caller.ts`) lets the client send only GET / HEAD and one POST: `log_data_access`. Never add another; never the service role.
- **What it may ask for** is `ai_connector_catalogue()` (mig `20261224090000`), read live: every table / view and column `authenticated` may SELECT and every function it may EXECUTE that is not VOLATILE. A new read function is there by itself — give it a COMMENT, which is what the agent reads. Kept back by name: `KEPT_BACK` (`lib/mcp/catalogue.ts`).
- **What is hidden** (`lib/mcp/hide.ts`), on top of the database's own: NRICs (by name and by shape), passports, secrets, public links' codes, signatures; account numbers show their last four. By the field's NAME, so a new private field is named as the others are, or added there. A hidden column cannot be filtered or sorted by, and columns are exact names (an alias would carry one out). Salaries, customers and chats ARE read.
- **Written down:** every tool call, before it reads, in `access_log` (`resource_type` `ai_connector`, the OAuth client and arguments in `metadata`); if that fails nothing is read.
- **Known, left:** the OAuth key is a session token of the person's. Our endpoint only reads with it, but whoever held the key itself could call the database directly as that person. It goes to Claude's servers alone. Closing that means refusing writes to a token with a `client_id` in a PostgREST pre-request function, which would run on every request the portal makes — its own decision.
- **Writes are not built.** An action's rules live in its Server Action (journals, revalidation, the page's boxes), so an agent must never call a write RPC straight; each would be its own tool over the same code the page uses, proposed and then confirmed by the person.
- Tests: `lib/mcp/mcp.test.ts`, `(auth)/oauth/consent/page.test.tsx`, `tests/member-sql/validate-ai-connector.mjs`.
