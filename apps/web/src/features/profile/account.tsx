import type { Me } from "@present/contracts";
import { displayNameMaxLength } from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { isUnanswered } from "../../api/client.js";
import { useUpdateMe } from "../../api/me.js";
import { Field, fieldClass, primaryButton, quietButton, someText } from "../auth/field.js";
import { PhotoField, photoAddress } from "./photo-field.js";

const days = Array.from({ length: 31 }, (_, index) => index + 1);
const months = Array.from({ length: 12 }, (_, index) => index + 1);

const asText = (value: number | undefined) => (value === undefined ? "" : String(value));

export function Account({ me }: { me: Me }) {
  const { t } = useTranslation();
  const update = useUpdateMe();
  const [name, setName] = useState(me.displayName);
  const [photo, setPhoto] = useState(me.avatarUrl ?? "");
  const [photoFault, setPhotoFault] = useState(false);
  const [birthday, setBirthday] = useState(() => ({
    day: asText(me.birthday?.day),
    month: asText(me.birthday?.month),
  }));
  const [fault, setFault] = useState<Fault>();

  return (
    <form
      className="mb-6 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = faultIn(birthday);
        const avatarUrl = photoAddress(photo);
        setFault(wrong);
        setPhotoFault(avatarUrl === undefined);
        // what was saved before is not what is there now
        if (wrong || avatarUrl === undefined) return update.reset();
        setPhoto(avatarUrl ?? "");
        update.mutate({ displayName: name, avatarUrl, birthday: parseBirthday(birthday) });
      }}
    >
      <Field
        label={t("auth.name")}
        maxLength={displayNameMaxLength}
        pattern={someText}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <PhotoField
        person={{ ...me, userId: me.id }}
        value={photo}
        isWrong={photoFault}
        onChange={(next) => {
          setPhotoFault(false);
          setPhoto(next);
        }}
      />
      <BirthdayFields
        value={birthday}
        fault={fault}
        onChange={(next) => {
          setFault(undefined);
          setBirthday(next);
        }}
      />
      <button type="submit" className={primaryButton} disabled={update.isPending}>
        {t("profile.save")}
      </button>
      {me.birthday && (
        <button
          type="button"
          className={quietButton}
          onClick={() => {
            setFault(undefined);
            setBirthday({ day: "", month: "" });
            update.mutate({ birthday: null });
          }}
        >
          {t("profile.clearBirthday")}
        </button>
      )}
      <SaveStatus saved={update.isSuccess} error={update.error} />
    </form>
  );
}

interface Birthday {
  day: string;
  month: string;
}

const parseBirthday = ({ day, month }: Birthday) =>
  day && month ? { day: Number(day), month: Number(month) } : null;

type Fault = "birthdayHalf" | "birthdayNever" | undefined;

/** Half a date, or one that no year has, would be lost without a word. */
function faultIn({ day, month }: Birthday): Fault {
  if (!day !== !month) return "birthdayHalf";
  // the year is one with a 29 February; a day too many falls into the next month
  const real = new Date(2000, Number(month) - 1, Number(day)).getMonth() === Number(month) - 1;
  return day && !real ? "birthdayNever" : undefined;
}

function BirthdayFields({
  value,
  fault,
  onChange,
}: {
  value: Birthday;
  fault: Fault;
  onChange: (value: Birthday) => void;
}) {
  const { t, i18n } = useTranslation();
  const hintId = useId();
  const monthName = new Intl.DateTimeFormat(i18n.language, { month: "long", timeZone: "UTC" });

  return (
    <fieldset aria-describedby={hintId}>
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
      <p id={hintId} className="mt-1 text-small text-muted">
        {t("profile.birthdayHint")}
      </p>
      {fault && (
        <p role="alert" className="mt-1 text-small font-bold text-hot">
          {t(`profile.${fault}`)}
        </p>
      )}
    </fieldset>
  );
}

function SaveStatus({ saved, error }: { saved: boolean; error: Error | null }) {
  const { t } = useTranslation();

  return (
    <>
      <p role="status" className="min-h-6 text-ok-text">
        {saved && t("profile.saved")}
      </p>
      {error && (
        <p role="alert" className="font-bold text-hot">
          {t(isUnanswered(error) ? "errors.unanswered" : "profile.saveFailed")}
        </p>
      )}
    </>
  );
}
