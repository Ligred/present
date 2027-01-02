import type { PoolSummary, ReaderItem } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { usePledge } from "../../api/pools.js";
import { Banner } from "../ui/banner.js";
import { linkButton } from "../ui/buttons.js";
import { PledgeForm } from "./pledge-form.js";
import { PoolProgress } from "./pool-progress.js";

/** The first amount is typed right under the wish. */
export const canPledge = ({ status, myPledgeMinor }: PoolSummary) =>
  status === "open" && myPledgeMinor === null;

/** Under a wish that people buy together: the pool for who is in it, or only that it exists. */
export function TogetherPanel({
  pool,
  save,
}: {
  pool: NonNullable<ReaderItem["pool"]>;
  save: ReturnType<typeof usePledge>;
}) {
  const { t } = useTranslation();
  const { mine } = pool;
  if (!mine) {
    return (
      <Banner tone="stop" icon="warning">
        {t("pool.others")}
      </Banner>
    );
  }

  return (
    <>
      <PoolProgress pool={mine} />
      {canPledge(mine) ? (
        <PledgeForm pool={mine} pledgeMinor={null} save={save} />
      ) : (
        <p className="mb-3 font-bold text-ok-text">{t(wordsFor(mine))}</p>
      )}
      <Link to="/pools/$poolId" params={{ poolId: mine.id }} className={`${linkButton} mb-2`}>
        {t("pool.details")}
      </Link>
    </>
  );
}

/** Whether there is still money to hand over; the organizer keeps their own. */
function wordsFor({ status, organizing, received }: PoolSummary) {
  if (status !== "open") return "pool.over.bought";
  if (organizing) return "pool.countedOwn";
  return received ? "pool.receivedHint" : "pool.counted";
}
