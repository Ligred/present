import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { softButton } from "../ui/buttons.js";

export const primaryButton =
  "min-h-12 w-full rounded-button bg-ink px-5 font-extrabold text-bg hover:bg-ink/85 disabled:opacity-60";
/** Beside a primary one that is more likely. */
export const secondButton = `w-full py-3 ${softButton}`;
export const quietButton = "min-h-11 w-full rounded-button px-5 font-bold";
/** A `pattern` that asks for more than spaces. */
export const someText = String.raw`.*\S.*`;
export const fieldClass =
  "min-h-13.5 w-full rounded-field border border-muted/60 bg-soft px-4 aria-invalid:border-hot aria-invalid:inset-ring aria-invalid:inset-ring-hot";
export const labelClass = "mb-1 block text-small font-bold";
/** Under the field that it is about. */
export const errorClass = "mt-1 text-small font-bold text-hot";

export function Field({
  label,
  hint,
  error,
  ...input
}: {
  label: string;
  /** Stands under the field until there is an `error`. */
  hint?: string | undefined;
  error?: string | undefined;
} & InputHTMLAttributes<HTMLInputElement>) {
  const noteId = useId();
  const note = error ?? hint;

  return (
    <div className={error && "animate-shake"}>
      <label className="block">
        <span className={labelClass}>{label}</span>
        <input
          className={fieldClass}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          {...input}
        />
      </label>
      {note && (
        <p id={noteId} className={error ? errorClass : "mt-1 text-small font-semibold text-muted"}>
          {note}
        </p>
      )}
    </div>
  );
}

export function TextArea({
  label,
  ...input
}: { label: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <textarea rows={3} className={`${fieldClass} py-3`} {...input} />
    </label>
  );
}
