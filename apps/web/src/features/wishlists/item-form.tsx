import {
  maxQuantity,
  noteMaxLength,
  titleMaxLength,
  type CreateItem,
  type OwnWishlistSummary,
} from "@present/contracts";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field, labelClass, someText, TextArea } from "../auth/field.js";
import { Banner } from "../ui/banner.js";
import { Choice } from "../ui/choice.js";
import { Currency } from "../ui/currency.js";
import { PickField } from "../ui/pick-field.js";
import { Segments } from "../ui/segments.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { Stepper } from "../ui/stepper.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { useAudienceWords } from "./audience-words.js";
import { toItem, wanted, type FaultyField, type ItemForm as Form } from "./item-values.js";
import { listToOffer } from "./last-list.js";
import { LinkField } from "./link-field.js";
import { Photo } from "./photo.js";
import type { Draft } from "./use-draft.js";

/** All there is to a wish. On a wide screen the photo stands beside the fields. */
export function ItemForm({
  draft,
  lists,
  listId,
  last,
  isUnread = false,
  startsWithName = false,
  note,
  submit,
  busy,
  error,
  onSubmit,
}: {
  draft: Draft;
  /** The person's lists, to choose where the item goes and to see who reads it there. */
  lists: OwnWishlistSummary[];
  listId: string | undefined;
  /** The list that the last wish went to, offered when there is no `listId`. */
  last?: string | undefined;
  /** It opens because the page of the shop could not be read. */
  isUnread?: boolean;
  /** For who asked to write by hand, so that it takes no other press. */
  startsWithName?: boolean;
  /** What to know before filling it in. */
  note?: ReactNode;
  submit: string;
  busy: boolean;
  /** Why it could not be saved. */
  error: Error | null;
  onSubmit: (item: CreateItem, listId: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const { form, change } = draft;
  const [chosen, setChosen] = useState(listId);
  const target = chosen ?? listToOffer(lists, last)?.id;
  const [warns, setWarns] = useState(isUnread);
  const [faults, setFaults] = useState<FaultyField[]>([]);
  useUnsavedFields(target);
  const field = (name: "title" | "imageUrl" | "price" | "note") => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) => change({ [name]: event.target.value }),
  });
  const fault = (name: FaultyField) =>
    faults.includes(name) ? t(`item.faults.${name}`) : undefined;

  return (
    <form
      id={formId}
      className="grid grid-cols-1 gap-4 lg:grid-cols-[18.75rem_minmax(0,1fr)] lg:gap-x-6"
      onSubmit={(event) => {
        event.preventDefault();
        const result = toItem(form);
        setFaults("faults" in result ? result.faults : []);
        if ("item" in result) onSubmit(result.item, target);
      }}
    >
      <div className="space-y-3 empty:hidden lg:col-span-2">
        {warns && draft.status && (
          <Banner tone="warning" icon="warning" role="alert">
            {t(draft.status)}
          </Banner>
        )}
        {note}
      </div>
      {/* always there, so the form does not move under a finger when a photo appears */}
      <Photo
        url={draft.photo}
        empty={t("item.noPhoto")}
        className="h-42.5 rounded-photo lg:sticky lg:top-0 lg:h-100 lg:self-start"
      />
      <div className="min-w-0 space-y-4">
        <ListField lists={lists} value={target} last={last} onChange={setChosen} />
        <Field
          label={t("item.title")}
          pattern={someText}
          maxLength={titleMaxLength}
          autoFocus={startsWithName}
          {...field("title")}
        />
        <LinkField
          draft={draft}
          error={fault("url")}
          isTold={warns}
          onRead={() => setWarns(false)}
        />
        <Field
          label={t("item.imageUrl")}
          inputMode="url"
          placeholder={t("common.optional")}
          required={false}
          error={fault("imageUrl")}
          onBlur={draft.showPhoto}
          {...field("imageUrl")}
        />
        <div className="grid grid-cols-[1fr_auto] items-start gap-3">
          <Field
            label={t("item.price")}
            inputMode="decimal"
            placeholder={t("common.optional")}
            required={false}
            error={fault("price")}
            {...field("price")}
          />
          <Stepper
            label={t("item.quantity")}
            value={Number(form.quantity)}
            max={maxQuantity}
            onChange={(quantity) => change({ quantity: String(quantity) })}
          />
        </div>
        <Currency value={form.currency} onChange={(currency) => change({ currency })} />
        <TextArea
          label={t("item.note")}
          maxLength={noteMaxLength}
          placeholder={t("item.noteHint")}
          {...field("note")}
        />
        <Priority value={form.priority} onChange={(priority) => change({ priority })} />
      </div>
      <SheetFooter form={formId} submit={submit} disabled={busy} error={error} />
    </form>
  );
}

function Priority({
  value,
  onChange,
}: {
  value: Form["priority"];
  onChange: (value: Form["priority"]) => void;
}) {
  const { t } = useTranslation();

  return (
    <Segments
      inForm
      label={t("item.priority")}
      options={wanted.map((each) => ({ value: each, label: t(`item.wants.${each}`) }))}
      value={value}
      onChange={onChange}
    />
  );
}

/** Which list, and who will see the wish there. */
function ListField({
  lists,
  value,
  last,
  onChange,
}: {
  lists: OwnWishlistSummary[];
  value: string | undefined;
  last: string | undefined;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const words = useAudienceWords();
  const chosen = lists.find((list) => list.id === value);
  if (!chosen) return null;
  // of a single list there is nothing to say but who sees it
  const isLast = (list: OwnWishlistSummary) => lists.length > 1 && list.id === last;
  const hint = (list: OwnWishlistSummary) =>
    [...(isLast(list) ? [t("item.lastList")] : []), words(list.audience)].join(" · ");

  return (
    <div>
      {lists.length > 1 ? (
        <PickField label={t("item.list")} value={chosen.title} empty={t("item.chooseList")}>
          <Choice
            legend={t("item.chooseList")}
            options={lists.map((list) => ({ value: list.id, label: list.title, hint: hint(list) }))}
            value={chosen.id}
            onChange={onChange}
          />
        </PickField>
      ) : (
        <p>
          <span className={labelClass}>{t("item.list")}</span>
          <span className="break-words">{chosen.title}</span>
        </p>
      )}
      <p role="status" className="mt-1 text-small break-words text-muted">
        {hint(chosen)}
      </p>
    </div>
  );
}
