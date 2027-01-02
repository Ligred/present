import type { ReactNode } from "react";
import { Icon, type IconName } from "../shell/icons.js";
import { row } from "../ui/buttons.js";
import { RowWords } from "../ui/row-words.js";
import { Sheet } from "../ui/sheet.js";

/** An icon and what it stands for. */
export function Line({ icon, label, hint }: { icon: IconName; label: string; hint?: string }) {
  return (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-soft">
        <Icon name={icon} />
      </span>
      <RowWords label={label} hint={hint} />
    </>
  );
}

/** A row of the profile with the value that it has now; it is changed in a sheet. */
export function Setting({
  title,
  children,
  ...line
}: Parameters<typeof Line>[0] & {
  /** What the sheet is called, when that is not the name of the row. */
  title?: string;
  children: (close: () => void) => ReactNode;
}) {
  return (
    <li>
      <Sheet
        title={title ?? line.label}
        className={`${row} w-full text-left`}
        trigger={
          <>
            <Line {...line} />
            <Icon name="forward" />
          </>
        }
      >
        {children}
      </Sheet>
    </li>
  );
}
