import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import type { ComponentProps } from "react";
import { Icon } from "../shell/icons.js";
import { Avatar } from "./avatar.js";
import { pickedRow } from "./pick.js";
import { RowWords } from "./row-words.js";

/** One row of a list from which several can be chosen. */
export function Tick({
  label,
  hint,
  face,
  checked,
  onChange,
}: {
  label: string;
  /** Whose face stands before the name, for a person. */
  face?: ComponentProps<typeof Avatar>["person"] | undefined;
  hint?: string | undefined;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <Checkbox checked={checked} onCheckedChange={onChange} className={`group/tick ${pickedRow}`}>
      {face && <Avatar person={face} className="size-9 text-small" />}
      <RowWords label={label} hint={hint} />
      <span className="flex size-5.5 shrink-0 items-center justify-center rounded-[0.4375rem] border-2 border-muted [&_svg]:size-4 group-data-checked/tick:border-ink group-data-checked/tick:bg-ink group-data-checked/tick:text-bg">
        <CheckboxIndicator>
          <Icon name="check" />
        </CheckboxIndicator>
      </span>
    </Checkbox>
  );
}
