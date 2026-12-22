import { groupNameMaxLength, type CreateGroup } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, primaryButton } from "../auth/field.js";

export function GroupForm({
  initial,
  submit,
  busy,
  onSubmit,
}: {
  initial: CreateGroup;
  submit: string;
  busy: boolean;
  onSubmit: (values: CreateGroup) => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState(initial);

  return (
    <form
      className="mb-2 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(values);
      }}
    >
      <Field
        label={t("group.name")}
        maxLength={groupNameMaxLength}
        value={values.name}
        onChange={(event) => setValues({ ...values, name: event.target.value })}
      />
      <Field
        label={t("group.emoji")}
        maxLength={16}
        value={values.emoji}
        onChange={(event) => setValues({ ...values, emoji: event.target.value })}
      />
      <button type="submit" className={primaryButton} disabled={busy}>
        {submit}
      </button>
    </form>
  );
}
