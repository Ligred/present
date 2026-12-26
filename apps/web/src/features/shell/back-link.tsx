import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Icon } from "./icons.js";

export function BackLink({ to }: { to: "/lists" | "/people" | "/gifting" }) {
  const { t } = useTranslation();

  return (
    <Link
      to={to}
      // whoever comes back to giving comes from a pool
      search={to === "/gifting" ? { tab: "together" } : {}}
      aria-label={t("common.back")}
      className="mb-3 flex size-11 items-center justify-center rounded-pill bg-soft"
    >
      <Icon name="back" />
    </Link>
  );
}
