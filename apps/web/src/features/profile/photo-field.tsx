import { updateMeSchema } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { Field } from "../auth/field.js";
import { typedAddress } from "../wishlists/item-values.js";

/** Null for no photo, undefined for a text that cannot be the address of one. */
export function photoAddress(text: string): string | null | undefined {
  const { success, data } = updateMeSchema.shape.avatarUrl.safeParse(typedAddress(text));
  if (!success) return undefined;
  return data && new URL(data).href;
}

/** A link to a photo: it can be no address of one, or an address that opens nothing. */
export function PhotoField({
  value,
  isWrong,
  isBroken,
  onChange,
  onLeave,
}: {
  value: string;
  isWrong: boolean;
  isBroken: boolean;
  onChange: (value: string) => void;
  /** Once all of it is there. */
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const fault = isWrong ? "photoWrong" : isBroken ? "photoBroken" : undefined;

  return (
    <Field
      label={t("item.imageUrl")}
      inputMode="url"
      placeholder={t("common.optional")}
      required={false}
      error={fault && t(`profile.${fault}`)}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onLeave}
    />
  );
}
