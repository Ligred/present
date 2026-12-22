import type { InputHTMLAttributes } from "react";

export const primaryButton =
  "min-h-12 w-full rounded-button bg-ink px-5 font-extrabold text-bg disabled:opacity-60";
export const quietButton = "min-h-11 w-full rounded-button px-5 font-bold";
export const fieldClass = "min-h-12 w-full rounded-field border border-muted/60 bg-bg px-4";

export function Field({
  label,
  ...input
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-small font-bold">{label}</span>
      <input className={fieldClass} required {...input} />
    </label>
  );
}
