import { useEffect, useRef, type ReactNode } from "react";

/**
 * One step of a sheet. The keyboard follows it, because the button that led here is gone; to a
 * field of it that takes it by itself, or to its start.
 */
export function Step({ children }: { children: ReactNode }) {
  const step = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!step.current?.contains(document.activeElement)) step.current?.focus();
  }, []);

  return (
    <div ref={step} tabIndex={-1} className="outline-none">
      {children}
    </div>
  );
}
