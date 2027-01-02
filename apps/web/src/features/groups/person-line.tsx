import type { Person } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useToday } from "../shell/use-today.js";
import { daysLeft, nextBirthday } from "./birthday.js";

type Birthday = NonNullable<Person["birthday"]>;

/** Writes the day and month of a date that `nextBirthday` gives. */
export function useDayWords() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return (date: number) => format.format(date);
}

/** The day and month of a birthday, in words. */
export const BirthdayDate = ({ birthday }: { birthday: Birthday }) =>
  useDayWords()(nextBirthday(birthday, useToday()).date);

export function BirthdayLine({
  birthday,
  between = " · ",
}: {
  birthday: Birthday;
  /** The date and the days left. */
  between?: string;
}) {
  const { t } = useTranslation();
  const { days } = nextBirthday(birthday, useToday());

  return (
    <span className="block text-small text-muted">
      <BirthdayDate birthday={birthday} />
      {between}
      <span className="text-hot">{daysLeft(t, days)}</span>
    </span>
  );
}

const nameClass = "line-clamp-2 font-bold break-words";

/** A name with the guest mark, and whatever belongs under it. */
export function PersonLine({
  person,
  isMe = false,
  leads = false,
  children,
}: {
  person: Pick<Person, "userId" | "displayName" | "isGuest">;
  isMe?: boolean;
  /** The name is a link to their lists, and with it the whole of the nearest `relative` box. */
  leads?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const name = (
    <>
      {isMe ? t("pool.you", { name: person.displayName }) : person.displayName}
      {person.isGuest && (
        <span className="ml-2 rounded-pill bg-soft px-2 text-small">{t("group.guest")}</span>
      )}
    </>
  );

  return (
    <span className="min-w-0 flex-1">
      {leads ? (
        <Link
          to="/people/$userId"
          params={{ userId: person.userId }}
          className={`${nameClass} after:absolute after:inset-0 hover:underline`}
        >
          {name}
        </Link>
      ) : (
        <span className={nameClass}>{name}</span>
      )}
      {children}
    </span>
  );
}
