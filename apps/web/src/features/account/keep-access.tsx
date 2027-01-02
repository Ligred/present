import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Captcha } from "../auth/captcha.js";
import { Field, primaryButton, quietButton } from "../auth/field.js";
import { GoogleButton, GoogleFault } from "../auth/google-button.js";
import { isGoogleOn, useForgetFault, useGoogleFault } from "../auth/google.js";
import { Banner } from "../ui/banner.js";
import { wideSoftButton } from "../ui/buttons.js";
import { CodeField } from "../ui/code-field.js";
import { Sheet } from "../ui/sheet.js";
import { forgetShown, keepShown, lastShown, useUpgrade } from "./use-upgrade.js";

type Upgrade = ReturnType<typeof useUpgrade>;

const submitLabels = {
  email: "account.sendCode",
  code: "auth.confirm.submit",
  exists: "account.merge",
} as const;

/** Where the access of a guest lives, and the sheet in which they make an account of it (US8.7). */
export function KeepAccess() {
  const { t } = useTranslation();
  const upgrade = useUpgrade();
  const { step, done } = upgrade;
  const forgetFault = useForgetFault();
  const { email } = upgrade.values;
  const [open, setOpen] = useState(() => lastShown() !== null);
  const [byEmail, setByEmail] = useState(() => lastShown()?.step === "email");
  const shown = step === "email" && !byEmail ? "ways" : step;
  const isOpen = open && !done;
  useEffect(() => {
    if (!isOpen) return undefined;
    keepShown({ step: shown, email });
    return forgetShown;
  }, [isOpen, shown, email]);
  const content = useRef<HTMLDivElement>(null);
  const before = useRef(shown);
  useEffect(() => {
    // what was pressed went away with its step, and the keyboard would go with it
    if (isOpen && before.current !== shown) content.current?.focus();
    before.current = shown;
  }, [isOpen, shown]);

  return (
    <>
      {!done && (
        <div className="mb-4">
          <Banner
            icon="lock"
            action={
              <button
                type="button"
                aria-haspopup="dialog"
                className="min-h-11 min-w-11 font-extrabold underline underline-offset-4"
                onClick={() => {
                  setByEmail(false);
                  setOpen(true);
                }}
              >
                {t("account.createOne")}
              </button>
            }
          >
            {t("account.guest")}
          </Banner>
        </div>
      )}
      <Sheet
        open={isOpen}
        onClosed={() => {
          forgetFault();
          setOpen(false);
        }}
        title={t("account.keep")}
      >
        {() => (
          <div ref={content} tabIndex={-1} className="outline-none">
            {shown === "ways" ? (
              <Ways onEmail={() => setByEmail(true)} />
            ) : (
              <Steps
                upgrade={upgrade}
                onOtherEmail={() => {
                  setByEmail(true);
                  upgrade.changeEmail();
                }}
              />
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

/** What stays, and how to keep it. Google has no steps of its own here: it leads back to this one. */
function Ways({ onEmail }: { onEmail: () => void }) {
  const { t } = useTranslation();
  const isTaken = useGoogleFault() === "taken";

  return (
    <div className="space-y-3">
      {isTaken ? (
        <>
          <ItExists />
          <GoogleButton errand="move" className={primaryButton} />
        </>
      ) : (
        <p className="text-small font-semibold text-muted">{t("account.keepHint")}</p>
      )}
      <GoogleFault />
      <GoogleButton errand="link" className={isTaken ? wideSoftButton : primaryButton} />
      <button
        type="button"
        className={isGoogleOn() ? wideSoftButton : primaryButton}
        onClick={onEmail}
      >
        {t("account.byEmail")}
      </button>
    </div>
  );
}

function Steps({ upgrade, onOtherEmail }: { upgrade: Upgrade; onOtherEmail: () => void }) {
  const { t } = useTranslation();

  return (
    <>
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
      <OtherWays upgrade={upgrade} onOtherEmail={onOtherEmail} />
      {upgrade.step === "exists" && (
        <div className="mt-3 space-y-3">
          <GoogleFault />
          <GoogleButton errand="move" className={quietButton} disabled={upgrade.busy} />
        </div>
      )}
    </>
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
            <CodeField value={values.code} onChange={(code) => change("code", code)} />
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
      {/* in its place beforehand, or a screen reader does not say it */}
      <p role="status" className="text-center text-small font-bold">
        {upgrade.resent && t("toast.resent")}
      </p>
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
    </div>
  );
}

function ItExists() {
  const { t } = useTranslation();

  return (
    <>
      <p className="font-bold">{t("account.exists")}</p>
      <p className="text-muted">{t("account.existsHint")}</p>
    </>
  );
}

function Exists({ upgrade }: { upgrade: Upgrade }) {
  const { t } = useTranslation();

  return (
    <>
      <ItExists />
      <Field
        label={t("auth.password")}
        type="password"
        required
        autoComplete="current-password"
        value={upgrade.values.password}
        onChange={(event) => upgrade.change("password", event.target.value)}
      />
      <Captcha key={upgrade.attempt} onToken={upgrade.setCaptcha} />
    </>
  );
}
