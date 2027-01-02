import type { Gift } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { nextBirthday } from "../groups/birthday.js";
import { useDayWords } from "../groups/person-line.js";
import { useToday } from "../shell/use-today.js";

export const isBought = ({ claim }: Gift) => claim.status === "bought";

/** Bought, and its owner took it off the list: most likely they have it already. */
export const isGiven = (gift: Gift) => gift.state === "removed" && isBought(gift);

export const nameOf = (gift: Gift) =>
  gift.state === "closed" ? undefined : gift.owner?.displayName;

/** With so many days left or fewer, what is not bought yet has to be. */
const hurryDays = 7;
/** Later than any birthday: for a gift without a day. */
const noDay = 400;

/**
 * When a gift is needed: on the next birthday of whom it is for. Undefined for a person who gave
 * none or is not a connection, and for what was given already.
 */
export function useGiftDay() {
  const people = usePeople({ retryOnMount: false }).data;
  const today = useToday();

  return (gift: Gift) => {
    if (gift.state === "closed" || isGiven(gift)) return undefined;
    const { owner } = gift;
    const birthday = people?.find((person) => person.userId === owner?.userId)?.birthday;
    return birthday ? nextBirthday(birthday, today) : undefined;
  };
}

// nobody should hurry for what is not wished for any more
const daysTo = (gift: Gift, dayOf: ReturnType<typeof useGiftDay>) =>
  (gift.state === "listed" ? dayOf(gift)?.days : undefined) ?? noDay;

/** What is needed first comes first; the rest stays in the order it came in. */
export const soonestFirst = (gifts: Gift[], dayOf: ReturnType<typeof useGiftDay>) =>
  gifts.toSorted((a, b) => daysTo(a, dayOf) - daysTo(b, dayOf));

/** "by 8 March", or nothing at all. */
export function GiftDay({ gift, before = "" }: { gift: Gift; before?: string }) {
  const { t } = useTranslation();
  const date = useDayWords();
  const day = useGiftDay()(gift);
  if (!day) return null;
  const isHot = gift.state === "listed" && !isBought(gift) && day.days <= hurryDays;

  return (
    <>
      {before}
      <span className={isHot ? "font-bold text-hot" : ""}>
        {t("gifting.by", { date: date(day.date) })}
      </span>
    </>
  );
}

/** Whom it is for, and by when. */
export function GiftFor({ gift }: { gift: Gift }) {
  const { t } = useTranslation();
  const name = nameOf(gift);

  return (
    name !== undefined && (
      <>
        {t("gifting.for", { name })}
        <GiftDay gift={gift} before=", " />
      </>
    )
  );
}
