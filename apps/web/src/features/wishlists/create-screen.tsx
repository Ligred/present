import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { NewGroup } from "../groups/new-group.js";
import { Screen } from "../shell/screen.js";
import { row } from "../ui/buttons.js";
import { NewItem } from "./new-item.js";
import { NewList } from "./new-list.js";

const wide = `${row} w-full text-left`;

/** The middle tab: everything that can be made. */
export function CreateScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const line = (title: string, hint: string) => (
    <span>
      <span className="block font-bold">{title}</span>
      <span className="block text-small text-muted">{hint}</span>
    </span>
  );

  return (
    <Screen title={t("add.title")}>
      <NewItem trigger={line(t("add.item"), t("add.itemHint"))} className={wide} />
      <NewList trigger={line(t("add.list"), t("add.listHint"))} className={wide} />
      {me.data && !me.data.isGuest && (
        <>
          <Link to="/events/new" className={wide}>
            {line(t("add.event"), t("add.eventHint"))}
          </Link>
          <NewGroup trigger={line(t("add.group"), t("add.groupHint"))} className={wide} />
        </>
      )}
    </Screen>
  );
}
