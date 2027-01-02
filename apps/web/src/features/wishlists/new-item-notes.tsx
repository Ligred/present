import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGroups } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useOpenNew } from "../shell/use-open-new.js";
import { Banner } from "../ui/banner.js";
import { Confirm } from "../ui/confirm.js";
import { emptyItem, type ItemForm } from "./item-values.js";

/** The list that comes with the first wish, and who will see it. */
export function FirstList({ name }: { name: string }) {
  const { t } = useTranslation();
  const groups = useGroups().data;

  return groups ? (
    <p className="text-muted">
      {t(groups.length ? "list.firstHint" : "list.firstHintAlone", { name })}
    </p>
  ) : null;
}

/** Why a guest types all of it, and the way to an account, which asks before it loses that. */
export function LinksNeedAccount({ form, close }: { form: ItemForm; close: () => void }) {
  const { t } = useTranslation();
  const open = useOpenNew();
  const [asking, setAsking] = useState(false);
  if (!useMe().data?.isGuest) return null;
  const isTyped = JSON.stringify(form) !== JSON.stringify(emptyItem);

  return (
    <>
      <Banner
        icon="link"
        action={
          <Link
            to="/profile"
            className="inline-flex min-h-11 items-center font-extrabold underline"
            onClick={(event) => {
              if (!isTyped) return close();
              event.preventDefault();
              setAsking(true);
            }}
          >
            {t("item.fromLink.createAccount")}
          </Link>
        }
      >
        {t("item.fromLink.account")}
      </Banner>
      <Confirm
        open={asking}
        onClosed={() => setAsking(false)}
        title={t("common.discardQuestion")}
        action={t("common.discard")}
        back={t("common.keep")}
        onConfirm={() => {
          close();
          open({ to: "/profile" });
        }}
      />
    </>
  );
}
