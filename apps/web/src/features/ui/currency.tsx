import { useTranslation } from "react-i18next";
import { Select } from "./select.js";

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
    <Select label={t("item.currency")} value={value} onChange={onChange}>
      {offered.map((code) => (
        <option key={code}>{code}</option>
      ))}
    </Select>
  );
}
