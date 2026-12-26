import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccountUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { consentPath, isAuthorizationId, isTrustedReturn } from "@/lib/mcp/consent";
import { mineFrom } from "@/lib/mcp/scope";
import MemberLoginScreen from "@/components/member/MemberLoginScreen";
import AgentConsentForm, { type ConsentState } from "@/components/member/AgentConsentForm";

export const metadata = { title: "Connect an AI agent · HOUZS Venture" };

function Stopped({ title, intro }: { title: string; intro: string }) {
  return <MemberLoginScreen panel={{ title, intro, body: null }} />;
}

/** Allowed on Principal's view › AI Connector (Ultimate full access without asking); an answer that did not come is no. */
async function mayConnect(): Promise<boolean> {
  if (!(await getAccountUser())) return false;
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data } = await supabase.rpc("ai_connector_mine");
  return mineFrom(data).allowed;
}

/**
 * The AI connector's approval (2026-12-24): Supabase Auth's OAuth server sends the person here with the request's id, and
 * nothing is given until they press Allow — under their own session. Where the key may go: lib/mcp/consent.ts.
 */
export default async function AgentConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string }>;
}) {
  const { authorization_id: id } = await searchParams;
  if (!isAuthorizationId(id))
    return <Stopped title="This link is not complete." intro="Start again from the app you are connecting." />;

  const user = await getAccountUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(consentPath(id))}`);
  if (!(await mayConnect()))
    return <Stopped title="This account cannot connect an AI agent yet." intro="Ask the Principal to allow it on AI Connector." />;

  const supabase = await createClient();
  const { data: asked, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !asked)
    return <Stopped title="This request has ended." intro="Start again from the app you are connecting." />;

  // Allowed before: Supabase answers with the way back, already signed.
  const back = "redirect_url" in asked ? asked.redirect_url : asked.redirect_uri;
  if (!isTrustedReturn(back))
    return <Stopped title="This app is not allowed." intro="It would send the portal's key to an address that is not Claude's." />;
  if ("redirect_url" in asked) redirect(asked.redirect_url);

  async function decide(form: FormData): Promise<ConsentState | void> {
    "use server";
    // Everything asked again: an action is reachable without its page.
    if (!isAuthorizationId(id) || !(await mayConnect())) redirect("/login");
    const session = await createClient();
    const { data: request } = await session.auth.oauth.getAuthorizationDetails(id);
    const to = request && ("redirect_url" in request ? request.redirect_url : request.redirect_uri);
    if (!isTrustedReturn(to)) return { error: "This request has ended. Start again from the app you are connecting." };
    const { data, error: failed } =
      form.get("decision") === "allow"
        ? await session.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
        : await session.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (failed || !data || !isTrustedReturn(data.redirect_url))
      return { error: "That did not go through. Start again from the app you are connecting." };
    redirect(data.redirect_url);
  }

  return (
    <MemberLoginScreen
      panel={{
        title: "Let an AI agent read the portal?",
        intro: `It will read as ${user.name}, and change nothing without your yes.`,
        body: <AgentConsentForm action={decide} app={asked.client.name} sendsTo={new URL(asked.redirect_uri).hostname} />,
      }}
    />
  );
}
