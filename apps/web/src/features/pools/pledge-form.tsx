import type { PoolSummary } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { Failure } from "../ui/failure.js";
import { Segments } from "../ui/segments.js";
import { parsePrice, typedPrice } from "../wishlists/money.js";
import { AmountField, useAmount } from "./amount-field.js";
import { usePoolMoney } from "./pool-progress.js";

/** Round sums that are worth about the same in the currencies people use here. */
const quickAmounts = (currency: string) =>
  currency === "UAH" ? ["200", "500", "1000"] : ["10", "20", "50"];

/** How much the person gives: one of a few sums, or their own (US5.2). */
export function PledgeForm({
  pool,
  pledgeMinor,
  onSaved,
}: {
  pool: Pick<PoolSummary, "id" | "target">;
  /** What they have pledged already. */
  pledgeMinor: number | null;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const save = useAction(onSaved);
  const money = usePoolMoney(pool);
  const { currency } = pool.target;
  const quick = quickAmounts(currency);
  const amount = useAmount(
    pledgeMinor === null ? (quick[1] ?? "") : typedPrice({ minor: pledgeMinor, currency }),
    currency,
  );
  const put = (amountMinor: number | null) =>
    save.mutate({ method: "PUT", path: `pools/${pool.id}/pledge`, body: { amountMinor } });
  const words = pledgeMinor === null ? "pool.add" : "pool.saveAmount";

  return (
    <form
      className="mb-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        amount.submit(put);
      }}
    >
      <Segments
        label={t("pool.quick")}
        options={quick.map((value) => ({
          value,
          label: money(parsePrice(value, currency)?.minor ?? 0),
        }))}
        value={amount.text}
        onChange={amount.setText}
      />
      <div className="mb-4">
        <AmountField amount={amount} />
      </div>
      <button type="submit" className={primaryButton} disabled={save.isPending}>
        {amount.minor ? t(words, { amount: money(amount.minor) }) : t("pool.addAny")}
      </button>
      {pledgeMinor !== null && (
        <button
          type="button"
          className={quietButton}
          disabled={save.isPending}
          onClick={() => put(null)}
        >
          {t("pool.withdraw")}
        </button>
      )}
      <Failure error={save.error} />
    </form>
  );
}
