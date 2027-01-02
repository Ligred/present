import type { AuthError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useMe } from "../../api/me.js";
import { supabase } from "../../auth/supabase.js";
import { errorKey, isWholeCode } from "../auth/flow.js";
import { forgetGuest, rememberGuest } from "./merge.js";

/** Where Google leads back to; the merge goes on from there. */
export const googleReturn = () => `${window.location.origin}/profile`;

type Step = "email" | "code" | "exists";

// the code step must survive a reload while the person reads their mail; the password is not kept
const key = "present.upgrade";
const keepEmail = (email: string) => sessionStorage.setItem(key, email);
export const forgetUpgrade = () => sessionStorage.removeItem(key);
/** The account is a full one as soon as the code is accepted, and still has no password then. */
export const isUpgrading = () => sessionStorage.getItem(key) !== null;

/** Adds an email and password to a guest, or moves the guest into the account that has it. */
export function useUpgrade() {
  const client = useQueryClient();
  const [pending] = useState(() => sessionStorage.getItem(key) ?? "");
  const [step, setStep] = useState<Step>(pending ? "code" : "email");
  // a reload forgets the password
  const [askPassword, setAskPassword] = useState(pending !== "");
  const [resent, setResent] = useState(false);
  const [values, setValues] = useState({ email: pending, password: "", code: "" });
  // a code is consumed once, even if saving the password then fails
  const [accepted, setAccepted] = useState(false);
  const { data: me } = useMe();
  // also when the page was read again since
  const verified = accepted || me?.isGuest === false;
  const [done, setDone] = useState(false);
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
      if (checked.error) {
        // it may have been accepted before, with only the answer lost: a new token tells
        const { data } = await supabase.auth.refreshSession();
        if (data.user?.is_anonymous !== false) return checked.error;
      }
      setAccepted(true);
    }
    const saved = await supabase.auth.updateUser({ password });
    // another password can be tried; the same one was saved, and only the answer was lost
    if (saved.error && saved.error.code !== "same_password") return saved.error;
    forgetUpgrade();
    setDone(true);
    // the new token no longer says "guest"
    await supabase.auth.refreshSession();
    await client.invalidateQueries();
    return null;
  }

  async function signInAndMove(): Promise<AuthError | null> {
    const lost = await rememberGuest();
    if (lost) return lost;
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

  const googleAndMove = async (): Promise<AuthError | null> =>
    (await rememberGuest()) ??
    (
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: googleReturn() },
      })
    ).error;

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
    // the password of the account that has this address is not one for a new account
    setValues((current) => ({
      ...current,
      code: "",
      password: step === "exists" ? "" : current.password,
    }));
    setStep("email");
  }

  return {
    step,
    values,
    change: (name: keyof typeof values, value: string) =>
      setValues((current) => ({ ...current, [name]: value })),
    submit: () => run(actions[step]),
    resend: async () => setResent(await run(sendCode)),
    signInWithGoogle: () => run(googleAndMove),
    changeEmail,
    askPassword: askPassword || verified,
    verified,
    done,
    // the address may have got an account meanwhile, and then no code was sent
    resent: resent && step === "code",
    busy,
    error,
    attempt,
    setCaptcha,
    canSubmit:
      !busy &&
      (step !== "exists" || captcha !== "") &&
      (step !== "code" || verified || isWholeCode(values.code)),
  };
}
