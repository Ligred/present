import { noteMaxLength, titleMaxLength } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, primaryButton, someText, TextArea } from "../auth/field.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";

export interface ListTexts {
  title: string;
  description: string;
}

export function ListTextsForm({
  initial,
  submit,
  busy = false,
  onSubmit,
}: {
  initial: ListTexts;
  submit: string;
  busy?: boolean;
  onSubmit: (texts: ListTexts) => void;
}) {
  const { t } = useTranslation();
  const [texts, setTexts] = useState(initial);
  useUnsavedFields([texts.title, texts.description]);

  return (
    <form
      className="mb-2 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(texts);
      }}
    >
      <Field
        label={t("list.title")}
        placeholder={t("list.titleHint")}
        pattern={someText}
        maxLength={titleMaxLength}
        value={texts.title}
        onChange={(event) => setTexts({ ...texts, title: event.target.value })}
      />
      <TextArea
        label={t("list.description")}
        placeholder={t("common.optional")}
        maxLength={noteMaxLength}
        value={texts.description}
        onChange={(event) => setTexts({ ...texts, description: event.target.value })}
      />
      <button type="submit" className={primaryButton} disabled={busy}>
        {submit}
      </button>
    </form>
  );
}
