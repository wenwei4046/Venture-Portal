import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VIEW_AS_COOKIE, VIEW_AS_MIRROR_COOKIE, VIEW_AS_PERSON_COOKIE, VIEW_AS_PERSON_MARK } from "@/lib/view-as";
import MemberLoginScreen from "@/components/member/MemberLoginScreen";
import type { ResetLinkState } from "@/components/member/ForgotPasswordForm";
import { marketingReturn } from "@/lib/login-return";
import { consentReturn } from "@/lib/mcp/consent";
import { resetEmailProblem, resetSendRefusal, resetSentNote } from "@/lib/password-reset";

export const metadata = { title: "Sign In · HOUZS Venture" };

/**
 * Where a sign-in may return to (2026-10-11): only the phone apps — the HR app
 * sends `?next=/hr-app`, the Finance app (2026-10-15) `?next=/fin-app`, Lead
 * View's (2026-11-28) `?next=/lead-app`, the Marketing app (2026-11-28)
 * `?next=/mkt-app` — and the AI connector's two pages (2026-12-24 / 26,
 * lib/mcp/consent.ts), and since 2026-12-28 the page of Marketing's that was asked
 * for (lib/login-return.ts); anything else is ignored, so the address can never send
 * a signed-in person off the portal.
 */
const RETURNS: ReadonlySet<string> = new Set(["/hr-app", "/fin-app", "/lead-app", "/mkt-app"]);

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const back = next && RETURNS.has(next) ? next : consentReturn(next) ?? marketingReturn(next);

  async function signIn(form: FormData) {
    "use server";
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    if (error || !data.user)
      return { error: "The email or password is incorrect. Please try again." };

    const { data: profile } = await supabase
      .from("users")
      .select("is_active, role")
      .eq("id", data.user.id)
      .maybeSingle();
    if (!profile?.is_active) {
      // Only the session this sign-in just opened. An inactive account is
      // refused on every request anyway, and a failed read looks the same.
      await supabase.auth.signOut({ scope: "local" });
      return { error: "Your account is not active. Please contact HR." };
    }

    // A fresh sign-in starts in the account's own view, not a previous mask.
    (await cookies()).delete(VIEW_AS_COOKIE);
    (await cookies()).delete(VIEW_AS_MIRROR_COOKIE);
    // Viewing as somebody ends with the session that started it (2026-10-11): on
    // the shared office PC the next account must not inherit a read-only browser.
    (await cookies()).delete(VIEW_AS_PERSON_COOKIE);
    (await cookies()).delete(VIEW_AS_PERSON_MARK);
    redirect(back ?? (profile.role === "revenue_member" ? "/member" : "/dashboard"));
  }

  /**
   * Forgot password (2026-11-14): Supabase emails the login a link to /reset-password
   * (supabase/templates/recovery.html). The anon client, no service role: an address with no
   * login gets the same answer and no email, so the box tells nobody who works here.
   */
  async function sendResetLink(form: FormData): Promise<ResetLinkState> {
    "use server";
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const problem = resetEmailProblem(email);
    if (problem) return { error: problem };
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) {
      const said = resetSendRefusal(error.code);
      if (!said) console.error("[password] reset link refused", JSON.stringify({ code: error.code ?? null, status: error.status ?? null }));
      return { error: said ?? "The email could not be sent. Please try again shortly." };
    }
    return { error: "", sent: resetSentNote(email) };
  }

  return <MemberLoginScreen action={signIn} initialError={error} resetAction={sendResetLink} />;
}
