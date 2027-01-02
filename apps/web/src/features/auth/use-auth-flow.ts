import type { AuthError } from "@supabase/supabase-js";
import { useRef, useState } from "react";
import { supabase } from "../../auth/supabase.js";
import { say } from "../../toast.js";
import {
  errorKey,
  fieldOf,
  isTaken,
  isWholeCode,
  loadPending,
  needsCaptcha,
  savePending,
  showsCodeHint,
  type ErrorKey,
  type FormStep,
  type Step,
  type Values,
} from "./flow.js";

/** `first` is where it begins, unless a code is still waited for. */
export function useAuthFlow(onSignedIn: () => void, first: Step = "welcome") {
  const [pending] = useState(loadPending);
  const [step, setStep] = useState<Step>(pending.step === "welcome" ? first : pending.step);
  const [cameFrom, setCameFrom] = useState<Step>("welcome");
  const [values, setValues] = useState<Values>({
    name: "",
    email: pending.email,
    password: "",
    code: "",
  });
  const [error, setError] = useState<ErrorKey>();
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [attempt, setAttempt] = useState(0);
  // a code is consumed once, even if saving the password then fails
  const verified = useRef(false);
  // a reload forgets the password, which is never stored, so the code step asks for it again
  const [askPassword, setAskPassword] = useState(pending.step === "confirm");
  // an unconfirmed sign-in is owed a code as soon as there is a fresh CAPTCHA token
  const owesCode = useRef(false);

  const go = (next: Step) => {
    savePending(next, values.email);
    setError(undefined);
    setValues((current) => ({ ...current, code: "" }));
    verified.current = false;
    if (next === "confirm") setAskPassword(false);
    setCameFrom(step);
    setStep(next);
  };
  /** Where the arrow leads. Not to a form that would send another letter at once. */
  const before = step === "signIn" ? "welcome" : step === "register" ? cameFrom : "signIn";
  const change = (name: keyof Values, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    // it was about what stood there
    if (fieldOf(error)) setError(undefined);
  };

  const finish = () => {
    savePending("welcome", "");
    onSignedIn();
  };

  /** A CAPTCHA token works once, so every call gets a fresh widget. */
  const newCaptcha = () => {
    setCaptcha("");
    setAttempt((value) => value + 1);
  };

  async function setPassword(password: string): Promise<AuthError | null> {
    const { error: failed } = await supabase.auth.updateUser({ password });
    if (failed && failed.code !== "same_password") return failed;
    await supabase.auth.signOut({ scope: "others" });
    return null;
  }

  async function verify(type: "email" | "recovery"): Promise<AuthError | null> {
    if (verified.current) return null;
    const { error: failed } = await supabase.auth.verifyOtp({
      email: values.email,
      token: values.code.trim(),
      type,
    });
    verified.current = !failed;
    return failed;
  }

  /** Verifies the emailed code, then saves the password if there is one to save. */
  async function finishWithCode(type: "email" | "recovery"): Promise<AuthError | null> {
    const failed =
      (await verify(type)) ?? (values.password ? await setPassword(values.password) : null);
    if (!failed) finish();
    return failed;
  }

  const actions: Record<FormStep, () => Promise<AuthError | null>> = {
    async signIn() {
      const { error: failed } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
        options: { captchaToken: captcha },
      });
      if (failed?.code === "email_not_confirmed") {
        owesCode.current = true;
        go("confirm");
        return null;
      }
      if (!failed) finish();
      return failed;
    },
    async register() {
      const { data, error: failed } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: { data: { name: values.name.trim() }, captchaToken: captcha },
      });
      if (isTaken(data.user, failed)) {
        change("password", "");
        go("signIn");
        setError("auth.errors.taken");
        return null;
      }
      if (!failed) go("confirm");
      return failed;
    },
    // a repeated registration may have kept an earlier password, so it is set again
    confirm: () => finishWithCode("email"),
    async forgot() {
      const { error: failed } = await supabase.auth.resetPasswordForEmail(values.email, {
        captchaToken: captcha,
      });
      if (!failed) {
        change("password", "");
        go("reset");
      }
      return failed;
    },
    reset: () => finishWithCode("recovery"),
  };

  /** `quiet` errors are not shown: the person did not ask for that call. */
  async function resend(token: string, quiet: string[] = []): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    const { email } = values;
    const { error: failed } = await (step === "reset"
      ? supabase.auth.resetPasswordForEmail(email, { captchaToken: token })
      : supabase.auth.resend({ type: "signup", email, options: { captchaToken: token } }));
    if (failed && !quiet.includes(failed.code ?? "")) setError(errorKey(failed));
    newCaptcha();
    setBusy(false);
    return !failed;
  }

  async function sendNewCode(): Promise<boolean> {
    if (busy || !(await resend(captcha))) return false;
    // the one that was typed is over
    change("code", "");
    say("resent");
    return true;
  }

  const onCaptcha = (token: string) => {
    setCaptcha(token);
    if (!owesCode.current || !token) return;
    owesCode.current = false;
    // a code sent moments ago makes the automatic one unnecessary
    void resend(token, ["over_email_send_rate_limit"]);
  };

  const canSubmit =
    !busy &&
    (!needsCaptcha(step) || captcha !== "") &&
    (!showsCodeHint(step) || isWholeCode(values.code));

  async function submit() {
    if (step === "welcome" || busy) return;
    setBusy(true);
    setError(undefined);
    const failed = await actions[step]();
    if (failed) setError(errorKey(failed));
    newCaptcha();
    setBusy(false);
  }

  return {
    step,
    values,
    change,
    go,
    before,
    submit,
    error,
    canSubmit,
    attempt,
    askPassword,
    canResend: !busy && captcha !== "",
    sendNewCode,
    onCaptcha,
  };
}
