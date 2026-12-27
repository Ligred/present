import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "../../auth/supabase.js";
import { Captcha } from "../auth/auth-screen.js";
import { Field, primaryButton, quietButton } from "../auth/field.js";
import { rememberGuest } from "./merge.js";
import { useUpgrade } from "./use-upgrade.js";

type Upgrade = ReturnType<typeof useUpgrade>;

const submitLabels = {
  email: "account.sendCode",
  code: "auth.confirm.submit",
  exists: "account.merge",
} as const;

export function KeepAccess() {
  const { t } = useTranslation();
  const upgrade = useUpgrade();
  const title = useRef<HTMLHeadingElement>(null);
  if (upgrade.done) return null;

  return (
    <section aria-labelledby="keep-access" className="mb-8">
      <h2
        ref={title}
        tabIndex={-1}
        id="keep-access"
        className="outline-none mb-2 text-title font-extrabold"
      >
        {t("account.keep")}
      </h2>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void upgrade.submit();
        }}
      >
        <Fields upgrade={upgrade} />
        {upgrade.error && (
          <p role="alert" className="font-bold text-hot">
            {t(upgrade.error)}
          </p>
        )}
        <button type="submit" className={primaryButton} disabled={!upgrade.canSubmit}>
          {t(submitLabels[upgrade.step])}
        </button>
      </form>
      <OtherWays
        upgrade={upgrade}
        onOtherEmail={() => {
          upgrade.changeEmail();
          // the button goes away with the step, and the focus would go with it
          title.current?.focus();
        }}
      />
      {upgrade.step !== "code" && import.meta.env.VITE_GOOGLE_SIGN_IN === "true" && <Google />}
    </section>
  );
}

function Fields({ upgrade }: { upgrade: Upgrade }) {
  const { t } = useTranslation();
  const { step, values, change } = upgrade;

  const newPassword = (
    <Field
      label={t("account.newPassword")}
      type="password"
      required
      minLength={8}
      autoComplete="new-password"
      value={values.password}
      onChange={(event) => change("password", event.target.value)}
    />
  );
  if (step === "code") {
    return (
      <>
        {!upgrade.verified && (
          <>
            <p className="break-words text-muted">{t("auth.codeSent", { email: values.email })}</p>
            <Field
              label={t("auth.code")}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              value={values.code}
              onChange={(event) => change("code", event.target.value)}
            />
          </>
        )}
        {upgrade.askPassword && newPassword}
      </>
    );
  }
  if (step === "exists") return <Exists upgrade={upgrade} />;
  return (
    <>
      <Field
        label={t("auth.email")}
        type="email"
        required
        autoComplete="email"
        value={values.email}
        onChange={(event) => change("email", event.target.value)}
      />
      {newPassword}
    </>
  );
}

/** For a letter that does not come, or an address that is not the right one. */
function OtherWays({ upgrade, onOtherEmail }: { upgrade: Upgrade; onOtherEmail: () => void }) {
  const { t } = useTranslation();
  if (upgrade.step === "email" || upgrade.verified) return null;

  return (
    <div className="mt-3">
      {upgrade.step === "code" && (
        <button
          type="button"
          className={quietButton}
          disabled={upgrade.busy}
          onClick={() => void upgrade.resend()}
        >
          {t("auth.resend")}
        </button>
      )}
      <button
        type="button"
        className={quietButton}
        // an answer that is on its way would lead back to the address that is left
        disabled={upgrade.busy}
        onClick={onOtherEmail}
      >
        {t("account.otherEmail")}
      </button>
      <p role="status" className="text-ok-text">
        {upgrade.resent && t("auth.resent")}
      </p>
    </div>
  );
}

function Exists({ upgrade }: { upgrade: Upgrade }) {
  const { t } = useTranslation();

  return (
    <>
      <p className="font-bold">{t("account.exists")}</p>
      <p className="text-muted">{t("account.existsHint")}</p>
      <Field
        label={t("auth.password")}
        type="password"
        required
        autoComplete="current-password"
        value={upgrade.values.password}
        onChange={(event) => upgrade.change("password", event.target.value)}
      />
      <Captcha
        key={upgrade.attempt}
        onToken={upgrade.setCaptcha}
        onError={() => upgrade.setCaptcha("")}
      />
    </>
  );
}

function Google() {
  const { t } = useTranslation();
  const options = { redirectTo: `${window.location.origin}/profile` };

  return (
    <>
      <button
        type="button"
        className={quietButton}
        onClick={() => void supabase.auth.linkIdentity({ provider: "google", options })}
      >
        {t("account.google")}
      </button>
      <button
        type="button"
        className={quietButton}
        onClick={async () => {
          await rememberGuest();
          await supabase.auth.signInWithOAuth({ provider: "google", options });
        }}
      >
        {t("account.mergeGoogle")}
      </button>
    </>
  );
}
