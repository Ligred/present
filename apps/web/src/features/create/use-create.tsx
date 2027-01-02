import { useRouter } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { NewGroup } from "../groups/new-group.js";
import type { Action } from "../ui/action-face.js";
import { NewItem } from "../wishlists/new-item.js";
import { NewList } from "../wishlists/new-list.js";

type Form = "item" | "list" | "group";

/** Everything that can be made, and the forms for it, which stand over any screen. */
export function useCreate(): { actions: Action[]; forms: ReactNode } {
  const { t } = useTranslation();
  const router = useRouter();
  const me = useMe();
  const [form, setForm] = useState<Form>();
  const opener = (which: Form) => ({
    open: form === which,
    onClosed: () => setForm(undefined),
  });
  const actions: Action[] = [
    {
      icon: "gifting",
      label: t("add.item"),
      hint: t("add.itemHint"),
      run: () => setForm("item"),
    },
    { icon: "lists", label: t("add.list"), hint: t("add.listHint"), run: () => setForm("list") },
  ];
  // a guest can make neither (US8.4)
  if (me.data?.isGuest === false) {
    actions.push(
      {
        icon: "calendar",
        label: t("add.event"),
        hint: t("add.eventHint"),
        run: () => void router.navigate({ to: "/events/new" }),
      },
      {
        icon: "people",
        label: t("add.group"),
        hint: t("add.groupHint"),
        run: () => setForm("group"),
      },
    );
  }

  return {
    actions,
    forms: (
      <>
        <NewItem {...opener("item")} />
        <NewList {...opener("list")} />
        <NewGroup {...opener("group")} />
      </>
    ),
  };
}
