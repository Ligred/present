import type { Me } from "@present/contracts";
import { displayNameMaxLength } from "@present/contracts";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useUpdateMe } from "../../api/me.js";
import { say } from "../../toast.js";
import { Field, labelClass, quietButton, someText } from "../auth/field.js";
import { Avatar } from "../ui/avatar.js";
import { Select } from "../ui/select.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { PhotoField, photoAddress } from "./photo-field.js";

const days = Array.from({ length: 31 }, (_, index) => index + 1);
const months = Array.from({ length: 12 }, (_, index) => index + 1);

const asText = (value: number | undefined) => (value === undefined ? "" : String(value));

/** The form of what others see of a person; it closes once that is saved. */
export function Account({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateMe();
  const id = useId();
  const [name, setName] = useState(me.displayName);
  const [photo, setPhoto] = useState(me.avatarUrl ?? "");
  const [photoFault, setPhotoFault] = useState(false);
  const [shownPhoto, setShownPhoto] = useState(me.avatarUrl);
  const [broken, setBroken] = useState<string>();
  const [birthday, setBirthday] = useState(() => ({
    day: asText(me.birthday?.day),
    month: asText(me.birthday?.month),
  }));
  const [fault, setFault] = useState<Fault>();
  useUnsavedFields({ name, photo, birthday });

  return (
    <>
      <form
        id={id}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const wrong = faultIn(birthday);
          const avatarUrl = photoAddress(photo);
          setFault(wrong);
          setPhotoFault(avatarUrl === undefined);
          // what the server said about an earlier try is not about this one
          if (wrong || avatarUrl === undefined) return update.reset();
          update.mutate(
            { displayName: name, avatarUrl, birthday: parseBirthday(birthday) },
            {
              onSuccess: () => {
                say("saved");
                onSaved();
              },
            },
          );
        }}
      >
        <Avatar
          person={{ ...me, userId: me.id, avatarUrl: shownPhoto }}
          className="mx-auto size-21 text-heading"
          onBroken={setBroken}
        />
        <Field
          label={t("auth.name")}
          maxLength={displayNameMaxLength}
          pattern={someText}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <PhotoField
          value={photo}
          isWrong={photoFault}
          // a page about a photo is an address too, and would show nobody anything
          isBroken={broken !== undefined && photoAddress(photo) === broken}
          onChange={(next) => {
            setPhotoFault(false);
            setPhoto(next);
          }}
          onLeave={() => setShownPhoto(photoAddress(photo) ?? null)}
        />
        <BirthdayFields
          value={birthday}
          fault={fault}
          onChange={(next) => {
            setFault(undefined);
            setBirthday(next);
          }}
        />
      </form>
      <SheetFooter
        form={id}
        submit={t("profile.save")}
        disabled={update.isPending}
        error={update.error}
      />
    </>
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
  const fields = useRef<HTMLFieldSetElement>(null);
  const monthName = new Intl.DateTimeFormat(i18n.language, { month: "long", timeZone: "UTC" });

  return (
    <fieldset ref={fields} tabIndex={-1} aria-describedby={hintId} className="outline-none">
      <legend className={labelClass}>{t("profile.birthday")}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Select
          label={t("profile.day")}
          value={value.day}
          onChange={(day) => onChange({ ...value, day })}
        >
          <option value="">—</option>
          {days.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </Select>
        <Select
          label={t("profile.month")}
          value={value.month}
          onChange={(month) => onChange({ ...value, month })}
        >
          <option value="">—</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {monthName.format(Date.UTC(2000, month - 1, 1))}
            </option>
          ))}
        </Select>
      </div>
      {(value.day || value.month) && (
        <button
          type="button"
          className={quietButton}
          onClick={() => {
            onChange({ day: "", month: "" });
            // the button goes away with the date, and the focus would go with it
            fields.current?.focus();
          }}
        >
          {t("profile.clearBirthday")}
        </button>
      )}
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
