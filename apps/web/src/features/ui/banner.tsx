import type { ReactNode } from "react";
import { Icon, type IconName } from "../shell/icons.js";

const tones = {
  plain: "font-bold",
  /** Something has worked out. */
  ok: "animate-pop font-extrabold text-ok-text",
  /** Something has not, and there is another way. */
  warning: "font-bold [&>svg]:text-hot",
  /** Something cannot be done. */
  stop: "animate-pop font-extrabold text-hot",
};

/** One thing to know about what it stands with, and what can be done about it. */
export function Banner({
  tone = "plain",
  icon,
  role,
  action,
  children,
}: {
  tone?: keyof typeof tones;
  icon: IconName;
  /** For one that comes while the person looks on. */
  role?: "status" | "alert";
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      className={`flex min-h-13 items-center gap-2.5 rounded-button bg-soft px-4 py-2.5 text-small ${tones[tone]}`}
    >
      <Icon name={icon} />
      <p className="min-w-0 flex-1 break-words">{children}</p>
      {action}
    </div>
  );
}
