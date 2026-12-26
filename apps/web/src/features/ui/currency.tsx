import { useTranslation } from "react-i18next";
import { fieldClass } from "../auth/field.js";

const currencies = ["UAH", "USD", "EUR", "PLN"];

export function Currency({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  // an item can have come with a currency the form does not offer
  const offered = currencies.includes(value) ? currencies : [...currencies, value];

  return (
    <label className="block">
      <span className="mb-1 block text-small font-bold">{t("item.currency")}</span>
      <select
        className={fieldClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {offered.map((code) => (
          <option key={code}>{code}</option>
        ))}
      </select>
    </label>
  );
}
