import type { PersonCard, ReaderItem } from "@present/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { lastError } from "../../api/change.js";
import { useClaim } from "../../api/gifts.js";
import { usePledge, useStartPool } from "../../api/pools.js";
import { quietButton } from "../auth/field.js";
import { StartPoolForm, usePoolRecipient } from "../pools/start-pool.js";
import { canPledge, TogetherPanel } from "../pools/together-panel.js";
import { Failure } from "../ui/failure.js";
import { Step } from "../wishlists/step.js";
import { ClaimDone, sayReleased } from "./claim-done.js";
import { MyClaim, TakeForm } from "./giving.js";

/** Under a wish on someone's list: take it, change that, or see that it is taken. */
export function ClaimPanel({
  item,
  owner,
  onGone,
  close,
}: {
  item: ReaderItem;
  owner: PersonCard;
  onGone: (gone: boolean) => void;
  close: () => void;
}) {
  const words = useGiverWords();
  const { left } = item;
  const { claim, change, done, ...actions } = useClaim(item.id, item.mine, onGone, () => {
    close();
    sayReleased(item.mine);
  });
  const pledge = usePledge(item.pool?.mine?.id);
  const state = stateOf(item, claim !== null);
  // a pool takes the whole wish, so nobody may have taken a part of it
  const asking = useAsking(owner, state === "free" && left === item.quantity, onGone);
  const pledging = item.pool?.mine ? canPledge(item.pool.mine) : false;
  const panel = useFocusOnChange(asking.open ? "asking" : pledging ? "pledging" : state);
  // a form that is still open says itself what went wrong
  const unsaid = [change, !asking.open && asking.start, !pledging && pledge];
  const error = lastError(...unsaid.filter((each) => each !== false));

  return (
    <>
      {/* above the state: when someone else was faster, the state below changes with it */}
      <Failure error={error} gone={error === pledge.error ? "pool.gone" : undefined} />
      <ClaimDone done={done} />
      <div ref={panel} tabIndex={-1} className="outline-none">
        {item.pool && <TogetherPanel pool={item.pool} save={pledge} />}
        {(state === "free" || state === "mine") && <Others item={item} />}
        {item.mine && claim && (
          <MyClaim
            claim={claim}
            wanted={item.quantity}
            max={item.mine.quantity + left}
            owner={owner.displayName}
            {...actions}
          />
        )}
        {state === "free" && !asking.open && (
          <TakeForm wanted={item.quantity} left={left} owner={owner.displayName} {...actions} />
        )}
        <Together item={item} {...asking} />
        {state === "taken" && (
          <p className="mb-2 rounded-button bg-soft p-4 text-center font-bold break-words">
            {words(item)}
          </p>
        )}
      </div>
    </>
  );
}

function stateOf({ pool, left }: ReaderItem, claimed: boolean) {
  if (pool) return "together";
  if (claimed) return "mine";
  return left ? "free" : "taken";
}

/** Who else is in, while there is something left to agree on. */
function Others({ item }: { item: ReaderItem }) {
  const words = useGiverWords();
  if (!item.givers.length) return null;
  return <p className="mb-3 text-small break-words text-muted">{words(item)}</p>;
}

/** Whether the form for a pool is open; it closes when the wish can no longer have one. */
function useAsking(owner: PersonCard, whole: boolean, onGone: (gone: boolean) => void) {
  const start = useStartPool(onGone);
  const known = usePoolRecipient(owner.userId);
  const recipient = whole ? known : undefined;
  const [asked, setAsked] = useState(false);
  if (asked && !recipient) setAsked(false);
  const ask = (next: boolean) => {
    // what went wrong with a form that they left is not said over what they do now
    start.reset();
    setAsked(next);
  };
  return { start, recipient, open: asked && recipient !== undefined, ask };
}

/** The other way to give a wish that nobody has taken: with others. */
function Together({
  item,
  start,
  recipient,
  open,
  ask,
}: { item: ReaderItem } & ReturnType<typeof useAsking>) {
  const { t } = useTranslation();
  if (!recipient) return null;
  if (!open) {
    return (
      <button type="button" className={quietButton} onClick={() => ask(true)}>
        {t("pool.together")}
      </button>
    );
  }

  return (
    <Step>
      <h3 className="mb-3 text-title font-extrabold">{t("pool.together")}</h3>
      <StartPoolForm recipient={recipient} wish={item} start={start} />
      <button
        type="button"
        className={quietButton}
        disabled={start.isPending}
        onClick={() => ask(false)}
      >
        {t("common.back")}
      </button>
    </Step>
  );
}

/** The button that changed the view is gone with it, so the keyboard follows; not on opening. */
function useFocusOnChange(view: string) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(view);
  useEffect(() => {
    // the form for a pool takes the keyboard itself
    if (shown.current !== view && view !== "asking") panel.current?.focus();
    shown.current = view;
  }, [view]);
  return panel;
}

/** Who is getting it, as far as the reader may know. */
export function useGiverWords() {
  const { t, i18n } = useTranslation();

  return ({ givers }: ReaderItem): string => {
    const [first, ...others] = givers.map((each) => each.displayName);
    if (first === undefined) return t("claim.taken");
    if (!others.length) return t("claim.giver", { name: first });
    return t("claim.givers", {
      names: new Intl.ListFormat(i18n.language).format([first, ...others]),
    });
  };
}
