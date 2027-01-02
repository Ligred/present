import { isAuthRetryableFetchError, type AuthError, type User } from "@supabase/supabase-js";

export type FormStep = "signIn" | "register" | "confirm" | "forgot" | "reset";
export type Step = "welcome" | FormStep;

export interface Values {
  name: string;
  email: string;
  password: string;
  code: string;
}

export const codeLength = 6;
/** Whether nothing of the emailed code is missing. */
export const isWholeCode = (code: string) => code.trim().length === codeLength;

const fields: Record<FormStep, (keyof Values)[]> = {
  signIn: ["email", "password"],
  register: ["name", "email", "password"],
  confirm: ["code"],
  forgot: ["email"],
  reset: ["code", "password"],
};
/** What a step asks for. */
export const fieldsOf = (step: FormStep, askPassword: boolean): (keyof Values)[] =>
  step === "confirm" && askPassword ? [...fields.confirm, "password"] : fields[step];

export const needsCaptcha = (step: Step) => ["signIn", "register", "forgot"].includes(step);
export const showsCodeHint = (step: Step) => ["confirm", "reset"].includes(step);

const errorKeys = {
  invalid_credentials: "auth.errors.credentials",
  otp_expired: "auth.errors.code",
  weak_password: "auth.errors.weakPassword",
  captcha_failed: "auth.errors.captcha",
  over_request_rate_limit: "auth.errors.tooMany",
  over_email_send_rate_limit: "auth.errors.tooMany",
} as const;

/** No answer, or one from in front of the server. A 500 is about the request, such as a mail. */
const isAsleep = (error: AuthError) =>
  isAuthRetryableFetchError(error) && navigator.onLine && error.status !== 500;

/** Translation key for an auth server error; never its raw message. */
export function errorKey(error: AuthError) {
  if (isAsleep(error)) return "auth.errors.asleep" as const;
  return errorKeys[error.code as keyof typeof errorKeys] ?? "auth.errors.generic";
}

export type ErrorKey = ReturnType<typeof errorKey> | "auth.errors.taken";

/** The field an error is about; most are about none. */
export function fieldOf(error: ErrorKey | undefined): keyof Values | undefined {
  if (error === "auth.errors.code") return "code";
  if (error === "auth.errors.credentials" || error === "auth.errors.weakPassword") {
    return "password";
  }
  return undefined;
}

/**
 * Whether a registration met an account with this address, and so no letter was sent. Depending on
 * its settings the server says so, or answers with a user who has no way to sign in.
 */
export const isTaken = (user: User | null, error: AuthError | null) =>
  error?.code === "user_already_exists" || user?.identities?.length === 0;

// the code step must survive a reload while the person reads their mail
const storageKey = "present.auth";

export function loadPending(): { step: Step; email: string } {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? "") as {
      step: Step;
      email: string;
    };
    if (showsCodeHint(stored.step)) return stored;
  } catch {
    // nothing pending
  }
  return { step: "welcome", email: "" };
}

export function savePending(step: Step, email: string): void {
  if (showsCodeHint(step)) {
    sessionStorage.setItem(storageKey, JSON.stringify({ step, email }));
  } else sessionStorage.removeItem(storageKey);
}
