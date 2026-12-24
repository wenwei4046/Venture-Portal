"use client";

import { useActionState } from "react";
import s from "./MemberLogin.module.css";

export type ConsentState = { error: string };

/** The AI connector's Allow and Cancel (2026-12-24), in the sign-in page's form. */
export default function AgentConsentForm({
  action,
  app,
  sendsTo,
}: {
  action: (form: FormData) => Promise<ConsentState | void>;
  /** The name the app gave itself. */
  app: string;
  /** Where the key goes: the part of the request that cannot be made up. */
  sendsTo: string;
}) {
  const [state, formAction, pending] = useActionState(
    async (_: ConsentState, form: FormData): Promise<ConsentState> => (await action(form)) ?? { error: "" },
    { error: "" },
  );
  return (
    <form className={s.form} action={formAction} aria-label="Connect an AI agent" aria-busy={pending}>
      {state.error && (
        <p className={s.error} role="alert">
          {state.error}
        </p>
      )}
      <div className={s.helpPanel}>
        <strong>{app}</strong> · {sendsTo}
        <br />
        It can read the pages you open that the Principal allows it, salaries, customers and chats among them where you see them, and
        sends them to the AI provider. NRICs
        and full bank account numbers stay hidden.
      </div>
      <button className={s.submit} type="submit" name="decision" value="allow" disabled={pending}>
        {pending && <span className={s.submitSpinner} aria-hidden="true" />}
        {pending ? "Connecting…" : "Allow"}
      </button>
      <button className={`${s.helpToggle} ${s.backLink}`} type="submit" name="decision" value="cancel" disabled={pending}>
        Cancel
      </button>
    </form>
  );
}
