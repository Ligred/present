import type { ReactNode } from "react";
import { Avatar, type Face } from "./avatar.js";

/** Whose screen it is: the face over the name in the middle, and beside it where there is room. */
export const FaceHeader = ({ face, children }: { face: Face; children: ReactNode }) => (
  <div className="mb-4 flex flex-col items-center gap-3 text-center md:flex-row md:gap-5 md:text-start">
    <Avatar person={face} className="size-21 text-heading" />
    <div className="max-w-full min-w-0">{children}</div>
  </div>
);
