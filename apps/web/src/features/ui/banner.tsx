import type { ReactNode } from "react";
import { Icon, type IconName } from "../shell/icons.js";

const tones = {
  plain: {},
  /** Something has worked out. */
  ok: { role: "status", className: "animate-pop text-ok-text" },
  /** Something has not, and there is another way. */
  warning: { role: "alert", className: "[&>svg]:text-hot" },
} as const;

/** One thing to know about what stands under it, and what can be done about it. */
export function Banner({
  tone = "plain",
  icon,
  action,
  children,
}: {
  tone?: keyof typeof tones;
  icon: IconName;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { role, className = "" }: { role?: string; className?: string } = tones[tone];

  return (
    <div
      role={role}
      className={`flex min-h-13 items-center gap-2.5 rounded-button bg-soft px-4 py-2 text-small font-bold ${className}`}
    >
      <Icon name={icon} />
      <p className="min-w-0 flex-1 break-words">{children}</p>
      {action}
    </div>
  );
}
