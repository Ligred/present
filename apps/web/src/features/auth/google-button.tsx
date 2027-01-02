import { useTranslation } from "react-i18next";
import { supabase } from "../../auth/supabase.js";

/** Off until Google's own settings are made; then no button and no word is about it. */
export const isGoogleOn = () => import.meta.env.VITE_GOOGLE_SIGN_IN === "true";

export function GoogleButton({ className }: { className: string }) {
  const { t } = useTranslation();
  if (!isGoogleOn()) return null;

  return (
    <button
      type="button"
      className={className}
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
