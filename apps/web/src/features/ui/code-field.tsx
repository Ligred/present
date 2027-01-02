import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { errorClass, labelClass } from "../auth/field.js";
import { codeLength } from "../auth/flow.js";

/** The emailed code: six boxes to the eye, one field to a keyboard, a screen reader and a phone. */
export function CodeField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className={error && "animate-shake"}>
      <label htmlFor={id} className={labelClass}>
        {t("auth.code")}
      </label>
      <OTPInput
        id={id}
        required
        maxLength={codeLength}
        value={value}
        onValueChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      >
        <OTPInputGroup className="grid grid-cols-6 gap-2">
          {Array.from({ length: codeLength }, (_, index) => (
            <OTPInputSlot
              key={index}
              index={index}
              className={`${error ? "border-hot" : "border-muted/60"} flex h-15 items-center justify-center rounded-field border bg-soft text-title font-extrabold data-active:border-2 data-active:border-ink data-fake-caret:after:h-6 data-fake-caret:after:w-0.5 data-fake-caret:after:bg-ink`}
            />
          ))}
        </OTPInputGroup>
      </OTPInput>
      {error && (
        <p id={errorId} role="alert" className={errorClass}>
          {error}
        </p>
      )}
    </div>
  );
}
