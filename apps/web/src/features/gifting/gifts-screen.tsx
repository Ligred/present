import type { Gift } from "@present/contracts";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useClaim, useGifts } from "../../api/gifts.js";
import { usePools } from "../../api/pools.js";
import { PoolRow, PoolsList } from "../pools/pools-list.js";
import { Screen } from "../shell/screen.js";
import { linkButton, row } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Segments } from "../ui/segments.js";
import { Sheet } from "../ui/sheet.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { Rising } from "../ui/rising.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { ItemFacts } from "../wishlists/item-details.js";
import { Photo } from "../wishlists/photo.js";
import { ClaimDone, sayReleased } from "./claim-done.js";
import { WishGone } from "./wish-gone.js";
import { BoughtButton, MyClaim, Overbooked } from "./giving.js";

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

/** Bought, and its owner took it off the list: most likely they have it already. */
export const isGiven = ({ state, claim }: Gift) => state === "removed" && claim.status === "bought";

function MyGifts() {
  const { t } = useTranslation();
  const gifts = useGifts();
  const mine = gifts.data?.filter((gift) => !isGiven(gift));
  const open = usePools().data?.filter((pool) => pool.status === "open").length ?? 0;
  const [gone, setGone] = useState(false);
  const list = useFocusAfterRemoval<HTMLUListElement>(mine?.length);

  return (
    <>
      <Failure error={gifts.error} onRetry={() => void gifts.refetch()} />
      {gifts.isPending && <Loading shape="rowCards" />}
      {mine?.length === 0 && (
        <EmptyList title={t("gifting.empty")} body={t("gifting.emptyHint")}>
          <Link to="/people" className={linkButton}>
            {t("gifting.toPeople")}
          </Link>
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

export const nameOf = (gift: Gift) =>
  gift.state === "closed" ? undefined : gift.owner?.displayName;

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
              className={`rounded-pill bg-soft px-3 py-1 text-small font-bold ${gift.claim.status === "bought" ? "text-ok-text" : ""}`}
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
  const name = nameOf(gift);
  const words = [
    name !== undefined && t("gifting.for", { name }),
    gift.state === "listed" &&
      (gift.wanted > 1 || gift.claim.quantity > 1) &&
      t("gifting.pieces", { mine: gift.claim.quantity, count: gift.wanted }),
    gift.state !== "listed" &&
      gift.claim.quantity > 1 &&
      t("item.pieces", { count: gift.claim.quantity }),
    gift.state !== "listed" && t(`gifting.${gift.state}`),
  ].filter(Boolean);

  return (
    <span className="line-clamp-3 text-small break-words text-muted">{words.join(" · ")}</span>
  );
}

export function GiftDetails({
  gift,
  onGone,
  close,
}: {
  gift: Gift;
  onGone: (gone: boolean) => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const { change, done, ...actions } = useClaim(gift.itemId, gift.claim, onGone, () => {
    close();
    sayReleased(gift.claim, gift.state !== "removed");
  });

  return (
    <>
      <Failure error={change.error} />
      <ClaimDone done={done} />
      {gift.state === "listed" ? (
        <>
          <ItemFacts item={gift} />
          <Link
            to="/lists/$listId"
            params={{ listId: gift.list.id }}
            className="mb-3 flex min-h-11 items-center font-bold wrap-anywhere underline underline-offset-4"
          >
            {t("gifting.toList", { title: gift.list.title })}
          </Link>
          <MyClaim
            {...actions}
            wanted={gift.wanted}
            max={gift.claim.quantity + gift.left}
            owner={gift.owner.displayName}
          />
        </>
      ) : (
        <>
          <p className="mb-4 text-muted">{t(`gifting.${gift.state}Hint`)}</p>
          {actions.claim.status === "bought" && (
            <p className="mb-4 font-bold text-ok-text">{t("claim.bought")}</p>
          )}
          {gift.state === "removed" && <BoughtButton {...actions} />}
          <Confirm
            trigger={t("gifting.forget")}
            title={t(`gifting.forgetQuestion.${gift.state}`, { title: gift.title })}
            body={gift.state === "closed" ? t("gifting.forgetQuestion.becomesFree") : undefined}
            action={t("gifting.forget")}
            onConfirm={() => actions.save(null)}
          />
        </>
      )}
    </>
  );
}
