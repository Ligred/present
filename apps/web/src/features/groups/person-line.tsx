import type { Person } from "@present/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useToday } from "../shell/use-today.js";
import { nextBirthday } from "./birthday.js";

export function BirthdayLine({ birthday }: { birthday: NonNullable<Person["birthday"]> }) {
  const { t, i18n } = useTranslation();
  const { date, days } = nextBirthday(birthday, useToday());
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const left = days === 0 ? t("people.today") : t("people.daysLeft", { days });

  return (
    <span className="block text-small text-muted">
      {format.format(date)} · <span className="text-hot">{left}</span>
    </span>
  );
}

/** A name with the guest mark, the birthday and whatever else belongs under it. */
export function PersonLine({
  person,
  children,
}: {
  person: Pick<Person, "displayName" | "isGuest" | "birthday">;
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <span className="min-w-0 flex-1">
      <span className="line-clamp-2 font-bold break-words">
        {person.displayName}
        {person.isGuest && (
          <span className="ml-2 rounded-pill bg-soft px-2 text-small">{t("group.guest")}</span>
        )}
      </span>
      {person.birthday && <BirthdayLine birthday={person.birthday} />}
      {children}
    </span>
  );
}
