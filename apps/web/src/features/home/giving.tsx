import type { Gift, PoolSummary } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GiftDetails, isGiven, nameOf } from "../gifting/gifts-screen.js";
import { WishGone } from "../gifting/wish-gone.js";
import { usePoolMoney } from "../pools/pool-progress.js";
import { Section } from "../ui/section.js";
import { Sheet } from "../ui/sheet.js";
import { Photo } from "../wishlists/photo.js";

const shown = 6;
const card = "block w-full min-w-0 text-left";

/** What the person is giving, alone and with others: what still has to be bought comes first. */
export function Giving({ gifts, pools }: { gifts: Gift[]; pools: PoolSummary[] }) {
  const { t } = useTranslation();
  const [gone, setGone] = useState(false);
  const own = gifts.filter((gift) => !isGiven(gift));
  const open = pools.filter((pool) => pool.status === "open");
  if (own.length + open.length === 0 && !gone) return null;

  const cards = [
    ...own.filter((gift) => gift.claim.status === "reserved"),
    ...open,
    ...own.filter((gift) => gift.claim.status === "bought"),
  ].slice(0, shown);

  return (
    <Section
      id="giving"
      title={t("home.giving")}
      all={{ to: "/gifting", label: t("home.allGifts") }}
    >
      <WishGone shown={gone} />
      <ul className="grid grid-cols-3 gap-2.5 md:grid-cols-6">
        {cards.map((each) => (
          <li key={"itemId" in each ? each.itemId : each.id} className="min-w-0">
            {"itemId" in each ? (
              <GiftCard gift={each} onGone={setGone} />
            ) : (
              <PoolCard pool={each} />
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Opens the gift here, so marking it bought takes two presses. */
function GiftCard({ gift, onGone }: { gift: Gift; onGone: (gone: boolean) => void }) {
  const { t } = useTranslation();
  const { status } = gift.claim;

  return (
    <Sheet
      className={card}
      title={gift.title}
      trigger={
        <CardFace
          url={gift.state === "listed" ? gift.imageUrl : null}
          title={gift.title}
          person={nameOf(gift)}
          words={t(`home.gift.${status}`)}
          done={status === "bought"}
        />
      }
    >
      {() => <GiftDetails gift={gift} onGone={onGone} />}
    </Sheet>
  );
}

function PoolCard({ pool }: { pool: PoolSummary }) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const words = `${money(pool.pledgedMinor)} / ${money(pool.target.minor)}`;

  return (
    <Link to="/pools/$poolId" params={{ poolId: pool.id }} className={card}>
      <CardFace
        url={pool.imageUrl}
        title={pool.title}
        person={pool.recipient?.displayName}
        words={`${t("home.together")}: ${words}`}
        done={false}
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
  words: string;
  done: boolean;
}) {
  return (
    <>
      <Photo url={url} className="mb-2 h-28 w-full rounded-photo" />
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
