import { maxPriceMinor, titleMaxLength, type Item, type PersonCard } from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useStartPool } from "../../api/pools.js";
import { Field, someText } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Currency } from "../ui/currency.js";
import { RowWords } from "../ui/row-words.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { Sheet } from "../ui/sheet.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";
import { typedPrice } from "../wishlists/money.js";
import { Photo } from "../wishlists/photo.js";
import { AmountField, useAmount } from "./amount-field.js";
import { PeopleField, shownAmong } from "../ui/people-choice.js";
import { Select } from "../ui/select.js";
import { hintFor, usePoolCandidates } from "./pool-people.js";

type Wish = Pick<Item, "id" | "title" | "imageUrl" | "price" | "quantity">;

/** An event of the recipient: its group is the pool's, and its people are who is asked. */
export interface PoolEvent {
  id: string;
  groupId: string | null;
  people: string[];
}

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
  const name = t("pool.startFree");

  return (
    <Sheet trigger={name} className={softButton} title={name}>
      {() => <StartFreePool recipient={recipient} />}
    </Sheet>
  );
}

const StartFreePool = ({ recipient }: { recipient: PersonCard }) => (
  <StartPoolForm recipient={recipient} start={useStartPool()} />
);

/** In which group, and whom of it. */
function useChoice(recipientId: string, itemId: string | undefined, event: PoolEvent | undefined) {
  const { within, error, retry } = usePoolCandidates({ recipientId, itemId });
  const { groups, groupId: picked, setGroup } = useGroup(recipientId, within);
  const groupId = event ? event.groupId : picked;
  const candidates = within(groupId)?.filter(
    (person) => !event || event.people.includes(person.userId),
  );
  const [ticked, onChange] = useState<string[]>([]);
  const chosen = shownAmong(ticked, candidates);
  return {
    groups,
    groupId,
    setGroup,
    choice: { candidates, groupId, error, retry, chosen, onChange },
  };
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

const hintInEvent = (isWish: boolean) => (isWish ? "event.onlyReaders" : "event.onlyHere");

/** What it is for, how much is needed and who is asked; then the pool opens. */
export function StartPoolForm({
  recipient,
  wish,
  event,
  start,
}: {
  recipient: PersonCard;
  wish?: Wish;
  event?: PoolEvent | undefined;
  start: ReturnType<typeof useStartPool>;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [title, setTitle] = useState("");
  // a pool takes the whole wish, however many are asked for
  const price = wish?.price && { ...wish.price, minor: wish.price.minor * wish.quantity };
  const usable = price && price.minor <= maxPriceMinor ? price : null;
  const [currency, setCurrency] = useState(price?.currency ?? "UAH");
  useUnsavedFields([title, currency]);
  const amount = useAmount(typedPrice(usable), currency);
  const { groups, groupId, setGroup, choice } = useChoice(recipient.userId, wish?.id, event);
  const { candidates, chosen: people } = choice;
  const send = (minor: number) => {
    const subject = wish ? { itemId: wish.id } : { recipientId: recipient.userId, title };
    const eventId = event?.id ?? null;
    start.mutate({ ...subject, target: { minor, currency }, groupId, eventId, people });
  };

  return (
    <form
      id={formId}
      className="space-y-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        amount.submit(send);
      }}
    >
      {wish ? (
        <div className="flex items-center gap-3 rounded-button bg-soft p-2.5">
          <Photo url={wish.imageUrl} className="size-14 shrink-0 rounded-button" />
          <RowWords label={wish.title} hint={t("gifting.for", { name: recipient.displayName })} />
        </div>
      ) : (
        <Field
          label={t("pool.what")}
          placeholder={t("pool.whatHint")}
          pattern={someText}
          maxLength={titleMaxLength}
          value={title}
          onChange={({ target }) => setTitle(target.value)}
        />
      )}
      <AmountField amount={amount} label={t("pool.target")} />
      <Currency value={currency} onChange={setCurrency} />
      {!event && (
        <Select label={t("pool.group")} value={groupId ?? ""} onChange={setGroup}>
          {groups.map((each) => (
            <option key={each.id} value={each.id}>
              {each.emoji} {each.name}
            </option>
          ))}
          <option value="">{t("pool.noGroup")}</option>
        </Select>
      )}
      <PeopleField
        {...choice}
        hint={t(event ? hintInEvent(wish !== undefined) : hintFor(wish !== undefined, groupId))}
        nobody={t(event ? "event.nobodyHere" : groupId ? "pool.nobodyInGroup" : "pool.nobody")}
      />
      <p className="rounded-button bg-soft p-4 break-words">
        {t("pool.secret", { name: recipient.displayName })}
      </p>
      <SheetFooter
        form={formId}
        submit={t("pool.start")}
        disabled={start.isPending || people.length === 0}
        error={start.error}
      >
        {!!candidates?.length && people.length === 0 && (
          <p className="mt-2 text-center text-small text-muted">{t("pool.tickSomeone")}</p>
        )}
      </SheetFooter>
    </form>
  );
}
