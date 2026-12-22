import type { AuthError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "../../auth/supabase.js";
import { errorKey } from "../auth/flow.js";
import { forgetGuest, rememberGuest } from "./merge.js";

type Step = "email" | "code" | "exists";

/** Adds an email and password to a guest, or moves the guest into the account that has it. */
export function useUpgrade() {
  const client = useQueryClient();
  const [step, setStep] = useState<Step>("email");
  const [values, setValues] = useState({ email: "", password: "", code: "" });
  const [error, setError] = useState<ReturnType<typeof errorKey>>();
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { email, password } = values;

  async function sendCode(): Promise<AuthError | null> {
    const { error: failed } = await supabase.auth.updateUser({ email });
    if (failed?.code === "email_exists") {
      setValues((current) => ({ ...current, password: "" }));
      setStep("exists");
      return null;
    }
    if (!failed) setStep("code");
    return failed;
  }

  async function verify(): Promise<AuthError | null> {
    const checked = await supabase.auth.verifyOtp({
      email,
      token: values.code.trim(),
      type: "email_change",
    });
    if (checked.error) return checked.error;
    const saved = await supabase.auth.updateUser({ password });
    if (saved.error) return saved.error;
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

  async function submit() {
    setBusy(true);
    setError(undefined);
    const failed = await actions[step]();
    if (failed) setError(errorKey(failed));
    setBusy(false);
  }

  return {
    step,
    values,
    change: (name: keyof typeof values, value: string) =>
      setValues((current) => ({ ...current, [name]: value })),
    submit,
    error,
    attempt,
    setCaptcha,
    canSubmit: !busy && (step !== "exists" || captcha !== ""),
  };
}
