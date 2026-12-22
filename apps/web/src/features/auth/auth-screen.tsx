import { Turnstile } from "@marsidev/react-turnstile";
import { useTranslation } from "react-i18next";
import { supabase } from "../../auth/supabase.js";
import { primaryButton, quietButton } from "./field.js";
import { needsCaptcha, showsCodeHint, type FormStep } from "./flow.js";
import { StepFields } from "./step-fields.js";
import { useAuthFlow } from "./use-auth-flow.js";

// the product name is the same in every language, so it is not a translation
const productName = "present";

type Flow = ReturnType<typeof useAuthFlow>;

export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const flow = useAuthFlow(onSignedIn);

  return flow.step === "welcome" ? (
    <Welcome flow={flow} />
  ) : (
    <StepForm flow={flow} step={flow.step} />
  );
}

function Welcome({ flow }: { flow: Flow }) {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-end gap-3 p-6">
      <h1 className="text-hero font-extrabold tracking-tight">{productName}</h1>
      <p className="mb-6 text-muted">{t("auth.pitch")}</p>
      {import.meta.env.VITE_GOOGLE_SIGN_IN === "true" && <GoogleButton />}
      <button type="button" className={primaryButton} onClick={() => flow.go("signIn")}>
        {t("auth.withEmail")}
      </button>
    </main>
  );
}

function GoogleButton() {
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
    <main className="mx-auto max-w-sm p-6">
      <h1 className="mb-4 text-heading font-extrabold tracking-tight">{t(`auth.${step}.title`)}</h1>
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
        <StepFields step={step} values={flow.values} onChange={flow.change} />
        {needsCaptcha(step) && (
          <Captcha key={`${step}-${flow.attempt}`} onToken={flow.setCaptcha} />
        )}
        <FormError error={flow.error} />
        <button type="submit" className={primaryButton} disabled={!flow.canSubmit}>
          {t(`auth.${step}.submit`)}
        </button>
      </form>
      <Links flow={flow} step={step} />
    </main>
  );
}

function Captcha({ onToken }: { onToken: (token: string) => void }) {
  const { i18n } = useTranslation();

  return (
    <Turnstile
      siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
      options={{ language: i18n.language, size: "flexible" }}
      onSuccess={onToken}
      onExpire={() => onToken("")}
    />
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
