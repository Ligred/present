import type { Gift } from "@present/contracts";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGifts } from "../../api/gifts.js";
import { usePeople } from "../../api/groups.js";
import { usePools } from "../../api/pools.js";
import { PoolRow, PoolsList } from "../pools/pools-list.js";
import { Screen } from "../shell/screen.js";
import { row } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Segments } from "../ui/segments.js";
import { Sheet } from "../ui/sheet.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { Rising } from "../ui/rising.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { Photo } from "../wishlists/photo.js";
import { GiftDetails } from "./gift-details.js";
import { GiftFor, isBought, isGiven, nameOf, soonestFirst, useGiftDay } from "./gift-words.js";
import { Overbooked } from "./giving.js";
import { ToPeople } from "./to-people.js";
import { WishGone } from "./wish-gone.js";

const route = getRouteApi("/app/gifting");

/** "My gifts": what the person is getting alone, together with others, and what is over (US4.3). */
export function GiftsScreen() {
  const { t } = useTranslation();
  const { tab = "mine" } = route.useSearch();
  const navigate = route.useNavigate();
  const tabs = (["mine", "together", "past"] as const).map((value) => ({
    value,
    label: t(`gifting.tabs.${value}`),
  }));

  return (
    <Screen title={t("gifting.title")} width="page">
      {/* in the address, so coming back from a pool leads to the pools */}
      <Segments
        label={t("gifting.title")}
        options={tabs}
        value={tab}
        onChange={(next) =>
          void navigate({ search: next === "mine" ? {} : { tab: next }, replace: true })
        }
      />
      {tab === "mine" && <MyGifts />}
      {tab === "together" && <PoolsList />}
      {tab === "past" && <PastGifts />}
    </Screen>
  );
}

/** What still has to be bought comes first, by the day it is needed on. */
function useMine(gifts: Gift[] | undefined) {
  const dayOf = useGiftDay();
  // the days come with the people, and the rows would change places when they do
  if (usePeople().isPending) return undefined;
  const mine = gifts?.filter((gift) => !isGiven(gift));
  return (
    mine && [
      ...soonestFirst(
        mine.filter((gift) => !isBought(gift)),
        dayOf,
      ),
      ...mine.filter(isBought),
    ]
  );
}

function MyGifts() {
  const { t } = useTranslation();
  const gifts = useGifts();
  const mine = useMine(gifts.data);
  const open = usePools().data?.filter((pool) => pool.status === "open").length ?? 0;
  const [gone, setGone] = useState(false);
  const list = useFocusAfterRemoval<HTMLUListElement>(mine?.length);

  return (
    <>
      <Failure error={gifts.error} onRetry={() => void gifts.refetch()} />
      {!mine && !gifts.error && <Loading shape="rowCards" />}
      {mine?.length === 0 && (
        <EmptyList title={t("gifting.empty")} body={t("gifting.emptyHint")}>
          <ToPeople />
          {/* someone may have invited them, and nothing else says so */}
          {open > 0 && (
            <Link
              to="/gifting"
              search={{ tab: "together" }}
              className="flex min-h-11 items-center justify-center font-bold underline underline-offset-4"
            >
              {t("gifting.openPools", { count: open })}
            </Link>
          )}
        </EmptyList>
      )}
      <WishGone shown={gone} />
      <Rising ref={list} tabIndex={-1} className="row-cards outline-none">
        {mine?.map((gift) => (
          <li key={gift.itemId}>
            <GiftRow gift={gift} onGone={setGone} />
          </li>
        ))}
      </Rising>
    </>
  );
}

/** Pools that are over, and gifts that were bought and have gone from their list. */
function PastGifts() {
  const { t } = useTranslation();
  const gifts = useGifts();
  const pools = usePools();
  const [gone, setGone] = useState(false);
  const given = gifts.data?.filter(isGiven) ?? [];
  const over = pools.data?.filter((pool) => pool.status !== "open") ?? [];
  const list = useFocusAfterRemoval<HTMLUListElement>(gifts.data && given.length);
  const isEmpty = gifts.data && pools.data && given.length + over.length === 0;

  return (
    <>
      <Failure error={gifts.error} onRetry={() => void gifts.refetch()} />
      <Failure error={pools.error} onRetry={() => void pools.refetch()} />
      {(gifts.isPending || pools.isPending) && <Loading shape="rowCards" />}
      {isEmpty && <EmptyList title={t("gifting.nonePast")} body={t("gifting.nonePastHint")} />}
      <WishGone shown={gone} />
      <Rising ref={list} tabIndex={-1} className="row-cards outline-none">
        {given.map((gift) => (
          <li key={gift.itemId}>
            <GiftRow gift={gift} onGone={setGone} />
          </li>
        ))}
        {over.map((pool) => (
          <li key={pool.id}>
            <PoolRow pool={pool} />
          </li>
        ))}
      </Rising>
    </>
  );
}

function GiftRow({ gift, onGone }: { gift: Gift; onGone: (gone: boolean) => void }) {
  const { t } = useTranslation();
  const listed = gift.state === "listed";

  return (
    <>
      <Sheet
        className={`${row} w-full text-left`}
        title={gift.title}
        trigger={
          <>
            <Photo
              url={listed ? gift.imageUrl : null}
              className="size-14 shrink-0 rounded-button"
            />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-bold break-words">{gift.title}</span>
              <GiftWords gift={gift} />
            </span>
            <span
              className={`rounded-pill bg-soft px-3 py-1 text-small font-bold ${isBought(gift) ? "text-ok-text" : ""}`}
            >
              {t(`claim.status.${gift.claim.status}`)}
            </span>
          </>
        }
      >
        {(close) => <GiftDetails gift={gift} onGone={onGone} close={close} />}
      </Sheet>
      {listed && (
        <Overbooked claim={gift.claim} wanted={gift.wanted} owner={gift.owner.displayName} />
      )}
    </>
  );
}

/** Who it is for, how many of how many, and what became of the wish. */
function GiftWords({ gift }: { gift: Gift }) {
  const { t } = useTranslation();
  const words = [
    gift.state === "listed" &&
      (gift.wanted > 1 || gift.claim.quantity > 1) &&
      t("gifting.pieces", { mine: gift.claim.quantity, count: gift.wanted }),
    gift.state !== "listed" &&
      gift.claim.quantity > 1 &&
      t("item.pieces", { count: gift.claim.quantity }),
    gift.state !== "listed" && t(`gifting.${gift.state}`),
  ].filter(Boolean);

  return (
    <span className="line-clamp-3 text-small break-words text-muted">
      <GiftFor gift={gift} />
      {nameOf(gift) !== undefined && words.length > 0 && ", "}
      {words.join(", ")}
    </span>
  );
}
