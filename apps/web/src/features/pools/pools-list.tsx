import type { PoolSummary } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { usePools } from "../../api/pools.js";
import { ToPeople } from "../gifting/to-people.js";
import { row } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { Photo } from "../wishlists/photo.js";
import { usePoolMoney, usePoolState } from "./pool-progress.js";

/** What the person is buying together with others now; the finished pools are in the past. */
export function PoolsList() {
  const { t } = useTranslation();
  const pools = usePools();
  const open = pools.data?.filter((pool) => pool.status === "open");
  const me = useMe();

  return (
    <>
      <Failure error={pools.error} onRetry={() => void pools.refetch()} />
      {pools.isPending && <Loading shape="rowCards" />}
      {open?.length === 0 && (
        <EmptyList
          title={t("pool.none")}
          body={t(me.data?.isGuest ? "pool.noneGuest" : "pool.noneHint")}
        >
          <ToPeople />
        </EmptyList>
      )}
      <Rising className="row-cards">
        {open?.map((pool) => (
          <li key={pool.id}>
            <PoolRow pool={pool} />
          </li>
        ))}
      </Rising>
    </>
  );
}

export function PoolRow({ pool }: { pool: PoolSummary }) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const { collected, words: sums } = usePoolState(pool);
  const isOpen = pool.status === "open";
  const isGood = isOpen ? collected : pool.status === "bought";
  const words = [
    pool.recipient && t("gifting.for", { name: pool.recipient.displayName }),
    pool.organizing
      ? t("pool.organizing")
      : pool.organizer && t("pool.organizedBy", { name: pool.organizer.displayName }),
    pool.myPledgeMinor !== null && t("pool.yours", { amount: money(pool.myPledgeMinor) }),
    pool.myPledgeMinor === null && pool.status === "open" && t("pool.notYet"),
  ].filter(Boolean);

  return (
    <Link to="/pools/$poolId" params={{ poolId: pool.id }} className={row}>
      <Photo url={pool.imageUrl} className="size-14 shrink-0 rounded-button" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold break-words">{pool.title}</span>
        <span className="line-clamp-3 text-small break-words text-muted">{words.join(", ")}</span>
        <span
          className={`mt-1 inline-block rounded-pill bg-soft px-3 py-1 text-small font-bold ${isGood ? "text-ok-text" : ""}`}
        >
          {pool.status === "open" ? sums : t(`pool.status.${pool.status}`)}
        </span>
      </span>
    </Link>
  );
}
