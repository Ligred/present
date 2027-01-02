import type { InputHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { CodeField } from "../ui/code-field.js";
import { Field, someText } from "./field.js";
import { fieldOf, type ErrorKey, type FormStep, type Values } from "./flow.js";

const inputs: Record<Exclude<keyof Values, "code">, InputHTMLAttributes<HTMLInputElement>> = {
  name: { autoComplete: "name", maxLength: 80, pattern: someText },
  email: { type: "email", autoComplete: "email" },
  password: { type: "password", autoComplete: "current-password" },
};
const newPassword = { type: "password", autoComplete: "new-password", minLength: 8 };

const labels = { name: "auth.yourName", email: "auth.email", password: "auth.password" } as const;

export function StepFields({
  step,
  fields,
  values,
  onChange,
  error,
}: {
  step: FormStep;
  fields: (keyof Values)[];
  values: Values;
  onChange: (name: keyof Values, value: string) => void;
  /** What is wrong with one of them. */
  error?: ErrorKey | undefined;
}) {
  const { t } = useTranslation();

  return fields.map((name) => {
    const fault = error && fieldOf(error) === name ? t(error) : undefined;
    if (name === "code") {
      return (
        <CodeField
          key={name}
          value={values.code}
          onChange={(code) => onChange("code", code)}
          error={fault}
        />
      );
    }
    // a password that is being chosen is named and checked differently from one being entered
    const isNew = name === "password" && step !== "signIn";
    return (
      <Field
        key={name}
        label={t(isNew && step === "reset" ? "auth.newPassword" : labels[name])}
        {...(isNew ? newPassword : inputs[name])}
        hint={isNew ? t("auth.passwordHint") : undefined}
        error={fault}
        value={values[name]}
        onChange={(event) => onChange(name, event.target.value)}
      />
    );
  });
}
