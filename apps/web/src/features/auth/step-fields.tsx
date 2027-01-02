import type { InputHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { CodeField } from "../ui/code-field.js";
import { Field, someText } from "./field.js";
import type { FormStep, Values } from "./flow.js";

const fields: Record<FormStep, (keyof Values)[]> = {
  signIn: ["email", "password"],
  register: ["name", "email", "password"],
  confirm: ["code"],
  forgot: ["email"],
  reset: ["code", "password"],
};

const labels = {
  name: "auth.name",
  email: "auth.email",
  password: "auth.password",
} as const;

const newPassword = { type: "password", autoComplete: "new-password", minLength: 8 };

type TextValue = Exclude<keyof Values, "code">;

const inputs: Record<TextValue, InputHTMLAttributes<HTMLInputElement>> = {
  name: { autoComplete: "name", maxLength: 80, pattern: someText },
  email: { type: "email", autoComplete: "email" },
  password: { type: "password", autoComplete: "current-password" },
};

export function StepFields({
  step,
  values,
  onChange,
  askPassword,
}: {
  step: FormStep;
  values: Values;
  onChange: (name: keyof Values, value: string) => void;
  askPassword: boolean;
}) {
  const { t } = useTranslation();

  const shown: (keyof Values)[] =
    step === "confirm" && askPassword ? [...fields.confirm, "password"] : fields[step];

  return shown.map((name) => {
    if (name === "code") {
      return (
        <CodeField key={name} value={values.code} onChange={(code) => onChange("code", code)} />
      );
    }
    const { label, ...input } = describe(step, name);
    return (
      <Field
        key={name}
        label={t(label)}
        {...input}
        value={values[name]}
        onChange={(event) => onChange(name, event.target.value)}
      />
    );
  });
}

/** A password that is being chosen is named and checked differently from one being entered. */
function describe(step: FormStep, name: TextValue) {
  if (name !== "password" || step === "signIn") return { label: labels[name], ...inputs[name] };
  const label = step === "reset" ? ("auth.newPassword" as const) : labels.password;
  return { label, ...newPassword };
}
