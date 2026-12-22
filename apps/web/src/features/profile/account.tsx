import type { Me } from "@present/contracts";
import { displayNameMaxLength } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useUpdateMe } from "../../api/me.js";
import { Field, fieldClass, primaryButton, quietButton } from "../auth/field.js";

const days = Array.from({ length: 31 }, (_, index) => index + 1);
const months = Array.from({ length: 12 }, (_, index) => index + 1);

const asText = (value: number | undefined) => (value === undefined ? "" : String(value));

export function Account({ me }: { me: Me }) {
  const { t } = useTranslation();
  const update = useUpdateMe();
  const [name, setName] = useState(me.displayName);
  const [birthday, setBirthday] = useState(() => ({
    day: asText(me.birthday?.day),
    month: asText(me.birthday?.month),
  }));

  return (
    <form
      className="mb-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate({ displayName: name, birthday: parseBirthday(birthday) });
      }}
    >
      <Field
        label={t("auth.name")}
        maxLength={displayNameMaxLength}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <BirthdayFields value={birthday} onChange={setBirthday} />
      <button type="submit" className={primaryButton} disabled={update.isPending}>
        {t("profile.save")}
      </button>
      {me.birthday && (
        <button
          type="button"
          className={quietButton}
          onClick={() => {
            setBirthday({ day: "", month: "" });
            update.mutate({ birthday: null });
          }}
        >
          {t("profile.clearBirthday")}
        </button>
      )}
      <SaveStatus saved={update.isSuccess} failed={update.isError} />
    </form>
  );
}

interface Birthday {
  day: string;
  month: string;
}

const parseBirthday = ({ day, month }: Birthday) =>
  day && month ? { day: Number(day), month: Number(month) } : null;

function BirthdayFields({
  value,
  onChange,
}: {
  value: Birthday;
  onChange: (value: Birthday) => void;
}) {
  const { t, i18n } = useTranslation();
  const monthName = new Intl.DateTimeFormat(i18n.language, { month: "long", timeZone: "UTC" });

  return (
    <fieldset>
      <legend className="mb-1 text-small font-bold">{t("profile.birthday")}</legend>
      <div className="grid grid-cols-2 gap-3">
        <select
          aria-label={t("profile.day")}
          className={fieldClass}
          value={value.day}
          onChange={(event) => onChange({ ...value, day: event.target.value })}
        >
          <option value="">{t("profile.day")}</option>
          {days.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
        <select
          aria-label={t("profile.month")}
          className={fieldClass}
          value={value.month}
          onChange={(event) => onChange({ ...value, month: event.target.value })}
        >
          <option value="">{t("profile.month")}</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {monthName.format(Date.UTC(2000, month - 1, 1))}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

function SaveStatus({ saved, failed }: { saved: boolean; failed: boolean }) {
  const { t } = useTranslation();

  return (
    <>
      <p role="status" className="min-h-6 text-ok-text">
        {saved && t("profile.saved")}
      </p>
      {failed && (
        <p role="alert" className="font-bold text-hot">
          {t("profile.saveFailed")}
        </p>
      )}
    </>
  );
}
