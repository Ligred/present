import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { iconButton } from "../ui/buttons.js";
import { Icon } from "./icons.js";

/** The screen above one that is not a tab, with the view of it that shows this one. */
export type Back =
  | { to: "/" | "/lists" | "/people" }
  | { to: "/gifting"; search: { tab: "together" | "past" } }
  | { to: "/events"; search: { tab?: "past" } }
  | { to: "/events/$eventId"; params: { eventId: string } };

/** With a key or another button the link opens somewhere else, and nothing goes back here. */
const isPlain = (event: MouseEvent) =>
  event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** To where the person came from; to the screen above for who opened this address directly. */
export function BackLink({ back }: { back: Back }) {
  const { t } = useTranslation();
  const router = useRouter();
  const canGoBack = useCanGoBack();

  return (
    <Link
      {...back}
      // up takes the place of this screen, or back on that one would lead here again
      replace
      onClick={(event) => {
        if (!canGoBack || !isPlain(event)) return;
        event.preventDefault();
        router.history.back();
      }}
      aria-label={t("common.back")}
      className={iconButton}
    >
      <Icon name="back" />
    </Link>
  );
}
