import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

export const primaryButton =
  "min-h-12 w-full rounded-button bg-ink px-5 font-extrabold text-bg disabled:opacity-60";
export const quietButton = "min-h-11 w-full rounded-button px-5 font-bold";
/** A `pattern` that asks for more than spaces. */
export const someText = String.raw`.*\S.*`;
export const fieldClass = "min-h-12 w-full rounded-field border border-muted/60 bg-bg px-4";

export function Field({
  label,
  error,
  ...input
}: { label: string; error?: string | undefined } & InputHTMLAttributes<HTMLInputElement>) {
  const errorId = useId();

  return (
    <div className={error && "animate-shake"}>
      <label className="block">
        <span className="mb-1 block text-small font-bold">{label}</span>
        <input
          className={fieldClass}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...input}
        />
      </label>
      {error && (
        <p id={errorId} className="mt-1 text-small font-bold text-hot">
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
      <span className="mb-1 block text-small font-bold">{label}</span>
      <textarea rows={3} className={`${fieldClass} py-3`} {...input} />
    </label>
  );
}
