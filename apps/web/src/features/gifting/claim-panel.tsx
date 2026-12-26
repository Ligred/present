import type { PersonCard, ReaderItem } from "@present/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useClaim } from "../../api/gifts.js";
import { quietButton } from "../auth/field.js";
import { StartPoolForm, usePoolRecipient } from "../pools/start-pool.js";
import { TogetherPanel } from "../pools/together-panel.js";
import { Failure } from "../ui/failure.js";
import { Step } from "../wishlists/step.js";
import { MyClaim, TakeForm } from "./giving.js";

/** Under a wish on someone's list: take it, change that, or see that it is taken. */
export function ClaimPanel({
  item,
  owner,
  onGone,
}: {
  item: ReaderItem;
  owner: PersonCard;
  onGone: (gone: boolean) => void;
}) {
  const { t } = useTranslation();
  const words = useGiverWords();
  const { left } = item;
  const { claim, error, ...actions } = useClaim(item.id, item.mine, onGone);
  const state = item.pool ? "together" : claim ? "mine" : left ? "free" : "taken";
  const recipient = usePoolRecipient(owner.userId);
  const [starting, setStarting] = useState(false);
  // a pool takes the whole wish, so nobody may have taken a part of it
  const whole = state === "free" && left === item.quantity;
  // the button that changed the state is gone with it, so the keyboard follows; not on opening
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(state);
  useEffect(() => {
    if (shown.current !== state) panel.current?.focus();
    shown.current = state;
  }, [state]);

  return (
    <>
      {/* above the state: when someone else was faster, the state below changes with it */}
      <Failure error={error} />
      <div ref={panel} tabIndex={-1} className="outline-none">
        {item.pool && <TogetherPanel pool={item.pool} />}
        {/* who else is in, while there is something left to agree on */}
        {item.givers.length > 0 && (state === "free" || state === "mine") && (
          <p className="mb-3 text-small break-words text-muted">{words(item)}</p>
        )}
        {item.mine && claim && (
          <MyClaim
            claim={claim}
            wanted={item.quantity}
            max={item.mine.quantity + left}
            owner={owner.displayName}
            {...actions}
          />
        )}
        {state === "free" && !starting && (
          <TakeForm wanted={item.quantity} left={left} owner={owner.displayName} {...actions} />
        )}
        {whole &&
          recipient &&
          (starting ? (
            <Step>
              <h3 className="mb-3 text-title font-extrabold">{t("pool.together")}</h3>
              <StartPoolForm recipient={recipient} wish={item} />
              <button type="button" className={quietButton} onClick={() => setStarting(false)}>
                {t("common.back")}
              </button>
            </Step>
          ) : (
            <button type="button" className={quietButton} onClick={() => setStarting(true)}>
              {t("pool.together")}
            </button>
          ))}
        {state === "taken" && (
          <p className="mb-2 rounded-button bg-soft p-4 text-center font-bold break-words">
            {words(item)}
          </p>
        )}
      </div>
    </>
  );
}

/** Who is getting it, as far as the reader may know. */
export function useGiverWords() {
  const { t, i18n } = useTranslation();

  return ({ givers }: ReaderItem): string => {
    if (!givers.length) return t("claim.taken");
    const names = new Intl.ListFormat(i18n.language).format(givers.map((each) => each.displayName));
    return t("claim.takenBy", { names });
  };
}
