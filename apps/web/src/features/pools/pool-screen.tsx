import type { Pool } from "@present/contracts";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { ApiError } from "../../api/client.js";
import { useMe } from "../../api/me.js";
import { usePledge, usePool } from "../../api/pools.js";
import { say } from "../../toast.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { Banner } from "../ui/banner.js";
import { linkButton, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Sheet } from "../ui/sheet.js";
import { Photo } from "../wishlists/photo.js";
import { PledgeForm } from "./pledge-form.js";
import { LeavePool, PoolMenu } from "./pool-menu.js";
import { PoolMembers } from "./pool-members.js";
import { PoolProgress } from "./pool-progress.js";

const route = getRouteApi("/app/pools/$poolId");

export function PoolScreen() {
  const { poolId } = route.useParams();
  const pool = usePool(poolId);
  const me = useMe();
  if (pool.error instanceof ApiError && pool.error.status === 404) return <NotFound />;
  if (pool.error && !pool.data) {
    return <Failure error={pool.error} onRetry={() => void pool.refetch()} />;
  }
  return pool.data && me.data ? (
    <OnePool pool={pool.data} myId={me.data.id} />
  ) : (
    <Loading shape="rows" titled />
  );
}

/** One present that several people buy: how far it is, who gives what, and what to do next. */
function OnePool({ pool, myId }: { pool: Pool; myId: string }) {
  const { t } = useTranslation();
  const organizing = pool.organizer?.userId === myId;
  const open = pool.status === "open";

  return (
    <Screen
      title={pool.title}
      back={{ to: "/gifting", search: { tab: open ? "together" : "past" } }}
      action={organizing && open ? <PoolMenu pool={pool} myId={myId} /> : undefined}
      beside={
        <>
          <PoolMembers pool={pool} myId={myId} organizing={organizing} />
          {open && !organizing && <LeavePool pool={pool} myId={myId} />}
        </>
      }
    >
      <Photo
        url={pool.imageUrl}
        empty={t("pool.noPhoto")}
        className="mb-4 h-57.5 rounded-card lg:h-75"
      />
      <PoolWords pool={pool} organizing={organizing} />
      <PoolProgress pool={pool} />
      <PoolOver pool={pool} />
      <WishLinks pool={pool} />
      <EventLink event={pool.event} />
      {open && <MyPledge pool={pool} myId={myId} organizing={organizing} />}
      {organizing && <Bought pool={pool} />}
    </Screen>
  );
}

/** Whom it is for, who runs it and where it belongs. */
function PoolWords({ pool, organizing }: { pool: Pool; organizing: boolean }) {
  const { t } = useTranslation();
  const { recipient, organizer, group, wish } = pool;
  const words = [
    recipient && t("gifting.for", { name: recipient.displayName }),
    organizing
      ? t("pool.organizing")
      : organizer && t("pool.organizer", { name: organizer.displayName }),
    group && `${group.emoji} ${group.name}`,
    wish?.state === "removed" && t("gifting.removed"),
  ].filter(Boolean);

  return (
    <>
      <p className="mb-3 break-words text-muted">{words.join(" · ")}</p>
      {recipient && pool.status === "open" && (
        <p className="mb-3 text-small break-words text-muted">
          {t("pool.secret", { name: recipient.displayName })}
        </p>
      )}
    </>
  );
}

/** Always there, so that a screen reader hears it when the pool is over. */
function PoolOver({ pool: { status, wish } }: { pool: Pool }) {
  const { t } = useTranslation();
  const isBought = status === "bought";

  return (
    <div role="status" className={status === "open" ? "" : "mb-4"}>
      {status !== "open" && (
        <Banner tone={isBought ? "ok" : "stop"} icon={isBought ? "check" : "close"}>
          {t(!isBought && wish?.state === "listed" ? "pool.cancelledFree" : `pool.over.${status}`)}
        </Banner>
      )}
    </div>
  );
}

const textLink = "flex min-h-11 items-center font-bold underline underline-offset-4";

/** The event it is part of, for whoever is invited there too. */
function EventLink({ event }: Pick<Pool, "event">) {
  const { t } = useTranslation();

  return event ? (
    <Link
      to="/events/$eventId"
      params={{ eventId: event.id }}
      className={`${textLink} mb-2 break-words`}
    >
      {t("pool.event", { title: event.title })}
    </Link>
  ) : null;
}

/** Where the wish is, while it is on its list. */
function WishLinks({ pool: { status, wish } }: { pool: Pool }) {
  const { t } = useTranslation();
  if (wish?.state !== "listed") return null;
  // the wish is free again, so its list is where to go on
  const toList = status === "cancelled" ? linkButton : textLink;

  return (
    <p className="mb-4 flex flex-wrap gap-x-5">
      <Link to="/lists/$listId" params={{ listId: wish.listId }} className={toList}>
        {t("pool.toList")}
      </Link>
      {wish.url && status !== "cancelled" && (
        <a href={wish.url} target="_blank" rel="noopener noreferrer" className={textLink}>
          {t("pool.toShop")}
        </a>
      )}
    </p>
  );
}

/** The person's own share, until the organizer has their money. */
function MyPledge({ pool, myId, organizing }: { pool: Pool; myId: string; organizing: boolean }) {
  const { t } = useTranslation();
  const mine = pool.members.find((member) => member.userId === myId);
  if (!mine) return null;
  if (mine.received && !organizing) {
    return <p className="mb-4 text-small text-muted">{t("pool.receivedHint")}</p>;
  }
  const { pledgeMinor } = mine;
  const undecided = pledgeMinor === null;

  return (
    <>
      <Sheet
        trigger={t(undecided ? "pool.give" : "pool.change")}
        // the organizer's main button is the one that says it is bought
        className={`mb-2 w-full ${undecided && !organizing ? primaryButton : softButton}`}
        title={t("pool.mine")}
      >
        {(close) => <ChangePledge pool={pool} pledgeMinor={pledgeMinor} close={close} />}
      </Sheet>
      {!undecided && !organizing && (
        <p className="mb-4 text-small text-ok-text">{t("pool.counted")}</p>
      )}
    </>
  );
}

function ChangePledge({
  pool,
  pledgeMinor,
  close,
}: {
  pool: Pool;
  pledgeMinor: number | null;
  close: () => void;
}) {
  const save = usePledge(pool.id, (amountMinor) => {
    close();
    say(amountMinor === null ? "saved" : "pledged");
  });
  return <PledgeForm pool={pool} pledgeMinor={pledgeMinor} save={save} />;
}

/** "Bought" is seen by everyone in the pool, and can be taken back. */
function Bought({ pool }: { pool: Pool }) {
  const { t } = useTranslation();
  const action = useAction();
  // nothing is collected again for someone whose account is gone
  if (pool.status === "cancelled" || (pool.status === "bought" && !pool.recipient)) return null;
  const status = pool.status === "open" ? "bought" : "open";

  return (
    <>
      <button
        type="button"
        className={status === "bought" ? primaryButton : quietButton}
        disabled={action.isPending}
        onClick={() =>
          action.mutate({ method: "PATCH", path: `pools/${pool.id}`, body: { status } })
        }
      >
        {t(status === "bought" ? "claim.markBought" : "claim.notBought")}
      </button>
      <Failure error={action.error} />
    </>
  );
}
