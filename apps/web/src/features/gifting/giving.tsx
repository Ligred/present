import type { Claim, PutClaim } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, primaryButton, quietButton } from "../auth/field.js";
import { Confirm } from "../ui/confirm.js";

type Save = (claim: PutClaim | null) => void;

/** "I am getting this": how many, and whether other givers may see the name (US4.1). */
export function TakeForm({
  wanted,
  left,
  busy,
  save,
}: {
  wanted: number;
  left: number;
  busy: boolean;
  save: Save;
}) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState("1");
  const [showName, setShowName] = useState(false);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save({ quantity: Number(quantity), showName, status: "reserved" });
      }}
    >
      {left > 1 && <Pieces value={quantity} max={left} onChange={setQuantity} />}
      {wanted > 1 && (
        <p className="mb-3 text-small text-muted">{t("claim.left", { left, wanted })}</p>
      )}
      <NameSwitch checked={showName} onChange={setShowName} />
      <button type="submit" className={primaryButton} disabled={busy}>
        {t("claim.take")}
      </button>
    </form>
  );
}

/** What the giver can do with a claim on a wish that is still on a list they can read. */
export function MyClaim({
  claim,
  max,
  owner,
  busy,
  save,
}: {
  claim: Claim;
  /** The most this person can have: what they hold and what is left. */
  max: number;
  owner: string;
  busy: boolean;
  save: Save;
}) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(String(claim.quantity));

  return (
    <>
      <p className="mb-3 font-bold text-ok-text">{t("claim.mine", { name: owner })}</p>
      <Overbooked claim={claim} owner={owner} />
      {max > 1 && (
        <form
          className="mb-3"
          onSubmit={(event) => {
            event.preventDefault();
            save({ ...toPut(claim), quantity: Number(quantity) });
          }}
        >
          <Pieces value={quantity} max={max} onChange={setQuantity} />
          <button type="submit" className={quietButton} disabled={busy}>
            {t("claim.saveQuantity")}
          </button>
        </form>
      )}
      <NameSwitch
        checked={claim.showName}
        onChange={(showName) => save({ ...toPut(claim), showName })}
      />
      <BoughtButton claim={claim} busy={busy} save={save} />
      <Confirm
        trigger={t("claim.cancel")}
        question={t("claim.cancelQuestion")}
        action={t("claim.release")}
        onConfirm={() => save(null)}
      />
    </>
  );
}

export function Overbooked({ claim, owner }: { claim: Claim; owner: string }) {
  const { t } = useTranslation();
  return claim.overbooked ? (
    <p className="mb-3 rounded-button bg-soft p-4">{t("claim.overbooked", { name: owner })}</p>
  ) : null;
}

export function BoughtButton({ claim, busy, save }: { claim: Claim; busy: boolean; save: Save }) {
  const { t } = useTranslation();
  const status = claim.status === "bought" ? "reserved" : "bought";

  return (
    <button
      type="button"
      className={status === "bought" ? primaryButton : quietButton}
      disabled={busy}
      onClick={() => save({ ...toPut(claim), status })}
    >
      {t(status === "bought" ? "claim.markBought" : "claim.notBought")}
    </button>
  );
}

const toPut = ({ quantity, showName, status }: Claim): PutClaim => ({ quantity, showName, status });

function Pieces({
  value,
  max,
  onChange,
}: {
  value: string;
  max: number;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="mb-3">
      <Field
        label={t("claim.quantity")}
        type="number"
        min={1}
        max={max}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function NameSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useTranslation();

  return (
    <label className="mb-4 flex min-h-12 items-center justify-between gap-3 rounded-card bg-soft px-4 py-2">
      <span>
        {t("claim.showName")}
        <span className="block text-small text-muted">{t("claim.showNameHint")}</span>
      </span>
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-ink"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
