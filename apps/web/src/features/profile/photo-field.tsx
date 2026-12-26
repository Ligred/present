import { updateMeSchema } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../auth/field.js";
import { Avatar } from "../ui/avatar.js";
import { typedAddress } from "../wishlists/item-values.js";

/** Null for no photo, undefined for a text that cannot be the address of one. */
export function photoAddress(text: string): string | null | undefined {
  const { success, data } = updateMeSchema.shape.avatarUrl.safeParse(typedAddress(text));
  if (!success) return undefined;
  // put together again from a scheme of ours, so nothing typed can choose another one
  return data ? `https://${data.replace(/^https:\/\//, "")}` : null;
}

/** A link to a photo, and the face that others will see. */
export function PhotoField({
  person,
  value,
  isWrong,
  onChange,
}: {
  person: { userId: string; displayName: string };
  value: string;
  isWrong: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  // loaded when the field is left, not for every letter typed into it
  const [shown, setShown] = useState(value);

  return (
    <div className="flex items-start gap-3">
      <Avatar
        person={{ ...person, avatarUrl: photoAddress(shown) ?? null }}
        className="mt-6 size-12 text-lead"
      />
      <div className="min-w-0 flex-1">
        <Field
          label={t("item.imageUrl")}
          inputMode="url"
          placeholder={t("common.optional")}
          required={false}
          error={isWrong ? t("profile.photoWrong") : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => setShown(value)}
        />
      </div>
    </div>
  );
}
