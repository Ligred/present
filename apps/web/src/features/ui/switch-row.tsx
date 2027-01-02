import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { pickRow } from "./pick.js";
import { RowWords } from "./row-words.js";

/** Something that is on or off; the whole row turns it. */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch
      checked={checked}
      onCheckedChange={(next) => onChange(next)}
      className={`group/switch ${pickRow} mb-4`}
    >
      <RowWords label={label} hint={hint} />
      <span className="flex h-7.5 w-12.5 shrink-0 rounded-pill bg-muted p-0.75 group-data-checked/switch:bg-ok">
        <SwitchThumb className="size-6 rounded-pill bg-white data-checked:translate-x-5" />
      </span>
    </Switch>
  );
}
