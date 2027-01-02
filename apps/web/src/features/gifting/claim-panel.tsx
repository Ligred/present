import type { Claim, PersonCard, ReaderItem } from "@present/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { lastError } from "../../api/change.js";
import { ApiError } from "../../api/client.js";
import { useClaim } from "../../api/gifts.js";
import { usePledge, useStartPool } from "../../api/pools.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { StartPoolForm, usePoolRecipient } from "../pools/start-pool.js";
import { canPledge, TogetherPanel } from "../pools/together-panel.js";
import { wideSoftButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { StatusLine } from "../ui/status-line.js";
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
  const { claim, change, done, ...actions } = useClaim(item.id, item.mine, onGone, () => {
    close();
    sayReleased(item.mine);
  });
  const pledge = usePledge(item.pool?.mine?.id);
  const state = stateOf(item, claim !== null);
  // a pool takes the whole wish, so nobody may have taken a part of it
  const asking = useAsking(owner, state === "free" && item.left === item.quantity, onGone);
  const pledging = item.pool?.mine ? canPledge(item.pool.mine) : false;
  const panel = useFocusOnChange(asking.open ? "asking" : pledging ? "pledging" : state);
  // a form that is still open says itself what went wrong
  const unsaid = [change, !asking.open && asking.start, !pledging && pledge];
  const error = lastError(...unsaid.filter((each) => each !== false));
  const isLate = error instanceof ApiError && error.status === 409 && isOutOfReach(item);

  return (
    <>
      {/* above the state: when someone else was faster, the state below changes with it */}
      {!isLate && <Failure error={error} gone={error === pledge.error ? "pool.gone" : undefined} />}
      <ClaimDone done={done} />
      <div ref={panel} tabIndex={-1} className="outline-none">
        {isLate ? (
          <Late together={item.pool !== null} back={close} />
        ) : (
          <>
            {item.pool && <TogetherPanel pool={item.pool} save={pledge} />}
            {state === "taken" && <Taken item={item} />}
            {claim && <Mine item={item} owner={owner} claim={claim} {...actions} />}
            {state === "free" && <Free item={item} owner={owner} asking={asking} {...actions} />}
          </>
        )}
      </div>
    </>
  );
}

type Actions = Pick<ReturnType<typeof useClaim>, "busy" | "save">;
type Whose = Actions & { item: ReaderItem; owner: PersonCard };

function Mine({ item, owner, claim, ...actions }: Whose & { claim: Claim }) {
  return (
    <>
      <Others item={item} />
      <MyClaim
        claim={claim}
        wanted={item.quantity}
        max={(item.mine?.quantity ?? 0) + item.left}
        owner={owner.displayName}
        {...actions}
      />
    </>
  );
}

/** Takes it alone, or asks others to chip in. */
function Free({ item, owner, asking, ...actions }: Whose & { asking: Asking }) {
  const { t } = useTranslation();

  return (
    <>
      <Others item={item} />
      {asking.open ? (
        <AskOthers item={item} {...asking} />
      ) : (
        <TakeForm wanted={item.quantity} left={item.left} owner={owner.displayName} {...actions}>
          {asking.recipient && (
            <button type="button" className={wideSoftButton} onClick={() => asking.ask(true)}>
              {t("pool.together")}
            </button>
          )}
        </TakeForm>
      )}
    </>
  );
}

function Taken({ item }: { item: ReaderItem }) {
  const words = useGiverWords();

  return (
    <p className="rounded-button bg-soft p-4 text-center font-extrabold break-words text-muted">
      {words(item, true)}
    </p>
  );
}

/** All of it is with others. */
const isOutOfReach = ({ pool, mine, left }: ReaderItem) =>
  pool ? !pool.mine : !mine && left === 0;

/** In place of what could be done until a moment ago: someone else was faster. */
function Late({ together, back }: { together: boolean; back: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2.5">
      <StatusLine tone="warning" role="alert">
        {t(together ? "errors.itemInPool" : "claim.late")}
      </StatusLine>
      <button type="button" className={primaryButton} onClick={back}>
        {t("claim.toList")}
      </button>
    </div>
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

type Asking = ReturnType<typeof useAsking>;

/** The other way to give a wish that nobody has taken: with others. */
function AskOthers({ item, start, recipient, ask }: { item: ReaderItem } & Asking) {
  const { t } = useTranslation();
  if (!recipient) return null;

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

/** Who is getting it, as far as the reader may know: short for its tile, or as the line of its sheet. */
export function useGiverWords() {
  const { t, i18n } = useTranslation();

  return ({ givers }: ReaderItem, already = false): string => {
    const [first, ...others] = givers.map((each) => each.displayName);
    if (first === undefined) return t(already ? "claim.already.taken" : "claim.taken");
    if (!others.length) return t(already ? "claim.already.giver" : "claim.giver", { name: first });
    return t(already ? "claim.already.givers" : "claim.givers", {
      names: new Intl.ListFormat(i18n.language).format([first, ...others]),
    });
  };
}
