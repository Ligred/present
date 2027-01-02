import { useTranslation } from "react-i18next";
import type { Said } from "../../toast.js";
import { Icon, type IconName } from "../shell/icons.js";
import type { Question } from "./confirm.js";
import { messageFor } from "./failure.js";

/** One thing that can be done with something. */
export interface Action {
  /** One of its own for each row of a menu: what a label says can change while the row is busy. */
  icon: IconName;
  label: string;
  hint?: string;
  /** What is most likely wanted. */
  main?: boolean;
  /** Destroys something, or takes it away. */
  danger?: boolean;
  /** Asked before it runs. */
  question?: Omit<Question, "calm">;
  /** A promise keeps the menu open until it is done. */
  run: () => unknown;
  /** Said once it is done and the menu is closed. */
  said?: Said;
}

/** A page outside of the app, opened from a row in a sheet. */
export type Outside = Pick<Action, "icon" | "label" | "hint"> & { href: string };

export const actionRow = "flex min-h-15 w-full items-center gap-3 rounded-button text-left";

/** What a row of a menu looks like; what went wrong with it is said in its place. */
export function ActionFace({ action, error }: { action: Action | Outside; error?: unknown }) {
  const { t } = useTranslation();
  const { icon, label, hint } = action;
  const danger = "danger" in action && action.danger;
  const main = "main" in action && action.main;

  return (
    <span className={`flex min-w-0 flex-1 items-center gap-3 ${danger ? "text-hot" : ""}`}>
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-pill ${main ? "bg-ink text-bg" : "bg-soft"}`}
      >
        <Icon name={icon} />
      </span>
      <span className="min-w-0 flex-1 break-words">
        <span className="line-clamp-2 font-bold">{label}</span>
        {error instanceof Error ? (
          <span role="alert" className="block text-small font-bold text-hot">
            {t(messageFor(error))}
          </span>
        ) : (
          hint && <span className="line-clamp-2 text-small text-muted">{hint}</span>
        )}
      </span>
    </span>
  );
}
