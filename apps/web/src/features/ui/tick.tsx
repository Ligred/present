import type { ComponentProps } from "react";
import { Avatar } from "./avatar.js";

export const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];

/** One line of a list from which several can be chosen. */
export function Tick({
  label,
  hint,
  face,
  checked,
  onChange,
}: {
  label: string;
  /** Whose face stands before the name, for a person. */
  face?: ComponentProps<typeof Avatar>["person"];
  hint?: string | undefined;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex min-h-12 items-center gap-3">
      {face && <Avatar person={face} className="my-1.5 size-9 text-small" />}
      <span className="min-w-0 flex-1 break-words">
        <span className="line-clamp-2">{label}</span>
        {hint && <span className="block text-small text-muted">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-ink"
        checked={checked}
        onChange={onChange}
      />
    </label>
  );
}
