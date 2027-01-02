import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useGroups } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { linkButton } from "../ui/buttons.js";

/** Where a gift is found: with people, who for a guest of one group are all in it. */
export function ToPeople() {
  const { t } = useTranslation();
  const isGuest = useMe().data?.isGuest === true;
  const [group, ...others] = useGroups().data ?? [];

  return isGuest && group && !others.length ? (
    <Link to="/groups/$groupId" params={{ groupId: group.id }} className={linkButton}>
      {t("gifting.toGroup")}
    </Link>
  ) : (
    <Link to="/people" className={linkButton}>
      {t("gifting.toPeople")}
    </Link>
  );
}
