import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../shell/icons.js";
import { iconButton } from "../ui/buttons.js";

/** Drawn for this app; the files are in `public/gifts`. */
const gifts = [
  "mug",
  "headphones",
  "plant",
  "book",
  "sneakers",
  "candle",
  "camera",
  "blanket",
  "game",
];

/** Nine gifts in three columns, the middle one higher. Rows are as high as the window needs. */
function Mosaic({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative grid-cols-3 gap-1 overflow-hidden lg:sticky lg:top-0 lg:h-dvh lg:auto-rows-[max(18.75rem,calc((100dvh+3.25rem)/3))] ${className}`}
    >
      {gifts.map((gift) => (
        <span key={gift} className="overflow-hidden nth-[3n+2]:-translate-y-13">
          <img
            src={`/gifts/${gift}.svg`}
            alt=""
            width={240}
            height={320}
            className="size-full object-cover"
          />
        </span>
      ))}
    </div>
  );
}

/** The gifts and what the app is about: under them, or beside them in a window. */
export function HeroPage({ children }: { children: ReactNode }) {
  return (
    <main className="lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,42.5rem)_minmax(28rem,1fr)]">
      <Mosaic className="grid h-100 auto-rows-[10.5rem] after:absolute after:inset-0 after:bg-linear-to-t after:from-bg after:to-transparent after:to-46% md:h-120 md:auto-rows-[15rem] lg:after:bg-linear-to-l lg:after:to-30% [&_img]:animate-settle [&_img]:[animation-duration:5s]" />
      <div className="relative mx-auto -mt-8.5 flex w-full max-w-110 flex-col gap-3 px-5 pb-6 text-center lg:mt-0 lg:self-center lg:py-8">
        {children}
      </div>
    </main>
  );
}

/** One step of a form; the gifts are beside it in a window only. */
export function FormPage({
  step,
  onBack,
  children,
}: {
  step: string;
  onBack: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <main className="lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,35rem)_minmax(28rem,1fr)]">
      <Mosaic className="hidden lg:grid" />
      <div
        key={step}
        className="mx-auto w-full max-w-110 animate-across px-5 py-6 lg:self-center lg:py-8"
      >
        <button
          type="button"
          aria-label={t("common.back")}
          className={`${iconButton} mb-4`}
          onClick={onBack}
        >
          <Icon name="back" />
        </button>
        {children}
      </div>
    </main>
  );
}

/** What a step is, and a line about it. A screen reader and the keyboard start here. */
export function StepTitle({ title, text }: { title: string; text?: string | undefined }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [title]);

  return (
    <div>
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-heading leading-tight font-extrabold tracking-tight text-balance break-words outline-none"
      >
        {title}
      </h1>
      {text && <p className="mt-1.5 text-small font-semibold break-words text-muted">{text}</p>}
    </div>
  );
}

/** What went wrong with the whole form, above its button. */
export const FormError = ({ children }: { children: string }) => (
  <p role="alert" className="font-bold text-hot">
    {children}
  </p>
);
