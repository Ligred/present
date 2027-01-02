import type { ReactNode } from "react";

const tones = { plain: "", ok: "text-ok-text", hot: "text-hot" };

/** A word at the end of a row. */
export const Tag = ({
  tone = "plain",
  children,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
}) => (
  <span
    className={`shrink-0 rounded-pill bg-soft px-2.5 py-1 text-caption font-bold whitespace-nowrap ${tones[tone]}`}
  >
    {children}
  </span>
);
