import type { ReaderItem } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { linkButton } from "../ui/buttons.js";
import { PledgeForm } from "./pledge-form.js";
import { PoolProgress } from "./pool-progress.js";

/** Under a wish that people buy together: the pool for who is in it, or only that it exists. */
export function TogetherPanel({ pool }: { pool: NonNullable<ReaderItem["pool"]> }) {
  const { t } = useTranslation();
  const { mine } = pool;
  if (!mine) {
    return <p className="mb-2 rounded-button bg-soft p-4 font-bold">{t("pool.others")}</p>;
  }

  return (
    <>
      <PoolProgress pool={mine} />
      {mine.status === "open" && mine.myPledgeMinor === null ? (
        <PledgeForm pool={mine} pledgeMinor={null} />
      ) : (
        <p className="mb-3 font-bold text-ok-text">
          {t(mine.status === "open" ? "pool.counted" : "pool.over.bought")}
        </p>
      )}
      <Link to="/pools/$poolId" params={{ poolId: mine.id }} className={`${linkButton} mb-2`}>
        {t("pool.details")}
      </Link>
    </>
  );
}
