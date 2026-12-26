import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Icon } from "./icons.js";

/** Where a screen that is not a tab was opened from, with the view of it that shows this one. */
export type Back =
  | { to: "/" | "/lists" | "/people" }
  | { to: "/gifting"; search: { tab: "together" | "past" } }
  | { to: "/events"; search: { tab?: "past" } };

export function BackLink({ back }: { back: Back }) {
  const { t } = useTranslation();

  return (
    <Link
      {...back}
      aria-label={t("common.back")}
      className="mb-3 flex size-11 items-center justify-center rounded-pill bg-soft"
    >
      <Icon name="back" />
    </Link>
  );
}
