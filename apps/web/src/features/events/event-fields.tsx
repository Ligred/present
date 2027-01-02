import { titleMaxLength, type EventDetails, type Price } from "@present/contracts";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, someText } from "../auth/field.js";
import { Currency } from "../ui/currency.js";
import { DayField } from "../ui/day-field.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { parsePrice, typedPrice } from "../wishlists/money.js";
import { localDay } from "./day.js";

interface Values {
  title: string;
  date: string;
  budget: Price | null;
}

/** The name, the day and how much to spend: the same when an event is made and changed. */
export function useEventFields(initial?: Pick<EventDetails, "title" | "date" | "budget">) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(initial?.date ?? "");
  const [sum, setSum] = useState(typedPrice(initial?.budget ?? null));
  const [currency, setCurrency] = useState(initial?.budget?.currency ?? "UAH");
  const [asked, setAsked] = useState(false);
  useUnsavedFields([title, date, sum, currency]);
  const budget = parsePrice(sum, currency);
  // a day that was fine when the event was made may stay as it is
  const isLate = date !== "" && date < localDay() && date !== initial?.date;
  const dayButton = useRef<HTMLButtonElement>(null);
  /** Runs `send` with what was typed, or shows what is wrong with it. */
  const submit = (send: (values: Values) => void) => {
    setAsked(true);
    if (!date || isLate) dayButton.current?.focus();
    else if (budget !== undefined) send({ title, date, budget });
  };
  return {
    title,
    setTitle,
    date,
    setDate,
    sum,
    setSum,
    currency,
    setCurrency,
    submit,
    /** The day that the event has already. */
    before: initial?.date,
    dayButton,
    faults: {
      date: isLate ? ("event.late" as const) : asked && !date ? ("event.noDay" as const) : null,
      budget: asked && budget === undefined,
    },
  };
}

type Fields = ReturnType<typeof useEventFields>;

export function EventFields({ fields, titleHint }: { fields: Fields; titleHint: string }) {
  const { t } = useTranslation();
  const { faults } = fields;

  return (
    <>
      <Field
        label={t("event.name")}
        placeholder={titleHint}
        pattern={someText}
        maxLength={titleMaxLength}
        value={fields.title}
        onChange={(event) => fields.setTitle(event.target.value)}
      />
      <DayField
        label={t("event.when")}
        value={fields.date}
        before={fields.before}
        error={faults.date ? t(faults.date) : undefined}
        buttonRef={fields.dayButton}
        onChange={fields.setDate}
      />
    </>
  );
}

export function BudgetField({ fields }: { fields: Fields }) {
  const { t } = useTranslation();

  return (
    <div>
      <Field
        label={t("event.budget")}
        inputMode="decimal"
        placeholder={t("common.optional")}
        required={false}
        value={fields.sum}
        error={fields.faults.budget ? t("item.faults.price") : undefined}
        onChange={(event) => fields.setSum(event.target.value)}
      />
      <Currency value={fields.currency} onChange={fields.setCurrency} />
    </div>
  );
}
