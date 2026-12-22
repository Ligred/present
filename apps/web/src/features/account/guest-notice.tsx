import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";

/** Tells a guest where their access lives and how to keep it (US8.7). */
export function GuestNotice() {
  const { t } = useTranslation();
  const me = useMe();
  if (!me.data?.isGuest) return null;

  return (
    <div className="mb-4 rounded-button bg-soft p-4">
      <p>{t("account.notice")}</p>
      <Link to="/profile" className="inline-flex min-h-11 items-center font-extrabold underline">
        {t("account.create")}
      </Link>
    </div>
  );
}
