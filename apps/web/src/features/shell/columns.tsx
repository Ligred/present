import type { ReactNode } from "react";

/**
 * Two columns in a window, the left one in sight while the right one scrolls; one under the
 * other where there is less room.
 */
export function Columns({ left, children }: { left: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start lg:gap-10">
      <div className="min-w-0 lg:sticky lg:top-6">{left}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
