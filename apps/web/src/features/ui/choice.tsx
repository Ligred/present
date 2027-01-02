import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { useId } from "react";
import { Icon } from "../shell/icons.js";
import { pickedRow } from "./pick.js";
import { RowWords } from "./row-words.js";

/** One of a few, each in a row of its own. */
export function Choice<Value extends string>({
  legend,
  asked = false,
  options,
  value,
  onChange,
}: {
  legend: string;
  /** The title of the sheet has asked it already. */
  asked?: boolean;
  options: readonly { value: Value; label: string; hint?: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const id = useId();

  return (
    <div className="mb-6">
      <p id={id} className={asked ? "sr-only" : "mb-2 font-extrabold"}>
        {legend}
      </p>
      <RadioGroup
        aria-labelledby={id}
        className="flex flex-col gap-2"
        value={value}
        onValueChange={(next) => next && onChange(next)}
      >
        {options.map((option) => (
          <Radio key={option.value} value={option.value} className={pickedRow}>
            <RowWords label={option.label} hint={option.hint} />
            <RadioIndicator>
              <Icon name="check" />
            </RadioIndicator>
          </Radio>
        ))}
      </RadioGroup>
    </div>
  );
}
