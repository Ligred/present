import { displayNameMaxLength } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "../../auth/supabase.js";
import { useSession } from "../../auth/use-session.js";
import { Captcha } from "../auth/captcha.js";
import { Field, primaryButton, someText } from "../auth/field.js";
import { errorKey } from "../auth/flow.js";
import { Failure } from "../ui/failure.js";
import { useJoin } from "./use-join.js";

/** Creates the anonymous session a guest joins with; CAPTCHA protects it (FR-010). */
function useGuestSession() {
  const session = useSession();
  const [captcha, setCaptcha] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof errorKey>>();

  async function ensure(name: string): Promise<boolean> {
    if (session) return true;
    if (busy) return false;
    setBusy(true);
    setError(undefined);
    const { error: failed } = await supabase.auth.signInAnonymously({
      options: { captchaToken: captcha, data: { name } },
    });
    setBusy(false);
    if (!failed) return true;
    setError(errorKey(failed));
    // a CAPTCHA token works once
    setCaptcha("");
    setAttempt((value) => value + 1);
    return false;
  }

  return {
    ensure,
    error,
    ready: !busy && (session === true || captcha !== ""),
    widget: session === false && <Captcha key={attempt} onToken={setCaptcha} />,
  };
}

export function GuestEntry({ token }: { token: string }) {
  const { t } = useTranslation();
  const guest = useGuestSession();
  const { join, busy, error } = useJoin(token);
  const [name, setName] = useState("");

  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await guest.ensure(name.trim())) join(name);
      }}
    >
      <Field
        label={t("auth.name")}
        required
        maxLength={displayNameMaxLength}
        pattern={someText}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {guest.widget}
      {guest.error && (
        <p role="alert" className="font-bold text-hot">
          {t(guest.error)}
        </p>
      )}
      <Failure error={error} />
      <button type="submit" className={primaryButton} disabled={busy || !guest.ready}>
        {t("join.join")}
      </button>
    </form>
  );
}
