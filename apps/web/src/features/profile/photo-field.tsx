import { updateMeSchema } from "@present/contracts";
import { useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../auth/field.js";
import { Avatar } from "../ui/avatar.js";
import { typedAddress } from "../wishlists/item-values.js";

/** Null for no photo, undefined for a text that cannot be the address of one. */
export function photoAddress(text: string): string | null | undefined {
  const { success, data } = updateMeSchema.shape.avatarUrl.safeParse(typedAddress(text));
  return success ? data : undefined;
}

/** A link to a photo, and the face that others see now: a new one once it is saved. */
export function PhotoField({
  person,
  value,
  isWrong,
  onChange,
}: {
  person: ComponentProps<typeof Avatar>["person"];
  value: string;
  isWrong: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState<string>();
  // a page about a photo is an address too, and saved it would show nobody anything
  const isNoPhoto = value !== "" && value === person.avatarUrl && value === broken;
  const fault = isWrong ? "photoWrong" : isNoPhoto ? "photoBroken" : undefined;

  return (
    <div className="flex items-start gap-3">
      <Avatar person={person} className="mt-6 size-12 text-lead" onBroken={setBroken} />
      <div className="min-w-0 flex-1">
        <Field
          label={t("item.imageUrl")}
          inputMode="url"
          placeholder={t("common.optional")}
          required={false}
          error={fault && t(`profile.${fault}`)}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
