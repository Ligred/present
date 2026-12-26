import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { primaryButton } from "../auth/field.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Exclusions } from "./exclusions.js";

type Santa = NonNullable<EventDetails["santa"]>;
const fewest = 3;
/** Up to here a few exclusions can leave so little choice that one pair gives others away. */
const few = 5;

function hintAt(coming: number, exclusions: number) {
  if (coming === fewest) return "santa.guessable";
  return coming <= few && exclusions > 0 ? "santa.fewChoices" : undefined;
}

/** Where the organizer draws. They learn that it worked, and nothing of the pairs (US6.3). */
export function SantaDesk({ event, santa }: { event: EventDetails; santa: Santa }) {
  const { t } = useTranslation();
  const said = (answer: string) =>
    event.participants.filter((person) => person.answer === answer).length;
  const [coming, silent] = [said("yes"), said("invited")];
  const drawn = santa.drawnAt !== null;
  const exclusions = santa.exclusions ?? [];
  const hint = hintAt(coming, exclusions.length);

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
            className={`mb-3 rounded-button bg-soft p-4 ${santa.needsRedraw ? "font-bold" : "text-ok-text"}`}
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
  hint: ReturnType<typeof hintAt>;
}) {
  const { t } = useTranslation();
  const action = useAction();
  const name = t(drawn ? "santa.redraw" : "santa.draw");
  const question = [
    t(drawn ? "santa.redrawQuestion" : "santa.drawQuestion"),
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
          question={question.join(" ")}
          action={name}
          back={t("common.cancel")}
          onConfirm={() =>
            action.mutate({
              method: "POST",
              path: `events/${eventId}/draw`,
              body: { again: drawn },
            })
          }
        />
      )}
      <Failure error={action.error} />
    </div>
  );
}
