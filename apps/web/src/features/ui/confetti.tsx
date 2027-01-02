import { useState, type CSSProperties } from "react";

const colors = ["#ff8a5b", "#d6336c", "#7a4fd0", "#0e7a4a", "#f2c94c", "#0b7285"];

/** Each has its own place, way and turn, and they are the same every time. */
const pieces = Array.from({ length: 18 }, (_, index) => ({
  left: `${(index * 53) % 100}%`,
  backgroundColor: colors[index % colors.length],
  animationDelay: `${(index % 6) * 40}ms`,
  "--dx": `${((index * 37) % 80) - 40}px`,
  "--turn": `${(index * 97) % 360}deg`,
}));

/** Over the sheet, which is over the page in the same way. */
const raise = (box: HTMLDivElement | null) => {
  // an old browser knows no such layer, and shows it under the sheet
  if (box && "showPopover" in box) box.showPopover();
};

/** Once, over everything and through any touch. Not for who wants no motion, nor a screen reader. */
export function Confetti() {
  const [over, setOver] = useState(false);
  if (over) return null;

  return (
    <div
      aria-hidden="true"
      data-confetti
      popover="manual"
      ref={raise}
      className="pointer-events-none fixed inset-x-0 top-0 h-0 w-full overflow-visible bg-transparent motion-reduce:hidden"
      onAnimationEnd={({ target, currentTarget }) => {
        if (target === currentTarget.lastElementChild) setOver(true);
      }}
    >
      {pieces.map((style) => (
        <i
          key={style.left}
          style={style as CSSProperties}
          className="absolute top-30 h-3.5 w-2.25 animate-confetti rounded-[3px]"
        />
      ))}
    </div>
  );
}
