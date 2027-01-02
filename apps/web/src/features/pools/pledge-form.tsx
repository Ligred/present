import type { PoolSummary } from "@present/contracts";
import { useTranslation } from "react-i18next";
import type { usePledge } from "../../api/pools.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { Failure } from "../ui/failure.js";
import { Segments } from "../ui/segments.js";
import { currencySign, parsePrice, typedPrice } from "../wishlists/money.js";
import { AmountField, useAmount } from "./amount-field.js";
import { usePoolMoney } from "./pool-progress.js";

/** Round sums that are worth about the same in the currencies people use here. */
const quickAmounts = (currency: string) =>
  currency === "UAH" ? ["200", "500", "1000"] : ["10", "20", "50"];

/** The usual sum, or all that is missing when that is less. */
function firstOffer(
  { target, pledgedMinor }: Pick<PoolSummary, "target" | "pledgedMinor">,
  usual: string,
) {
  const missing = { minor: target.minor - pledgedMinor, currency: target.currency };
  const enough = parsePrice(usual, target.currency)?.minor ?? 0;
  return missing.minor > 0 && missing.minor < enough ? typedPrice(missing) : usual;
}

/** How much the person gives: one of a few sums, or their own (US5.2). */
export function PledgeForm({
  pool,
  pledgeMinor,
  save,
}: {
  pool: Pick<PoolSummary, "target" | "pledgedMinor">;
  /** What they have pledged already. */
  pledgeMinor: number | null;
  save: ReturnType<typeof usePledge>;
}) {
  const { t, i18n } = useTranslation();
  const money = usePoolMoney(pool);
  const { currency } = pool.target;
  const quick = quickAmounts(currency);
  const amount = useAmount(
    pledgeMinor === null
      ? firstOffer(pool, quick[1] ?? "")
      : typedPrice({ minor: pledgeMinor, currency }),
    currency,
  );
  const words = pledgeMinor === null ? "pool.add" : "pool.saveAmount";

  return (
    <form
      className="mb-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        amount.submit(save.put);
      }}
    >
      <Segments
        label={t("pool.quick")}
        equal
        options={quick.map((value) => ({
          value,
          label: money(parsePrice(value, currency)?.minor ?? 0),
        }))}
        value={amount.text}
        onChange={amount.setText}
      />
      <div className="mb-4">
        <AmountField
          amount={amount}
          label={t("pool.otherAmount", { sign: currencySign(currency, i18n.language) })}
        />
      </div>
      <button type="submit" className={primaryButton} disabled={save.isPending}>
        {amount.minor ? t(words, { amount: money(amount.minor) }) : t("pool.addAny")}
      </button>
      {pledgeMinor !== null && (
        <button
          type="button"
          className={quietButton}
          disabled={save.isPending}
          onClick={() => save.put(null)}
        >
          {t("pool.withdraw")}
        </button>
      )}
      <Failure error={save.error} />
    </form>
  );
}
