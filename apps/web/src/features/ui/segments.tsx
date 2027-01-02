import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { useId } from "react";
import { labelClass } from "../auth/field.js";

/** One of a few in a row of chips: a view of the same thing, or a value in a form. */
export function Segments<Value extends string>({
  label,
  inForm = false,
  equal = false,
  options,
  value,
  onChange,
}: {
  label: string;
  /** The label stands over it, as over the other fields. */
  inForm?: boolean;
  /** All in one line, as wide as each other: for a few short ones. */
  equal?: boolean;
  options: readonly { value: Value; label: string }[];
  value: Value | undefined;
  onChange: (value: Value) => void;
}) {
  const id = useId();

  return (
    <div className="mb-4">
      <p id={id} className={inForm ? labelClass : "sr-only"}>
        {label}
      </p>
      <SegmentedControl
        aria-labelledby={id}
        className={`flex gap-2 ${equal ? "*:flex-1 *:px-1" : "flex-wrap *:px-4"}`}
        value={value ?? null}
        onValueChange={(next) => next && onChange(next)}
      >
        {options.map((option) => (
          <SegmentedControlItem
            key={option.value}
            value={option.value}
            className="min-h-11 max-w-full rounded-pill bg-soft py-1 text-small font-bold break-words hover:brightness-95 data-checked:bg-ink data-checked:text-bg"
          >
            {option.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}
