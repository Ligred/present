import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { labelClass } from "../auth/field.js";
import { codeLength } from "../auth/flow.js";

/** The emailed code: six boxes to the eye, one field to a keyboard, a screen reader and a phone. */
export function CodeField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {t("auth.code")}
      </label>
      <OTPInput id={id} required maxLength={codeLength} value={value} onValueChange={onChange}>
        <OTPInputGroup className="grid grid-cols-6 gap-2">
          {Array.from({ length: codeLength }, (_, index) => (
            <OTPInputSlot
              key={index}
              index={index}
              className="flex h-15 items-center justify-center rounded-field border border-muted/60 bg-soft text-title font-extrabold data-active:border-2 data-active:border-ink data-fake-caret:after:h-6 data-fake-caret:after:w-0.5 data-fake-caret:after:bg-ink"
            />
          ))}
        </OTPInputGroup>
      </OTPInput>
    </div>
  );
}
