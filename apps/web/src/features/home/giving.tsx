import type { Gift, PoolSummary } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GiftDetails } from "../gifting/gift-details.js";
import {
  GiftDay,
  isBought,
  isGiven,
  nameOf,
  soonestFirst,
  useGiftDay,
} from "../gifting/gift-words.js";
import { WishGone } from "../gifting/wish-gone.js";
import { usePoolState } from "../pools/pool-progress.js";
import { Section } from "../ui/section.js";
import { Sheet } from "../ui/sheet.js";
import { Rising } from "../ui/rising.js";
import { Photo } from "../wishlists/photo.js";

const shown = 6;
const card = "block w-full min-w-0 text-left";

/** What the person is giving, alone and with others: first what has to be bought, and soonest. */
export function Giving({
  gifts,
  pools,
  isFresh,
}: {
  gifts: Gift[];
  pools: PoolSummary[];
  /** They have been read for this visit and are not what is remembered of the last one. */
  isFresh: boolean;
}) {
  const { t } = useTranslation();
  const [gone, setGone] = useState(false);
  const dayOf = useGiftDay();
  const own = gifts.filter((gift) => !isGiven(gift));
  const open = pools.filter((pool) => pool.status === "open");
  // one that is bought here stays in its place until the next visit, with its sheet open
  const boughtNow = () => new Set(own.filter(isBought).map((gift) => gift.itemId));
  const [before, setBefore] = useState(boughtNow);
  const [isSettled, setSettled] = useState(isFresh);
  if (isFresh && !isSettled) {
    setSettled(true);
    setBefore(boughtNow());
  }
  if (own.length + open.length === 0 && !gone) return null;

  const cards = [
    ...soonestFirst(
      own.filter((gift) => !before.has(gift.itemId)),
      dayOf,
    ),
    ...open,
    ...own.filter((gift) => before.has(gift.itemId)),
  ].slice(0, shown);

  return (
    <Section
      id="giving"
      title={t("home.giving")}
      all={{ to: "/gifting", label: t("home.allGifts") }}
    >
      <WishGone shown={gone} />
      <Rising className="grid grid-cols-3 gap-2.5">
        {cards.map((each) => (
          <li key={"itemId" in each ? each.itemId : each.id} className="min-w-0">
            {"itemId" in each ? (
              <GiftCard gift={each} onGone={setGone} />
            ) : (
              <PoolCard pool={each} />
            )}
          </li>
        ))}
      </Rising>
    </Section>
  );
}

/** Opens the gift here, so marking it bought takes two presses. */
function GiftCard({ gift, onGone }: { gift: Gift; onGone: (gone: boolean) => void }) {
  const { t } = useTranslation();
  const { status } = gift.claim;
  // nobody should go and buy what is not wished for any more
  const words = t(`home.gift.${gift.state === "removed" ? "removed" : status}`);

  return (
    <Sheet
      className={card}
      title={gift.title}
      trigger={
        <CardFace
          url={gift.state === "listed" ? gift.imageUrl : null}
          title={gift.title}
          person={nameOf(gift)}
          words={
            <>
              {words}
              <GiftDay gift={gift} before=", " />
            </>
          }
          done={isBought(gift)}
        />
      }
    >
      {(close) => <GiftDetails gift={gift} onGone={onGone} close={close} />}
    </Sheet>
  );
}

function PoolCard({ pool }: { pool: PoolSummary }) {
  const { t } = useTranslation();
  const { collected, words } = usePoolState(pool);

  return (
    <Link to="/pools/$poolId" params={{ poolId: pool.id }} className={card}>
      <CardFace
        url={pool.imageUrl}
        title={pool.title}
        person={pool.recipient?.displayName}
        words={`${t("home.together")}: ${words}`}
        done={collected}
      />
    </Link>
  );
}

/** Whom it is for and how it stands; what it is shows in the photo, and is said to who cannot see it. */
function CardFace({
  url,
  title,
  person,
  words,
  done,
}: {
  url: string | null;
  title: string;
  person: string | null | undefined;
  words: ReactNode;
  done: boolean;
}) {
  return (
    <>
      <Photo
        url={url}
        name={person ? title : undefined}
        className="mb-2 h-28 w-full rounded-photo"
      />
      <span className="sr-only">{person ? `${title}, ${person},` : `${title},`}</span>
      <span aria-hidden="true" className="line-clamp-2 text-small font-extrabold break-words">
        {person ?? title}
      </span>
      <span
        className={`line-clamp-3 text-small font-semibold break-words ${done ? "text-ok-text" : "text-muted"}`}
      >
        {words}
      </span>
    </>
  );
}
