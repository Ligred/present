import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useMe } from "../../api/me.js";
import { usePreviewLink } from "../../api/wishlists.js";
import { Field } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { fillIn, nothingFilled, webAddress, type ItemForm } from "./item-values.js";

/**
 * The link to a product, which can fill in the rest: at once when it is pasted, or when asked.
 * Everything stays editable, and the form can be sent without waiting (US7).
 */
export function LinkField({
  form,
  error,
  onChange,
  onFilled,
}: {
  form: ItemForm;
  error: string | undefined;
  onChange: (update: (form: ItemForm) => ItemForm) => void;
  onFilled: (form: ItemForm) => void;
}) {
  const { t } = useTranslation();
  const isGuest = useMe().data?.isGuest;
  const { reading, status, read } = useFilling(form, onChange, onFilled);
  const pasted = useRef(false);
  const url = webAddress(form.url);

  return (
    <div>
      <Field
        label={t("item.url")}
        inputMode="url"
        placeholder={t("common.optional")}
        required={false}
        error={error}
        value={form.url}
        onPaste={() => {
          pasted.current = true;
        }}
        onChange={(event) => {
          const { value } = event.target;
          onChange((current) => ({ ...current, url: value }));
          const address = webAddress(value);
          if (pasted.current && address && !isGuest) read(value, address);
          pasted.current = false;
        }}
      />
      {isGuest ? (
        <p className="mt-1 text-small text-muted">{t("item.fromLink.account")}</p>
      ) : (
        <>
          {url && (
            <button
              type="button"
              className={`${softButton} mt-2 w-full`}
              disabled={reading}
              onClick={() => read(form.url, url)}
            >
              {t("item.fromLink.action")}
            </button>
          )}
          <p role="status" className="mt-1 text-small text-muted">
            {status && t(status)}
          </p>
        </>
      )}
    </div>
  );
}

function useFilling(
  form: ItemForm,
  onChange: (update: (form: ItemForm) => ItemForm) => void,
  onFilled: (form: ItemForm) => void,
) {
  const page = usePreviewLink();
  // the answer comes later, to the form as it is by then
  const latest = useRef(form);
  latest.current = form;
  const before = useRef(nothingFilled);

  const read = (typed: string, address: string) =>
    page.mutate(address, {
      onSuccess: (answer) => {
        // another link was typed meanwhile, and this is not what it leads to
        if (latest.current.url !== typed) return page.reset();
        const { form: filled, said } = fillIn(latest.current, before.current, answer);
        before.current = said;
        onChange(() => filled);
        onFilled(filled);
      },
    });
  return { read, reading: page.isPending, status: statusOf(page) };
}

function statusOf({ isPending, isSuccess, error }: ReturnType<typeof usePreviewLink>) {
  if (isPending) return "item.fromLink.reading" as const;
  if (isSuccess) return "item.fromLink.done" as const;
  if (error instanceof ApiError && error.status === 429) return "errors.tooMany" as const;
  return error ? ("item.fromLink.failed" as const) : undefined;
}
