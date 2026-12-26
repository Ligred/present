import { titleMaxLength, type Item, type PersonCard } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useStartPool } from "../../api/pools.js";
import { Field, fieldClass, primaryButton, someText } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Currency } from "../ui/currency.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { typedPrice } from "../wishlists/money.js";
import { AmountField, useAmount } from "./amount-field.js";
import { PoolPeople, usePoolCandidates } from "./pool-people.js";

type Wish = Pick<Item, "id" | "price" | "quantity">;

/** The person in the caller's groups for whom they can start a pool; a guest cannot (US8.4). */
export function usePoolRecipient(userId: string) {
  const me = useMe();
  const people = usePeople();
  return me.data && !me.data.isGuest
    ? people.data?.find((person) => person.userId === userId)
    : undefined;
}

/** For something that is on no list (US5.1). */
export function StartPool({ recipient }: { recipient: PersonCard }) {
  const { t } = useTranslation();

  return (
    <Sheet trigger={t("pool.startFree")} className={softButton} title={t("pool.startFree")}>
      {() => <StartPoolForm recipient={recipient} />}
    </Sheet>
  );
}

/** What it is for, how much is needed and who is asked; then the pool opens. */
export function StartPoolForm({ recipient, wish }: { recipient: PersonCard; wish?: Wish }) {
  const { t } = useTranslation();
  const router = useRouter();
  const start = useStartPool();
  const groups = usePoolRecipient(recipient.userId)?.groups ?? [];
  const [title, setTitle] = useState("");
  // a pool takes the whole wish, however many are asked for
  const price = wish?.price && { ...wish.price, minor: wish.price.minor * wish.quantity };
  const [currency, setCurrency] = useState(price?.currency ?? "UAH");
  const amount = useAmount(typedPrice(price ?? null), currency);
  const [group, setGroup] = useState<string>();
  const groupId = (group ?? groups[0]?.id) || null;
  const candidates = usePoolCandidates({
    recipientId: recipient.userId,
    itemId: wish?.id,
    groupId,
  });
  const [chosen, setChosen] = useState<string[]>([]);
  // only who is on the screen is asked: another group shows other people
  const people = (candidates.data ?? [])
    .map((person) => person.userId)
    .filter((id) => chosen.includes(id));
  const send = (minor: number) => {
    const subject = wish ? { itemId: wish.id } : { recipientId: recipient.userId, title };
    start.mutate(
      { ...subject, target: { minor, currency }, groupId, people },
      {
        onSuccess: ({ id }) =>
          void router.navigate({ to: "/pools/$poolId", params: { poolId: id } }),
      },
    );
  };

  return (
    <form
      className="mb-2 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        amount.submit(send);
      }}
    >
      {!wish && (
        <Field
          label={t("pool.what")}
          placeholder={t("pool.whatHint")}
          pattern={someText}
          maxLength={titleMaxLength}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      )}
      <div className="grid grid-cols-2 items-start gap-3">
        <AmountField amount={amount} label={t("pool.target")} />
        <Currency value={currency} onChange={setCurrency} />
      </div>
      <label className="block">
        <span className="mb-1 block text-small font-bold">{t("pool.group")}</span>
        <select
          className={fieldClass}
          value={groupId ?? ""}
          onChange={(event) => setGroup(event.target.value)}
        >
          {groups.map((each) => (
            <option key={each.id} value={each.id}>
              {each.emoji} {each.name}
            </option>
          ))}
          <option value="">{t("pool.noGroup")}</option>
        </select>
      </label>
      <PoolPeople
        candidates={candidates}
        hint={t(wish ? "pool.onlyReaders" : "pool.onlyYours")}
        chosen={people}
        onChange={setChosen}
      />
      <p className="rounded-button bg-soft p-4 break-words">
        {t("pool.secret", { name: recipient.displayName })}
      </p>
      <button
        type="submit"
        className={primaryButton}
        disabled={start.isPending || people.length === 0}
      >
        {t("pool.start")}
      </button>
      <Failure error={start.error} />
    </form>
  );
}
