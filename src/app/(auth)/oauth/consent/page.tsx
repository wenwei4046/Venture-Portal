import { redirect } from "next/navigation";
import { getAccountUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { consentPath, isAuthorizationId, isTrustedReturn, mayConnectAgent } from "@/lib/mcp/consent";
import MemberLoginScreen from "@/components/member/MemberLoginScreen";
import AgentConsentForm, { type ConsentState } from "@/components/member/AgentConsentForm";

export const metadata = { title: "Connect an AI agent · HOUZS Venture" };

function Stopped({ title, intro }: { title: string; intro: string }) {
  return <MemberLoginScreen panel={{ title, intro, body: null }} />;
}

/**
 * The AI connector's approval (2026-12-24): Supabase Auth's OAuth server sends the person here with the request's id, and
 * nothing is given until they press Allow — under their own session. Who may, and where the key may go: lib/mcp/consent.ts.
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
  if (!mayConnectAgent(user))
    return <Stopped title="This account cannot connect an AI agent." intro="Only an account with Ultimate full access can." />;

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
    if (!isAuthorizationId(id) || !mayConnectAgent(await getAccountUser())) redirect("/login");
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
        intro: `It will read as ${user.name}, and cannot change anything.`,
        body: <AgentConsentForm action={decide} app={asked.client.name} sendsTo={new URL(asked.redirect_uri).hostname} />,
      }}
    />
  );
}
