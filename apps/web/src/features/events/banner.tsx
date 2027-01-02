import type { ReactNode } from "react";
import { Icon, type IconName } from "../shell/icons.js";

const tones = { plain: "", ok: "text-ok-text", warning: "[&_svg]:text-hot" };

/** One thing to know about the event, and what can be done about it. */
export function Banner({
  icon,
  tone = "plain",
  action,
  children,
}: {
  icon: IconName;
  tone?: keyof typeof tones;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={`mb-4 flex items-center gap-2.5 rounded-button bg-soft px-4 py-3 text-small font-bold ${tones[tone]}`}
    >
      <Icon name={icon} />
      <p className="min-w-0 flex-1 break-words">{children}</p>
      {action}
    </div>
  );
}
