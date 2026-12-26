import type { ReactNode } from "react";
import { Icon } from "../shell/icons.js";

export function EmptyList({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-7 py-10 text-center">
      <span className="flex size-20 items-center justify-center rounded-pill bg-soft">
        <Icon name="gifting" />
      </span>
      <h2 className="text-title font-extrabold">{title}</h2>
      <p className="max-w-72 text-small text-muted">{body}</p>
      {children}
    </div>
  );
}
