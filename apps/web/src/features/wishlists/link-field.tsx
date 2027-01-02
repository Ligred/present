import { useRef, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { Field } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { webAddress } from "./item-values.js";
import type { Draft } from "./use-draft.js";

/** A field for a link, which tells when a whole one was pasted into it. */
export function PastedLink({
  onType,
  onPasted,
  ...field
}: Omit<ComponentProps<typeof Field>, "onChange" | "onPaste" | "inputMode"> & {
  onType: (text: string) => void;
  onPasted: (text: string, address: string) => void;
}) {
  const pasted = useRef(false);

  return (
    <Field
      {...field}
      inputMode="url"
      onPaste={() => {
        pasted.current = true;
      }}
      onChange={(event) => {
        const { value } = event.target;
        onType(value);
        const address = webAddress(value);
        if (pasted.current && address) onPasted(value, address);
        pasted.current = false;
      }}
    />
  );
}

/**
 * The link to a product in the form of a wish. It can fill in the rest again: at once when another
 * one is pasted, or when asked. Everything stays editable, and nothing waits for it (US7).
 */
export function LinkField({
  draft: { form, change, read, isReading, status },
  error,
  isTold,
  onRead,
}: {
  draft: Draft;
  error: string | undefined;
  /** What came of reading the page stands over the form. */
  isTold: boolean;
  onRead: () => void;
}) {
  const { t } = useTranslation();
  // a guest has no links read for them (US8.4)
  const isGuest = useMe().data?.isGuest;
  const url = webAddress(form.url);
  const fill = (typed: string, address: string) => {
    if (isGuest) return;
    onRead();
    read(typed, address);
  };

  return (
    <div>
      <PastedLink
        label={t("item.url")}
        placeholder={t("common.optional")}
        required={false}
        error={error}
        value={form.url}
        onType={(value) => change({ url: value })}
        onPasted={fill}
      />
      {!isGuest && (
        <>
          {url && (
            <button
              type="button"
              className={`${softButton} mt-2 w-full`}
              disabled={isReading}
              onClick={() => fill(form.url, url)}
            >
              {t("item.fromLink.action")}
            </button>
          )}
          <p role="status" className="mt-1 text-small text-muted">
            {status && !isTold && t(status)}
          </p>
        </>
      )}
    </div>
  );
}
