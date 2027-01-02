import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/react/calendar";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import { dayWithYear, localDay, monthInWords } from "../events/day.js";
import { Icon } from "../shell/icons.js";
import { useToday } from "../shell/use-today.js";
import { iconButton } from "./buttons.js";
import { PickField } from "./pick-field.js";

interface Day {
  /** Such as 2026-12-31; empty while nothing is chosen. */
  value: string;
  /** What it was before, which may stay although it has passed. */
  before: string | undefined;
  onChange: (day: string) => void;
}

/** A day from today on, in words; a tap on it opens the calendar. */
export function DayField({
  label,
  error,
  buttonRef,
  ...day
}: Day & { label: string; error?: string | undefined; buttonRef?: Ref<HTMLButtonElement> }) {
  const { t, i18n } = useTranslation();

  return (
    <PickField
      label={label}
      value={day.value && dayWithYear(day.value, i18n.language)}
      empty={t("event.chooseDay")}
      error={error}
      {...(buttonRef && { buttonRef })}
    >
      <Month {...day} />
    </PickField>
  );
}

const arrow = `${iconButton} data-disabled:opacity-35`;

export function Month({ value, before, onChange }: Day) {
  const { t, i18n } = useTranslation();
  const today = localDay(useToday());

  return (
    <>
      <p className="mb-3 text-small text-muted">{t("event.pastDays")}</p>
      <Calendar
        locale={i18n.language}
        weekStartsOn={1}
        today={today}
        min={before && before < today ? before : today}
        unavailable={(day) => day < today && day !== before}
        // the arrows stay where they are when the next month is longer
        fixedWeeks
        showOutsideDays={false}
        value={value || null}
        onValueChange={(day) => typeof day === "string" && onChange(day)}
      >
        <div className="flex items-center justify-between">
          <CalendarPrevious aria-label={t("event.monthBefore")} className={arrow}>
            <Icon name="back" />
          </CalendarPrevious>
          <CalendarHeading className="font-extrabold">
            {({ month }) => monthInWords(month, i18n.language)}
          </CalendarHeading>
          <CalendarNext aria-label={t("event.monthAfter")} className={arrow}>
            <Icon name="forward" />
          </CalendarNext>
        </div>
        <CalendarGrid className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1">
          <CalendarWeekdays>
            {(index) => (
              <CalendarWeekday
                index={index}
                className="h-8 text-caption font-bold text-muted first-letter:uppercase"
              />
            )}
          </CalendarWeekdays>
          <CalendarWeeks>
            {({ date }) => (
              <CalendarDay
                value={date}
                className="h-11 cursor-pointer rounded-field text-center font-bold data-disabled:cursor-default data-disabled:opacity-30 data-selected:bg-ink data-selected:text-bg"
              />
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </Calendar>
    </>
  );
}
