import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currencySign } from "../wishlists/money.js";
import { Segments } from "./segments.js";

const currencies = ["UAH", "USD", "EUR", "PLN"];

export function Currency({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t, i18n } = useTranslation();
  // one that came with a wish stays offered after another is tried
  const [first] = useState(value);
  const offered = new Set([...currencies, first, value]);

  return (
    <Segments
      inForm
      label={t("item.currency")}
      options={[...offered].map((code) => ({
        value: code,
        label: [...new Set([currencySign(code, i18n.language), code])].join(" "),
      }))}
      value={value}
      onChange={onChange}
    />
  );
}
