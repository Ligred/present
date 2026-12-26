import type { AuthError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "../../auth/supabase.js";
import { errorKey } from "../auth/flow.js";
import { forgetGuest, rememberGuest } from "./merge.js";

type Step = "email" | "code" | "exists";

// the code step must survive a reload while the person reads their mail; the password is not kept
const key = "present.upgrade";
const keepEmail = (email: string) => sessionStorage.setItem(key, email);
export const forgetUpgrade = () => sessionStorage.removeItem(key);

/** Adds an email and password to a guest, or moves the guest into the account that has it. */
export function useUpgrade() {
  const client = useQueryClient();
  const [pending] = useState(() => sessionStorage.getItem(key) ?? "");
  const [step, setStep] = useState<Step>(pending ? "code" : "email");
  const [askPassword, setAskPassword] = useState(pending !== "");
  const [resent, setResent] = useState(false);
  const [values, setValues] = useState({ email: pending, password: "", code: "" });
  // a code is consumed once, even if saving the password then fails
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<ReturnType<typeof errorKey>>();
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { email, password } = values;

  async function sendCode(): Promise<AuthError | null> {
    const { error: failed } = await supabase.auth.updateUser({ email });
    if (failed?.code === "email_exists") {
      forgetUpgrade();
      setValues((current) => ({ ...current, password: "" }));
      setStep("exists");
      return null;
    }
    if (failed) return failed;
    keepEmail(email);
    setStep("code");
    return null;
  }

  async function verify(): Promise<AuthError | null> {
    if (!verified) {
      const checked = await supabase.auth.verifyOtp({
        email,
        token: values.code.trim(),
        type: "email_change",
      });
      if (checked.error) return checked.error;
      setVerified(true);
    }
    const saved = await supabase.auth.updateUser({ password });
    // another password can be tried, and the code is not needed again
    if (saved.error) {
      setAskPassword(true);
      return saved.error;
    }
    forgetUpgrade();
    // the new token no longer says "guest"
    await supabase.auth.refreshSession();
    await client.invalidateQueries();
    return null;
  }

  async function signInAndMove(): Promise<AuthError | null> {
    await rememberGuest();
    const { error: failed } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken: captcha },
    });
    if (failed) {
      forgetGuest();
      setCaptcha("");
      setAttempt((value) => value + 1);
    } else await client.resetQueries();
    return failed;
  }

  const actions = { email: sendCode, code: verify, exists: signInAndMove };

  async function run(action: () => Promise<AuthError | null>): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    setResent(false);
    const failed = await action();
    if (failed) setError(errorKey(failed));
    setBusy(false);
    return !failed;
  }

  /** For a mistyped address: the code went to nobody, or to somebody else. */
  function changeEmail() {
    forgetUpgrade();
    setError(undefined);
    setResent(false);
    setAskPassword(false);
    setValues((current) => ({ ...current, code: "" }));
    setStep("email");
  }

  return {
    step,
    values,
    change: (name: keyof typeof values, value: string) =>
      setValues((current) => ({ ...current, [name]: value })),
    submit: () => run(actions[step]),
    resend: async () => setResent(await run(sendCode)),
    changeEmail,
    askPassword,
    verified,
    resent,
    busy,
    error,
    attempt,
    setCaptcha,
    canSubmit: !busy && (step !== "exists" || captcha !== ""),
  };
}
