import { groupNameMaxLength, type CreateGroup } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, primaryButton, someText } from "../auth/field.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";

const icons = [
  { emoji: "🏡", name: "group.icons.home" },
  { emoji: "🎓", name: "group.icons.studies" },
  { emoji: "💼", name: "group.icons.work" },
  { emoji: "🎉", name: "group.icons.party" },
  { emoji: "⚽", name: "group.icons.sport" },
] as const;

/** The ready ones, and the one that a group has had before. */
const iconsWith = (emoji: string) =>
  !emoji || icons.some((icon) => icon.emoji === emoji)
    ? icons
    : ([...icons, { emoji, name: "group.icons.own" }] as const);

function IconChoice({
  icons: shown,
  value,
  onChange,
}: {
  icons: ReturnType<typeof iconsWith>;
  value: string;
  onChange: (emoji: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <fieldset>
      <legend className="mb-1 text-small font-bold">{t("group.emoji")}</legend>
      <div className="flex flex-wrap gap-2">
        {shown.map(({ emoji, name }) => (
          <label
            key={emoji}
            className="relative flex size-12 items-center justify-center rounded-button bg-soft text-heading has-checked:ring-3 has-checked:ring-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-4"
          >
            <input
              type="radio"
              name="icon"
              // over the icon and unseen, so a press anywhere on it is a press on the choice
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t(name)}
              checked={emoji === value}
              onChange={() => onChange(emoji)}
            />
            <span aria-hidden="true">{emoji}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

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
  const [values, setValues] = useState({ ...initial, emoji: initial.emoji || icons[0].emoji });
  useUnsavedFields([values.name, values.emoji]);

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
        pattern={someText}
        value={values.name}
        onChange={(event) => setValues({ ...values, name: event.target.value })}
      />
      <IconChoice
        icons={iconsWith(initial.emoji)}
        value={values.emoji}
        onChange={(emoji) => setValues({ ...values, emoji })}
      />
      <button type="submit" className={primaryButton} disabled={busy}>
        {submit}
      </button>
    </form>
  );
}
