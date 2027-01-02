import { titleMaxLength, type EventDetails, type Price } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, someText } from "../auth/field.js";
import { Currency } from "../ui/currency.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { parsePrice, typedPrice } from "../wishlists/money.js";
import { fullDay, isDay, localDay } from "./day.js";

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
  const isLate = isDay(date) && date < localDay() && date !== initial?.date;
  /** Runs `send` with what was typed, or shows what is wrong with it. */
  const submit = (send: (values: Values) => void) => {
    setAsked(true);
    if (budget !== undefined && !isLate) send({ title, date, budget });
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
    earliest: initial && initial.date < localDay() ? initial.date : localDay(),
    faults: {
      date: isLate,
      budget: asked && budget === undefined,
    },
  };
}

type Fields = ReturnType<typeof useEventFields>;

export function EventFields({ fields, titleHint }: { fields: Fields; titleHint: string }) {
  const { t, i18n } = useTranslation();
  const { date, faults } = fields;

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
      <div>
        <Field
          label={t("event.when")}
          type="date"
          min={fields.earliest}
          value={date}
          error={faults.date ? t("event.late") : undefined}
          onChange={(event) => fields.setDate(event.target.value)}
        />
        {/* the browser writes a date its own way; this is in the language of the app */}
        {isDay(date) && (
          <p className="mt-1 text-small text-muted">{fullDay(date, i18n.language)}</p>
        )}
      </div>
    </>
  );
}

export function BudgetField({ fields }: { fields: Fields }) {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-2 items-start gap-3">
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
