import type { AuthError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useMe } from "../../api/me.js";
import { supabase } from "../../auth/supabase.js";
import { say } from "../../toast.js";
import { errorKey, isWholeCode } from "../auth/flow.js";
import { forgetGuest, rememberGuest } from "./merge.js";

/** Where Google leads back to; the merge goes on from there. */
export const googleReturn = () => `${window.location.origin}/profile`;

type Step = "email" | "code" | "exists";

// the code step must survive a reload while the person reads their mail; the password is not kept
const key = "present.upgrade";
/** What the sheet shows while it is open, so that a reload opens it there again. */
const shownKey = "present.upgrade.shown";
const keepEmail = (email: string) => sessionStorage.setItem(key, email);
/** The account is a full one as soon as the code is accepted, and still has no password then. */
export const isUpgrading = () => sessionStorage.getItem(key) !== null;

interface Shown {
  /** First of all there is a choice of ways. */
  step: "ways" | Step;
  email: string;
}

export const keepShown = (shown: Shown) => sessionStorage.setItem(shownKey, JSON.stringify(shown));
export const forgetShown = () => sessionStorage.removeItem(shownKey);
export function forgetUpgrade() {
  sessionStorage.removeItem(key);
  forgetShown();
}
export function lastShown(): Shown | null {
  const shown = sessionStorage.getItem(shownKey);
  return shown === null ? null : (JSON.parse(shown) as Shown);
}

const beginning = (): { step: Step; email: string } => {
  const waiting = sessionStorage.getItem(key);
  if (waiting) return { step: "code", email: waiting };
  const shown = lastShown();
  return shown && shown.step !== "ways"
    ? { step: shown.step, email: shown.email }
    : { step: "email", email: "" };
};

/** Adds an email and password to a guest, or moves the guest into the account that has it. */
export function useUpgrade() {
  const client = useQueryClient();
  const [start] = useState(beginning);
  const [step, setStep] = useState(start.step);
  // a reload forgets the password
  const [askPassword, setAskPassword] = useState(start.step === "code");
  const [values, setValues] = useState({ email: start.email, password: "", code: "" });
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
  const [resent, setResent] = useState(false);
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
    say("upgraded");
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
    } else {
      setDone(true);
      await client.resetQueries();
    }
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
    resend: async () => {
      // the address may have got an account meanwhile, and then no code was sent
      if ((await run(sendCode)) && isUpgrading()) setResent(true);
    },
    signInWithGoogle: () => run(googleAndMove),
    resent,
    changeEmail,
    askPassword: askPassword || verified,
    verified,
    done,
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
