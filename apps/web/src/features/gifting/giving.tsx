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
  owner,
  busy,
  save,
}: {
  wanted: number;
  left: number;
  owner: string;
  busy: boolean;
  save: Save;
}) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState("1");
  const [showName, setShowName] = useState(false);
  // someone may have taken some since it was typed
  const pieces = Number(quantity) > left ? String(left) : quantity;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save({ quantity: Number(pieces), showName, status: "reserved" });
      }}
    >
      {left > 1 && <Pieces value={pieces} max={left} onChange={setQuantity} />}
      {wanted > 1 && (
        <p className="mb-3 text-small text-muted">{t("claim.left", { left, wanted })}</p>
      )}
      <NameSwitch owner={owner} checked={showName} onChange={setShowName} />
      <button type="submit" className={primaryButton} disabled={busy}>
        {t("claim.take")}
      </button>
    </form>
  );
}

/** What the giver can do with a claim on a wish that is still on a list they can read. */
export function MyClaim({
  claim,
  wanted,
  max,
  owner,
  busy,
  save: send,
}: {
  claim: Claim;
  wanted: number;
  /** The most this person can have: what they hold and what is left. */
  max: number;
  owner: string;
  busy: boolean;
  save: Save;
}) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(String(claim.quantity));
  const [asked, setAsked] = useState(false);
  const save: Save = (next) => {
    setAsked(false);
    send(next);
  };
  const saved = asked && !busy && Number(quantity) === claim.quantity;

  return (
    <>
      <p className="mb-3 animate-pop font-bold text-ok-text">
        {t(`claim.mine.${claim.status}`, { name: owner })}
      </p>
      <Overbooked claim={claim} wanted={wanted} owner={owner} />
      {max > 1 && (
        <form
          className="mb-3"
          onSubmit={(event) => {
            event.preventDefault();
            save({ ...toPut(claim), quantity: Number(quantity) });
            setAsked(true);
          }}
        >
          <Pieces value={quantity} max={max} onChange={setQuantity} />
          <button type="submit" className={quietButton} disabled={busy}>
            {t("claim.saveQuantity")}
          </button>
          <p role="status" className="text-center text-small text-ok-text">
            {saved && t("claim.quantitySaved")}
          </p>
        </form>
      )}
      <NameSwitch
        owner={owner}
        checked={claim.showName}
        onChange={(showName) => save({ ...toPut(claim), showName })}
      />
      <BoughtButton claim={claim} busy={busy} save={save} />
      <Confirm
        trigger={t("claim.cancel")}
        title={t("claim.cancelQuestion.title")}
        body={claim.overbooked ? undefined : t("claim.cancelQuestion.body")}
        action={t("claim.release")}
        onConfirm={() => save(null)}
      />
    </>
  );
}

export function Overbooked({
  claim,
  wanted,
  owner,
}: {
  claim: Claim;
  wanted: number;
  owner: string;
}) {
  const { t } = useTranslation();
  return claim.overbooked ? (
    <p className="mb-3 rounded-button bg-soft p-4">
      {t("claim.overbooked", { name: owner, wanted })}
    </p>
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
  owner,
  checked,
  onChange,
}: {
  owner: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useTranslation();

  return (
    <label className="mb-4 flex min-h-12 items-center justify-between gap-3 rounded-card bg-soft px-4 py-2">
      <span>
        {t("claim.showName")}
        <span className="block text-small text-muted">
          {t("claim.showNameHint", { name: owner })}
        </span>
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
