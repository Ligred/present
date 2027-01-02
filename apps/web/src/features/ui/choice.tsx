import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { useId, type ComponentProps } from "react";
import { Icon } from "../shell/icons.js";
import { Avatar } from "./avatar.js";
import { pickedRow } from "./pick.js";
import { RowWords } from "./row-words.js";

interface Option<Value> {
  value: Value;
  label: string;
  hint?: string;
  /** Whose face stands before the name, for a person. */
  face?: ComponentProps<typeof Avatar>["person"];
}

/** One of a few, each in a row of its own. */
export function Choice<Value extends string>({
  legend,
  isTitle = false,
  options,
  value,
  onChange,
}: {
  legend: string;
  /** The sheet around it has the same title, so it is only said to who cannot see. */
  isTitle?: boolean;
  options: readonly Option<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const id = useId();

  return (
    <div className="mb-6">
      <p id={id} className={isTitle ? "sr-only" : "mb-2 font-extrabold"}>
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
            {option.face && <Avatar person={option.face} className="size-9 text-small" />}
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
