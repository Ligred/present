import { useState, type AnimationEvent, type ComponentProps } from "react";

/**
 * A list whose rows rise one after another when they are first shown. Later ones, and the same
 * ones in another order after a new reading, are just there.
 */
export function Rising({ className = "", ...list }: ComponentProps<"ul">) {
  const [risen, setRisen] = useState(false);
  const rest = ({ target, currentTarget }: AnimationEvent) => {
    if (target === currentTarget.lastElementChild) setRisen(true);
  };

  return (
    <ul
      {...list}
      className={`${className} ${risen ? "" : "rising"}`.trim()}
      onAnimationEnd={rest}
    />
  );
}
