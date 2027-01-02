import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

export const primaryButton =
  "min-h-12 w-full rounded-button bg-ink px-5 font-extrabold text-bg hover:bg-ink/85 disabled:opacity-60";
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

  return (
    <div className={error && "animate-shake"}>
      <label className="block">
        <span className={labelClass}>{label}</span>
        <input
          className={fieldClass}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={(error ?? hint) ? noteId : undefined}
          {...input}
        />
      </label>
      {hint && !error && (
        <p id={noteId} className="mt-1 text-small font-semibold text-muted">
          {hint}
        </p>
      )}
      {/* an element of its own: a screen reader says an alert that comes, not one that changes */}
      {error && (
        <p id={noteId} role="alert" className={errorClass}>
          {error}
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
