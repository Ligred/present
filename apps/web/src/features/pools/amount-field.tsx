import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../auth/field.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { currencySign, parsePrice } from "../wishlists/money.js";

/** A typed sum above zero. It is found faulty when the form is sent, not while typing. */
export function useAmount(initial: string, currency: string) {
  const [text, setText] = useState(initial);
  useUnsavedFields(text);
  const [asked, setAsked] = useState(false);
  const minor = parsePrice(text, currency)?.minor || undefined;
  /** Runs `send` with the sum, or shows what is wrong with it. */
  const submit = (send: (minor: number) => void) => {
    setAsked(true);
    if (minor) send(minor);
  };
  return { text, setText, minor, submit, currency, faulty: asked && !minor };
}

export function AmountField({
  amount,
  label,
}: {
  amount: ReturnType<typeof useAmount>;
  /** Where the currency is chosen beside it, or there is another way to give a sum. */
  label?: string;
}) {
  const { t, i18n } = useTranslation();

  return (
    <Field
      label={label ?? t("pool.amount", { sign: currencySign(amount.currency, i18n.language) })}
      inputMode="decimal"
      value={amount.text}
      error={amount.faulty ? t("pool.amountFault") : undefined}
      onChange={(event) => amount.setText(event.target.value)}
    />
  );
}
