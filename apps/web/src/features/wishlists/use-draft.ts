import type { LinkPreview } from "@present/contracts";
import { useRef, useState } from "react";
import { ApiError } from "../../api/client.js";
import { usePreviewLink } from "../../api/wishlists.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import {
  fillIn,
  isSame,
  nothingFilled,
  nothingSaid,
  webAddress,
  type ItemForm,
} from "./item-values.js";

/**
 * A wish while it is being written. What a person types and what the page of a shop says come
 * together here, in whatever order, so that every step of the form shows the same.
 */
export function useDraft(initial: ItemForm) {
  const [form, setForm] = useState(initial);
  // loaded when the field is left, not for every letter typed into it
  const [photo, setPhoto] = useState(() => webAddress(initial.imageUrl));
  useUnsavedFields(form);
  const page = usePreviewLink();
  // the answer comes later, to the form as it is by then
  const latest = useRef(form);
  latest.current = form;
  const before = useRef({ said: nothingFilled, address: "" });
  const [isNew, setIsNew] = useState(false);

  const take = (address: string, answer: LinkPreview) => {
    const { form: filled, said } = fillIn(latest.current, before.current.said, answer);
    before.current = { said, address };
    setIsNew(!isSame(filled, latest.current));
    setForm(filled);
    setPhoto(webAddress(filled.imageUrl));
  };
  /** Fills in from a page; `onRead` hears whether it could be read. */
  const read = (typed: string, address: string, onRead?: (isRead: boolean) => void) =>
    page.mutate(address, {
      onSuccess: (answer) => {
        // another link was typed meanwhile, and this is not what it leads to
        if (latest.current.url !== typed) return page.reset();
        take(address, answer);
        onRead?.(true);
      },
      onError: () => {
        // what the page before this one said is not about the new link
        const isOther = before.current.address !== address;
        if (latest.current.url === typed && isOther) take(address, nothingSaid);
        onRead?.(false);
      },
    });

  return {
    form,
    change: (values: Partial<ItemForm>) => setForm((current) => ({ ...current, ...values })),
    photo,
    showPhoto: () => setPhoto(webAddress(form.imageUrl)),
    read,
    isReading: page.isPending,
    status: statusOf(page, isNew),
  };
}

export type Draft = ReturnType<typeof useDraft>;

function statusOf(
  { isPending, isSuccess, error }: ReturnType<typeof usePreviewLink>,
  isNew: boolean,
) {
  if (isPending) return "item.fromLink.reading" as const;
  if (isSuccess) return isNew ? ("item.fromLink.done" as const) : ("item.fromLink.same" as const);
  if (error instanceof ApiError && error.status === 429) return "errors.tooMany" as const;
  return error ? ("item.fromLink.failed" as const) : undefined;
}
