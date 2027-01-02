import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { say } from "../../toast.js";
import { primaryButton } from "../auth/field.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { hintBefore } from "./draw-hint.js";
import { Exclusions } from "./exclusions.js";

type Santa = NonNullable<EventDetails["santa"]>;
const fewest = 3;

/** Where the organizer draws. They learn that it worked, and nothing of the pairs (US6.3). */
export function SantaDesk({ event, santa }: { event: EventDetails; santa: Santa }) {
  const { t } = useTranslation();
  const said = (answer: string) =>
    event.participants.filter((person) => person.answer === answer).length;
  const [coming, silent] = [said("yes"), said("invited")];
  const drawn = santa.drawnAt !== null;
  const exclusions = santa.exclusions ?? [];
  const hint = hintBefore(event.participants, exclusions);

  return (
    <section aria-labelledby="santa-desk" className="mb-6">
      <h2 id="santa-desk" className="mb-2 text-title font-extrabold">
        {t("santa.desk")}
      </h2>
      <p className="mb-3 text-muted">
        {t("santa.coming", { coming, total: event.participants.length })}
      </p>
      <div role="status">
        {drawn && (
          <p
            className={`mb-3 animate-pop rounded-button bg-soft p-4 ${santa.needsRedraw ? "font-bold" : "text-ok-text"}`}
          >
            {t(santa.needsRedraw ? "santa.broken" : "santa.done")}
          </p>
        )}
      </div>
      <Draw eventId={event.id} drawn={drawn} coming={coming} silent={silent} hint={hint} />
      <Exclusions event={event} exclusions={exclusions} holds={drawn && !santa.needsRedraw} />
    </section>
  );
}

function Draw({
  eventId,
  drawn,
  coming,
  silent,
  hint,
}: {
  eventId: string;
  drawn: boolean;
  coming: number;
  silent: number;
  hint: ReturnType<typeof hintBefore>;
}) {
  const { t } = useTranslation();
  const action = useAction();
  const name = t(drawn ? "santa.redraw" : "santa.draw");
  const details = [
    drawn && t("santa.allChange"),
    t("santa.inDraw", { total: coming }),
    silent > 0 && t("santa.silent", { total: silent }),
    hint && t(hint),
  ].filter(Boolean);

  return (
    <div className="mb-4">
      {coming < fewest ? (
        <>
          <button type="button" className={primaryButton} disabled>
            {name}
          </button>
          <p className="mt-2 text-center text-small text-muted">{t("santa.tooFew")}</p>
        </>
      ) : (
        <Confirm
          trigger={name}
          className={primaryButton}
          title={t(drawn ? "santa.redrawQuestion" : "santa.drawQuestion")}
          body={details.join(" ")}
          action={name}
          calm
          onConfirm={() =>
            action.mutate(
              { method: "POST", path: `events/${eventId}/draw`, body: { again: drawn } },
              { onSuccess: () => say("drawn") },
            )
          }
        />
      )}
      <Failure error={action.error} />
    </div>
  );
}
