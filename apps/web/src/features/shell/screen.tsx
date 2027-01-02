import type { ComponentProps, ReactNode } from "react";
import { Avatar } from "../ui/avatar.js";
import { BackLink, type Back } from "./back-link.js";
import { Columns } from "./columns.js";
import { usePage } from "./use-page.js";

/** How much of a wide window a screen takes. */
const widths = {
  /** One column of text, rows or a form. */
  column: "mx-auto max-w-168",
  /** One column on a tablet, two in a window. */
  columns: "mx-auto max-w-160 lg:max-w-none",
  page: "",
  /** A grid of wishes, for which the shell gives all it has on a very wide screen. */
  wishes: "",
};

export function Screen({
  title,
  face,
  action,
  back,
  width = "column",
  beside,
  children,
}: {
  title: string;
  /** Whose screen it is. */
  face?: ComponentProps<typeof Avatar>["person"] | undefined;
  action?: ReactNode;
  /** The screen above this one, for a screen that is not a tab. */
  back?: Back;
  width?: keyof typeof widths;
  /** The right one of two columns; it comes after everything else on a phone. */
  beside?: ReactNode;
  children?: ReactNode;
}) {
  const heading = usePage(title);
  const name = (
    <h1
      ref={heading}
      tabIndex={-1}
      className="line-clamp-2 min-w-0 text-heading font-extrabold tracking-tight break-words outline-none"
    >
      {title}
    </h1>
  );
  const main = (
    <>
      {face && <Avatar person={face} className="mb-3 size-20 text-heading" />}
      {back && <div className="mb-4">{name}</div>}
      {children}
    </>
  );

  return (
    <div
      data-wishes={width === "wishes" ? "" : undefined}
      className={beside ? widths.columns : widths[width]}
    >
      <header className="mb-4 flex min-h-11 items-center justify-between gap-3">
        {back ? <BackLink back={back} /> : name}
        {action}
      </header>
      {beside ? <Columns left={main}>{beside}</Columns> : main}
    </div>
  );
}
