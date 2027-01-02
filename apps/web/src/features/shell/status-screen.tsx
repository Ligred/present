import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons.js";
import { usePage } from "./use-page.js";

/** A whole screen that says why there is nothing else, and what can be done about it. */
export function StatusScreen({
  icon,
  title,
  body,
  children,
}: {
  /** Without one it turns: this goes away by itself. */
  icon?: IconName;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const heading = usePage(title);

  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-3 px-7 text-center">
      {icon ? (
        <span className="flex size-21 items-center justify-center rounded-pill bg-soft [&>svg]:size-8.5">
          <Icon name={icon} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="size-12 animate-spin rounded-pill border-5 border-soft border-t-ink"
        />
      )}
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-sheet font-extrabold tracking-tight break-words outline-none"
      >
        {title}
      </h1>
      <p role="status" className="max-w-72 text-small font-semibold text-muted">
        {body}
      </p>
      {children}
    </div>
  );
}
