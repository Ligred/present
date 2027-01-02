/** A link that looks like a button. */
export const linkButton =
  "yielding inline-flex min-h-11 items-center rounded-button bg-ink px-5 font-bold text-bg hover:bg-ink/85";
export const softButton =
  "min-h-11 rounded-button bg-soft px-4 font-bold hover:brightness-95 disabled:opacity-60";
/** The second of two across a sheet; the first is a `primaryButton`. */
export const wideSoftButton =
  "min-h-12 w-full rounded-button bg-soft px-5 font-extrabold hover:brightness-95 disabled:opacity-60";
/** Round, for an icon alone; it needs a name. */
export const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-pill bg-soft hover:brightness-95";
export const dangerButton = "min-h-11 w-full rounded-button px-5 font-extrabold text-hot";
/** Tinted under a pointer when all of it can be pressed. */
export const row =
  "flex min-h-14 items-center gap-3 border-b border-line py-2 lg:px-2.5 [:is(a,button)&]:hover:rounded-field [:is(a,button)&]:hover:border-transparent [:is(a,button)&]:hover:bg-soft";
