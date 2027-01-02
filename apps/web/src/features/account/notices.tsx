import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";

/** Something about the person's own account, with the way to where it is changed. */
function Notice({ text, action }: { text: string; action: string }) {
  return (
    <div className="mb-4 rounded-button bg-soft p-4">
      <p>{text}</p>
      <Link to="/profile" className="inline-flex min-h-11 items-center font-extrabold underline">
        {action}
      </Link>
    </div>
  );
}

/** Tells a guest where their access lives and how to keep it (US8.7). */
export function GuestNotice() {
  const { t } = useTranslation();
  const me = useMe();
  if (!me.data?.isGuest) return null;
  return <Notice text={t("account.notice")} action={t("account.create")} />;
}

/** For an account that was made without a name, as one from Google can be: others see none. */
export function NameNotice() {
  const { t } = useTranslation();
  const me = useMe();
  if (!me.data || me.data.isGuest || me.data.displayName) return null;
  return <Notice text={t("account.noName")} action={t("account.addName")} />;
}
