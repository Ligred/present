import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { labelClass } from "../auth/field.js";
import { Icon } from "../shell/icons.js";

const step =
  "flex size-11 shrink-0 items-center justify-center rounded-field bg-bg disabled:opacity-35";

/** How many, from one up: by its buttons, by the arrow keys or typed. */
export function Stepper({
  label,
  beside = false,
  hint,
  value,
  max,
  onChange,
}: {
  label: string;
  /** The words stand beside it, and not over it as in a form. */
  beside?: boolean;
  hint?: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const { t, i18n } = useTranslation();
  // while another number is being typed; left empty, it goes back to the last one
  const [empty, setEmpty] = useState(false);

  return (
    <Field className={beside ? "mb-3 flex items-center justify-between gap-3" : ""}>
      <div>
        <FieldLabel className={beside ? "block font-extrabold" : labelClass}>{label}</FieldLabel>
        {hint && <FieldDescription className="text-small text-muted">{hint}</FieldDescription>}
      </div>
      <NumberInput
        locale={i18n.language}
        min={1}
        max={max}
        value={empty ? null : value}
        onValueChange={(next) => {
          setEmpty(next === null);
          if (next !== null) onChange(next);
        }}
        onValueCommit={() => setEmpty(false)}
      >
        <NumberInputGroup className="flex h-13.5 w-fit items-center gap-1 rounded-field border border-muted/60 bg-soft px-1">
          <NumberInputDecrement aria-label={t("common.less")} className={step}>
            <Icon name="minus" />
          </NumberInputDecrement>
          <NumberInputControl
            role="spinbutton"
            aria-valuemin={1}
            aria-valuemax={max}
            aria-valuenow={value}
            className="h-11 w-11 min-w-0 rounded-field bg-transparent text-center font-extrabold"
          />
          <NumberInputIncrement aria-label={t("common.more")} className={step}>
            <Icon name="add" />
          </NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>
    </Field>
  );
}
