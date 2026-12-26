import {
  maxQuantity,
  noteMaxLength,
  titleMaxLength,
  type CreateItem,
  type OwnWishlistSummary,
} from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, fieldClass, primaryButton, someText, TextArea } from "../auth/field.js";
import { Choice } from "../ui/choice.js";
import { useAudienceWords } from "./audience-words.js";
import {
  photoAddress,
  toItem,
  wanted,
  type FaultyField,
  type ItemForm as Form,
} from "./item-values.js";
import { Photo } from "./photo.js";

const currencies = ["UAH", "USD", "EUR", "PLN"];

export function ItemForm({
  initial,
  lists,
  listId,
  submit,
  busy,
  onSubmit,
}: {
  initial: Form;
  /** The person's lists, to choose where the item goes and to see who reads it there. */
  lists: OwnWishlistSummary[];
  listId: string | undefined;
  submit: string;
  busy: boolean;
  onSubmit: (item: CreateItem, listId: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(initial);
  const [target, setTarget] = useState(listId);
  // loaded when the field is left, not for every letter typed into it
  const [preview, setPreview] = useState(() => photoAddress(initial.imageUrl));
  const [faults, setFaults] = useState<FaultyField[]>([]);
  const field = (name: keyof Form) => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
  });
  const fault = (name: FaultyField) =>
    faults.includes(name) ? t(`item.faults.${name}`) : undefined;

  return (
    <form
      className="mb-2 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = toItem(form);
        setFaults("faults" in result ? result.faults : []);
        if ("item" in result) onSubmit(result.item, target ?? lists[0]?.id);
      }}
    >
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
        label={t("item.url")}
        inputMode="url"
        placeholder={t("common.optional")}
        required={false}
        error={fault("url")}
        {...field("url")}
      />
      <Field
        label={t("item.imageUrl")}
        inputMode="url"
        placeholder={t("common.optional")}
        required={false}
        error={fault("imageUrl")}
        onBlur={() => setPreview(photoAddress(form.imageUrl))}
        {...field("imageUrl")}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <Field
          label={t("item.price")}
          inputMode="decimal"
          placeholder={t("common.optional")}
          required={false}
          error={fault("price")}
          {...field("price")}
        />
        <Currency value={form.currency} onChange={(currency) => setForm({ ...form, currency })} />
      </div>
      <Field
        label={t("item.quantity")}
        type="number"
        min={1}
        max={maxQuantity}
        {...field("quantity")}
      />
      <TextArea
        label={t("item.note")}
        maxLength={noteMaxLength}
        placeholder={t("item.noteHint")}
        {...field("note")}
      />
      <Choice
        legend={t("item.priority")}
        name="priority"
        options={wanted.map((value) => ({
          value,
          label: t(`item.wants.${value}`),
        }))}
        value={form.priority}
        onChange={(priority) => setForm({ ...form, priority })}
      />
      <button type="submit" className={primaryButton} disabled={busy}>
        {submit}
      </button>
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

function Currency({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  // an item can have come with a currency the form does not offer
  const offered = currencies.includes(value) ? currencies : [...currencies, value];

  return (
    <label className="block">
      <span className="mb-1 block text-small font-bold">{t("item.currency")}</span>
      <select
        className={fieldClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {offered.map((code) => (
          <option key={code}>{code}</option>
        ))}
      </select>
    </label>
  );
}
