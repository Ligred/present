import type { ReactNode } from "react";
import { Icon } from "../shell/icons.js";

const looks = {
  ok: { icon: "check", color: "text-ok-text" },
  warning: { icon: "warning", color: "text-hot" },
} as const;

/** How something stands, in one line with a sign. */
export function StatusLine({
  tone,
  role,
  children,
}: {
  tone: keyof typeof looks;
  /** For one that comes while the person looks on. */
  role?: "alert";
  children: ReactNode;
}) {
  const { icon, color } = looks[tone];

  return (
    <p
      role={role}
      className={`flex animate-pop items-center gap-2.5 rounded-button bg-soft px-4 py-3.5 text-small font-extrabold ${color}`}
    >
      <Icon name={icon} />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
