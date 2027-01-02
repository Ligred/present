import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError } from "./entry-page.js";
import { errorKey } from "./flow.js";
import { isGoogleOn, leaveForGoogle, useGoogleFault, type Errand } from "./google.js";

const labels = {
  signIn: "auth.google",
  link: "account.google",
  move: "account.mergeGoogle",
} as const;

export function GoogleButton({
  errand = "signIn",
  className,
  disabled,
}: {
  errand?: Errand;
  className: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<ReturnType<typeof errorKey>>();
  // a second press would start a second trip, which the answer to the first one cannot end
  const [isLeaving, setLeaving] = useState(false);
  useEffect(() => {
    // Back from Google can bring this page as it was left
    const stay = () => setLeaving(false);
    window.addEventListener("pageshow", stay);
    return () => window.removeEventListener("pageshow", stay);
  }, []);
  if (!isGoogleOn()) return null;

  return (
    <>
      {error && <FormError>{t(error)}</FormError>}
      <button
        type="button"
        className={className}
        disabled={disabled || isLeaving}
        aria-busy={isLeaving}
        onClick={async () => {
          setLeaving(true);
          const failed = await leaveForGoogle(errand);
          if (!failed) return;
          setLeaving(false);
          setError(errorKey(failed));
        }}
      >
        {t(labels[errand])}
      </button>
    </>
  );
}

/** Says that Google did not let somebody in. That an account is taken needs more than a word. */
export function GoogleFault() {
  const { t } = useTranslation();
  const fault = useGoogleFault();
  if (!fault || fault === "taken") return null;
  return <FormError>{t(`auth.googleFault.${fault}`)}</FormError>;
}
