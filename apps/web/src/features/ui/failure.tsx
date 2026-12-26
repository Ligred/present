import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";

const messages = {
  GROUP_LIMIT: "errors.groupLimit",
  GROUP_FULL: "errors.groupFull",
  RATE_LIMITED: "errors.tooMany",
  INVITE_INVALID: "join.invalid",
  LIST_LIMIT: "errors.listLimit",
  ITEM_LIMIT: "errors.itemLimit",
  ITEMS_CHANGED: "errors.itemsChanged",
  LINK_INVALID: "shared.invalid",
} as const;

const messageFor = (error: Error) =>
  (error instanceof ApiError && messages[error.code as keyof typeof messages]) || "errors.generic";

/** What went wrong with the last change, if anything did. */
export function Failure({ error }: { error: Error | null }) {
  const { t } = useTranslation();

  return error ? (
    <p role="alert" className="my-2 font-bold text-hot">
      {t(messageFor(error))}
    </p>
  ) : null;
}
