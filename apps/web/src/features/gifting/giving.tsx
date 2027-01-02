import type { Claim, PutClaim } from "@present/contracts";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { primaryButton, quietButton } from "../auth/field.js";
import { Banner } from "../ui/banner.js";
import { wideSoftButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Stepper } from "../ui/stepper.js";
import { SwitchRow } from "../ui/switch-row.js";

type Save = (claim: PutClaim | null) => void;

/** "I am getting this": how many, and whether other givers may see the name (US4.1). */
export function TakeForm({
  wanted,
  left,
  owner,
  busy,
  save,
  children,
}: {
  wanted: number;
  left: number;
  owner: string;
  busy: boolean;
  save: Save;
  /** Another way to give it, under this one. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(1);
  const [showName, setShowName] = useState(false);
  // someone may have taken some since it was typed
  const pieces = Math.min(quantity, left);

  return (
    <form
      className="space-y-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        save({ quantity: pieces, showName, status: "reserved" });
      }}
    >
      {left > 1 ? (
        <Stepper
          label={t("claim.quantity", { count: left })}
          beside
          {...(left < wanted && { hint: t("claim.left", { left, wanted }) })}
          value={pieces}
          max={left}
          onChange={setQuantity}
        />
      ) : (
        wanted > 1 && <p className="text-small text-muted">{t("claim.left", { left, wanted })}</p>
      )}
      <button type="submit" className={primaryButton} disabled={busy}>
        {t("claim.take")}
      </button>
      {children}
      <NameSwitch owner={owner} checked={showName} onChange={setShowName} />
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
  const [quantity, setQuantity] = useState(claim.quantity);
  const [asked, setAsked] = useState(false);
  const save: Save = (next) => {
    setAsked(false);
    send(next);
  };
  const saved = asked && !busy && quantity === claim.quantity;

  return (
    <div className="space-y-2.5">
      <Banner tone="ok" icon="check">
        {t(`claim.mine.${claim.status}`, { name: owner })}
      </Banner>
      <Overbooked claim={claim} wanted={wanted} owner={owner} />
      {max > 1 && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save({ ...toPut(claim), quantity });
            setAsked(true);
          }}
        >
          <Stepper
            label={t("claim.quantity", { count: max })}
            beside
            value={quantity}
            max={max}
            onChange={setQuantity}
          />
          <button type="submit" className={quietButton} disabled={busy}>
            {t("claim.saveQuantity")}
          </button>
          <p role="status" className="text-center text-small text-ok-text">
            {saved && t("claim.quantitySaved")}
          </p>
        </form>
      )}
      <BoughtButton claim={claim} busy={busy} save={save} />
      <Confirm
        className={wideSoftButton}
        trigger={t("claim.cancel")}
        title={t("claim.cancelQuestion.title")}
        body={claim.overbooked ? undefined : t("claim.cancelQuestion.body")}
        action={t("claim.release")}
        onConfirm={() => save(null)}
      />
      <NameSwitch
        owner={owner}
        checked={claim.showName}
        onChange={(showName) => save({ ...toPut(claim), showName })}
      />
    </div>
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
      {t("claim.overbooked", { name: owner, count: wanted })}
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
    <SwitchRow
      label={t("claim.showName")}
      hint={t("claim.showNameHint", { name: owner })}
      checked={checked}
      onChange={onChange}
    />
  );
}
