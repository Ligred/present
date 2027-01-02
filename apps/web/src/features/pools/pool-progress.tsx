import type { PoolSummary } from "@present/contracts";
import { Meter, MeterIndicator, MeterTrack } from "@ui-sdk/react/meter";
import { useTranslation } from "react-i18next";
import { formatPrice } from "../wishlists/money.js";

/** Writes an amount of a pool in its own currency. */
export function usePoolMoney({ target }: Pick<PoolSummary, "target">) {
  const { i18n } = useTranslation();
  return (minor: number) => formatPrice({ minor, currency: target.currency }, i18n.language);
}

/** How a pool stands, for a row or a card: what is pledged of what is needed, until it is all there. */
export function usePoolState(pool: PoolSummary) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const { pledgedMinor, target } = pool;
  const collected = pledgedMinor >= target.minor;
  const words = collected ? t("pool.collected") : `${money(pledgedMinor)} / ${money(target.minor)}`;
  return { collected, words };
}

/** How much is pledged, of how much, and what is still missing (US5.2). */
export function PoolProgress({
  pool,
}: {
  pool: Pick<PoolSummary, "target" | "pledgedMinor" | "status">;
}) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const { pledgedMinor, target } = pool;
  const missing = target.minor - pledgedMinor;

  return (
    <div className="mb-4">
      <p className="mb-2 text-small font-bold">
        <strong className="text-title font-extrabold">{money(pledgedMinor)}</strong>{" "}
        {t("pool.of", { target: money(target.minor) })}
      </p>
      <Meter
        value={Math.min(pledgedMinor, target.minor)}
        max={target.minor}
        aria-label={t("pool.pledged")}
        aria-valuetext={`${money(pledgedMinor)} ${t("pool.of", { target: money(target.minor) })}`}
      >
        <MeterTrack className="h-3 overflow-hidden rounded-pill bg-soft">
          <MeterIndicator className="h-full animate-fill rounded-pill bg-ok" />
        </MeterTrack>
      </Meter>
      {/* nothing more is asked for once it is over */}
      {pool.status === "open" && (
        <p className="mt-2 text-small text-muted">
          {missing > 0 ? t("pool.missing", { amount: money(missing) }) : t("pool.complete")}
        </p>
      )}
    </div>
  );
}
