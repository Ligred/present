import type { Claim } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { say } from "../../toast.js";
import { Confetti } from "../ui/confetti.js";

/** With too many taken, or no longer wished for, a gift that is let go is not free for others. */
export const sayReleased = (claim: Claim | null, isWished = true) =>
  say(isWished && !claim?.overbooked ? "released" : "removed");

/** What has just come of a press, in the sheet that stays open; always there, so that it is heard. */
export function ClaimDone({ done }: { done: Claim["status"] | undefined }) {
  const { t } = useTranslation();

  return (
    <>
      <p role="status" className="font-bold text-ok-text not-empty:mb-3">
        {done && t(`claim.done.${done}`)}
      </p>
      {done === "reserved" && <Confetti />}
    </>
  );
}
