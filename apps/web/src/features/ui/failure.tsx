import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { softButton } from "./buttons.js";

const messages = {
  DATABASE_UNAVAILABLE: "errors.asleep",
  UNANSWERED: "errors.unanswered",
  GROUP_LIMIT: "errors.groupLimit",
  GROUP_FULL: "errors.groupFull",
  RATE_LIMITED: "errors.tooMany",
  INVITE_INVALID: "join.invalid",
  LIST_LIMIT: "errors.listLimit",
  ITEM_LIMIT: "errors.itemLimit",
  ITEMS_CHANGED: "errors.itemsChanged",
  ITEM_ALREADY_CLAIMED: "errors.itemTaken",
  NOT_ENOUGH_LEFT: "errors.fewerLeft",
  ITEM_IN_POOL: "errors.itemInPool",
  POOL_CLOSED: "errors.poolClosed",
  PLEDGE_RECEIVED: "errors.pledgeReceived",
  NO_PLEDGE: "errors.noPledge",
  EVENT_DATE_PAST: "event.late",
  EVENT_OVER: "errors.eventOver",
  EVENT_FULL: "errors.eventFull",
  ALREADY_DRAWN: "errors.alreadyDrawn",
  DRAW_TOO_FEW: "santa.tooFew",
  DRAW_IMPOSSIBLE: "errors.drawImpossible",
  DRAW_PREDICTABLE: "errors.drawPredictable",
} as const;

/** What to say about it, as a key of the translations. */
export const messageFor = (error: Error) =>
  (error instanceof ApiError && messages[error.code as keyof typeof messages]) || "errors.generic";

/** What went wrong, if anything did. A failed read can be tried again. */
export function Failure({
  error,
  onRetry,
  gone,
}: {
  error: Error | null;
  onRetry?: () => void;
  /** Said when what was asked for is not there, or not for them. */
  gone?: "pool.gone" | "claim.gone" | undefined;
}) {
  const { t } = useTranslation();

  return error ? (
    <>
      <p role="alert" className="my-2 font-bold text-hot">
        {t(
          (gone && error instanceof ApiError && error.status === 404 && gone) || messageFor(error),
        )}
      </p>
      {onRetry && (
        <button type="button" className={softButton} onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </>
  ) : null;
}
