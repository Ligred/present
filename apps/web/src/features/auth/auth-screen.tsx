import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "../../auth/supabase.js";
import { Captcha } from "./captcha.js";
import { primaryButton, quietButton } from "./field.js";
import { needsCaptcha, showsCodeHint, type FormStep } from "./flow.js";
import { StepFields } from "./step-fields.js";
import { useAuthFlow } from "./use-auth-flow.js";

// the product name is the same in every language, so it is not a translation
const productName = "present";

type Flow = ReturnType<typeof useAuthFlow>;

/** A screen reader and the keyboard start at the top of each new step. */
function StepHeading({ className, children }: { className: string; children: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [children]);

  return (
    <h1 ref={heading} tabIndex={-1} className={`outline-none ${className}`}>
      {children}
    </h1>
  );
}

export function AuthScreen({
  first,
  onSignedIn,
  onBack,
}: {
  /** The step to start with for who has chosen a way in already. */
  first?: "signIn" | undefined;
  onSignedIn: () => void;
  /** Back to the page the visitor came from; absent where this screen is the first one. */
  onBack?: () => void;
}) {
  const flow = useAuthFlow(onSignedIn, first);

  return flow.step === "welcome" ? (
    <Welcome flow={flow} onBack={onBack} />
  ) : (
    <StepForm flow={flow} step={flow.step} />
  );
}

function Welcome({ flow, onBack }: { flow: Flow; onBack: (() => void) | undefined }) {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-end gap-3 p-6">
      <StepHeading className="text-hero font-extrabold tracking-tight">{productName}</StepHeading>
      <p className="mb-6 text-muted">{t("auth.pitch")}</p>
      {hasGoogle && <GoogleButton />}
      <button type="button" className={primaryButton} onClick={() => flow.go("signIn")}>
        {t("auth.withEmail")}
      </button>
      {onBack && (
        <button type="button" className={quietButton} onClick={onBack}>
          {t("auth.back")}
        </button>
      )}
    </main>
  );
}

export const hasGoogle = import.meta.env.VITE_GOOGLE_SIGN_IN === "true";

export function GoogleButton() {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className={primaryButton}
      onClick={() =>
        void supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: window.location.href },
        })
      }
    >
      {t("auth.google")}
    </button>
  );
}

function StepForm({ flow, step }: { flow: Flow; step: FormStep }) {
  const { t } = useTranslation();

  return (
    <main key={step} className="mx-auto max-w-sm animate-across p-6">
      <StepHeading className="mb-4 text-heading font-extrabold tracking-tight">
        {t(`auth.${step}.title`)}
      </StepHeading>
      {showsCodeHint(step) && (
        <p className="mb-4 text-muted">{t("auth.codeSent", { email: flow.values.email })}</p>
      )}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void flow.submit();
        }}
      >
        <StepFields
          step={step}
          values={flow.values}
          onChange={flow.change}
          askPassword={flow.askPassword}
        />
        {(needsCaptcha(step) || step === "confirm") && (
          <Captcha key={`${step}-${flow.attempt}`} onToken={flow.onCaptcha} />
        )}
        <FormError error={flow.error} />
        <button type="submit" className={primaryButton} disabled={!flow.canSubmit}>
          {t(`auth.${step}.submit`)}
        </button>
      </form>
      {step === "confirm" && <Resend flow={flow} />}
      <Links flow={flow} step={step} />
    </main>
  );
}

function Resend({ flow }: { flow: Flow }) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className={`${quietButton} mt-3`}
      disabled={!flow.canResend}
      onClick={() => void flow.sendNewCode()}
    >
      {t("auth.resend")}
    </button>
  );
}

function FormError({ error }: { error: Flow["error"] }) {
  const { t } = useTranslation();

  return error ? (
    <p role="alert" className="font-bold text-hot">
      {t(error)}
    </p>
  ) : null;
}

function Links({ flow, step }: { flow: Flow; step: FormStep }) {
  const { t } = useTranslation();

  return (
    <div className="mt-3">
      {step === "signIn" && (
        <>
          <button type="button" className={quietButton} onClick={() => flow.go("register")}>
            {t("auth.createAccount")}
          </button>
          <button type="button" className={quietButton} onClick={() => flow.go("forgot")}>
            {t("auth.forgotPassword")}
          </button>
        </>
      )}
      <button
        type="button"
        className={quietButton}
        onClick={() => flow.go(step === "signIn" ? "welcome" : "signIn")}
      >
        {t("auth.back")}
      </button>
    </div>
  );
}
