import { maxPriceMinor, titleMaxLength, type Item, type PersonCard } from "@present/contracts";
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
import { hintFor, PoolPeople, shownAmong, usePoolCandidates } from "./pool-people.js";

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
      {() => <StartFreePool recipient={recipient} />}
    </Sheet>
  );
}

function StartFreePool({ recipient }: { recipient: PersonCard }) {
  return <StartPoolForm recipient={recipient} start={useStartPool()} />;
}

/** In which group, and whom of it. */
function useChoice(recipientId: string, itemId: string | undefined) {
  const { within, error, retry } = usePoolCandidates({ recipientId, itemId });
  const { groups, groupId, setGroup } = useGroup(recipientId, within);
  const candidates = within(groupId);
  const [ticked, onChange] = useState<string[]>([]);
  const chosen = shownAmong(ticked, candidates);
  return { groups, groupId, setGroup, choice: { candidates, error, retry, chosen, onChange } };
}

type Within = ReturnType<typeof usePoolCandidates>["within"];

/** Undefined until it is known, and empty when no group has someone to ask. */
function firstToAsk(groups: { id: string }[], within: Within) {
  if (!within(null)) return undefined;
  return groups.find((group) => within(group.id)?.length)?.id ?? "";
}

/** Settled once it is known, so reading people again does not change it under their hands. */
function useGroup(recipientId: string, within: Within) {
  const groups = usePoolRecipient(recipientId)?.groups ?? [];
  const [group, setGroup] = useState<string>();
  const first = firstToAsk(groups, within);
  if (group === undefined && first !== undefined) setGroup(first);
  return { groups, groupId: (group ?? groups[0]?.id) || null, setGroup };
}

/** What it is for, how much is needed and who is asked; then the pool opens. */
export function StartPoolForm({
  recipient,
  wish,
  start,
}: {
  recipient: PersonCard;
  wish?: Wish;
  start: ReturnType<typeof useStartPool>;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  // a pool takes the whole wish, however many are asked for
  const price = wish?.price && { ...wish.price, minor: wish.price.minor * wish.quantity };
  const usable = price && price.minor <= maxPriceMinor ? price : null;
  const [currency, setCurrency] = useState(price?.currency ?? "UAH");
  const amount = useAmount(typedPrice(usable), currency);
  const { groups, groupId, setGroup, choice } = useChoice(recipient.userId, wish?.id);
  const { candidates, chosen: people } = choice;
  const send = (minor: number) => {
    const subject = wish ? { itemId: wish.id } : { recipientId: recipient.userId, title };
    start.mutate({ ...subject, target: { minor, currency }, groupId, people });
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
        {...choice}
        hint={hintFor(wish !== undefined, groupId)}
        nobody={groupId ? "pool.nobodyInGroup" : "pool.nobody"}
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
      {!!candidates?.length && people.length === 0 && (
        <p className="text-center text-small text-muted">{t("pool.tickSomeone")}</p>
      )}
      <Failure error={start.error} />
    </form>
  );
}
