import {
  maxQuantity,
  noteMaxLength,
  titleMaxLength,
  type CreateItem,
  type OwnWishlistSummary,
} from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, fieldClass, someText, TextArea } from "../auth/field.js";
import { Currency } from "../ui/currency.js";
import { Segments } from "../ui/segments.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { Stepper } from "../ui/stepper.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { useAudienceWords } from "./audience-words.js";
import {
  webAddress,
  toItem,
  wanted,
  type FaultyField,
  type ItemForm as Form,
} from "./item-values.js";
import { LinkField } from "./link-field.js";
import { Photo } from "./photo.js";

export function ItemForm({
  initial,
  lists,
  listId,
  submit,
  busy,
  error,
  onSubmit,
}: {
  initial: Form;
  /** The person's lists, to choose where the item goes and to see who reads it there. */
  lists: OwnWishlistSummary[];
  listId: string | undefined;
  submit: string;
  busy: boolean;
  /** Why it could not be saved. */
  error: Error | null;
  onSubmit: (item: CreateItem, listId: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [form, setForm] = useState(initial);
  const [target, setTarget] = useState(listId);
  // loaded when the field is left, not for every letter typed into it
  const [preview, setPreview] = useState(() => webAddress(initial.imageUrl));
  const [faults, setFaults] = useState<FaultyField[]>([]);
  useUnsavedFields([form, target]);
  const field = (name: keyof Form) => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
  });
  const fault = (name: FaultyField) =>
    faults.includes(name) ? t(`item.faults.${name}`) : undefined;

  return (
    <form
      id={formId}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = toItem(form);
        setFaults("faults" in result ? result.faults : []);
        if ("item" in result) onSubmit(result.item, target ?? lists[0]?.id);
      }}
    >
      <LinkField
        form={form}
        error={fault("url")}
        onChange={setForm}
        onFilled={(filled) => setPreview(webAddress(filled.imageUrl))}
      />
      {/* always there, so the form does not move under a finger when a photo appears */}
      <Photo url={preview} className="h-40 rounded-photo" />
      <ListSelect lists={lists} value={target ?? lists[0]?.id} onChange={setTarget} />
      <Field
        label={t("item.title")}
        pattern={someText}
        maxLength={titleMaxLength}
        {...field("title")}
      />
      <Field
        label={t("item.imageUrl")}
        inputMode="url"
        placeholder={t("common.optional")}
        required={false}
        error={fault("imageUrl")}
        onBlur={() => setPreview(webAddress(form.imageUrl))}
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
          onChange={(quantity) => setForm({ ...form, quantity: String(quantity) })}
        />
      </div>
      <Currency value={form.currency} onChange={(currency) => setForm({ ...form, currency })} />
      <TextArea
        label={t("item.note")}
        maxLength={noteMaxLength}
        placeholder={t("item.noteHint")}
        {...field("note")}
      />
      <Segments
        inForm
        label={t("item.priority")}
        options={wanted.map((value) => ({
          value,
          label: t(`item.wants.${value}`),
        }))}
        value={form.priority}
        onChange={(priority) => setForm({ ...form, priority })}
      />
      <SheetFooter form={formId} submit={submit} disabled={busy} error={error} />
    </form>
  );
}

function ListSelect({
  lists,
  value,
  onChange,
}: {
  lists: OwnWishlistSummary[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const words = useAudienceWords();
  const readers = useId();
  const chosen = lists.find((list) => list.id === value);
  if (!chosen) return null;

  return (
    <div>
      {lists.length > 1 ? (
        <label className="block">
          <span className="mb-1 block text-small font-bold">{t("item.list")}</span>
          <select
            className={fieldClass}
            value={value}
            aria-describedby={readers}
            onChange={(event) => onChange(event.target.value)}
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>
          <span className="mb-1 block text-small font-bold">{t("item.list")}</span>
          <span className="break-words">{chosen.title}</span>
        </p>
      )}
      <p id={readers} role="status" className="mt-1 text-small break-words text-muted">
        {words(chosen.audience)}
      </p>
    </div>
  );
}
