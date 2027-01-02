import type { ComponentProps, ReactNode } from "react";
import { Avatar } from "../ui/avatar.js";
import { BackLink, type Back } from "./back-link.js";
import { usePage } from "./use-page.js";

export function Screen({
  title,
  face,
  action,
  back,
  children,
}: {
  title: string;
  /** Whose screen it is. */
  face?: ComponentProps<typeof Avatar>["person"];
  action?: ReactNode;
  /** The screen above this one, for a screen that is not a tab. */
  back?: Back;
  children: ReactNode;
}) {
  const heading = usePage(title);

  return (
    <>
      {back && <BackLink back={back} />}
      {face && <Avatar person={face} className="mb-3 size-20 text-heading" />}
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1
          ref={heading}
          tabIndex={-1}
          className="line-clamp-2 min-w-0 text-heading font-extrabold tracking-tight break-words outline-none"
        >
          {title}
        </h1>
        {action}
      </header>
      {children}
    </>
  );
}
