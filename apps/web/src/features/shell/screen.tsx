import type { ReactNode } from "react";

export function Screen({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-heading font-extrabold tracking-tight">{title}</h1>
        {action}
      </header>
      {children}
    </>
  );
}
