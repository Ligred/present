import type { ReactNode } from "react";
import type { Face } from "../ui/avatar.js";
import { FaceHeader } from "../ui/face-header.js";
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
  titleInBar = false,
  face,
  about,
  action,
  back,
  width = "column",
  beside,
  children,
}: {
  title: string;
  /** Small, between the way back and the edge, where the screen has something larger to show. */
  titleInBar?: boolean;
  /** Whose screen it is. */
  face?: Face | undefined;
  /** A line about them, under the title. */
  about?: ReactNode;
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
      className={`line-clamp-2 min-w-0 font-extrabold break-words outline-none ${titleInBar ? "text-body" : "text-heading tracking-tight"}`}
    >
      {title}
    </h1>
  );
  const main = (
    <>
      {face ? (
        <FaceHeader face={face}>
          {back && !titleInBar && name}
          {about}
        </FaceHeader>
      ) : (
        back && !titleInBar && <div className="mb-4">{name}</div>
      )}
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
        {titleInBar && name}
        {/* as wide as the way back, so that the title is in the middle */}
        {titleInBar ? <span className="size-11" /> : action}
      </header>
      {beside ? <Columns left={main}>{beside}</Columns> : main}
    </div>
  );
}
