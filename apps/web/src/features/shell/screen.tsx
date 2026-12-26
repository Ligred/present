import type { ReactNode } from "react";
import { BackLink } from "./back-link.js";

export function Screen({
  title,
  action,
  back,
  children,
}: {
  title: string;
  action?: ReactNode;
  /** The screen above this one, for a screen that is not a tab. */
  back?: "/lists" | "/people" | "/gifting";
  children: ReactNode;
}) {
  return (
    <>
      {back && <BackLink to={back} />}
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="line-clamp-2 min-w-0 text-heading font-extrabold tracking-tight break-words">
          {title}
        </h1>
        {action}
      </header>
      {children}
    </>
  );
}
