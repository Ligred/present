import type { EventDetails } from "@present/contracts";
import { Banner } from "../ui/banner.js";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { ApiError } from "../../api/client.js";
import { say } from "../../toast.js";
import { primaryButton } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure, messageFor } from "../ui/failure.js";
import { useWhatFollows } from "./draw-question.js";
import { ChangeExclusions, Exclusions } from "./exclusions.js";
import { hasCard } from "./santa-screen.js";

type Santa = NonNullable<EventDetails["santa"]>;
const fewest = 3;

/** Where the organizer draws. They learn that it worked, and nothing of the pairs (US6.3). */
export function SantaDesk({ event, santa }: { event: EventDetails; santa: Santa }) {
  const { t } = useTranslation();
  const [changing, setChanging] = useState(false);
  const draw = useAction();
  const coming = event.participants.filter((person) => person.answer === "yes").length;
  const drawn = santa.drawnAt !== null;
  const holds = drawn && !santa.needsRedraw;
  const exclusions = santa.exclusions ?? [];
  const change = () => setChanging(true);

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
          <div className="mb-4">
            <Banner icon={holds ? "check" : "warning"} tone={holds ? "ok" : "warning"}>
              {t(holds ? "santa.done" : "santa.broken")}
            </Banner>
          </div>
        )}
      </div>
      <DrawFailure error={draw.error} onChange={change} />
      <div className="mb-6 flex flex-col gap-2">
        {holds && <ToMyCard event={event} isMain />}
        <Draw
          event={event}
          drawn={drawn}
          holds={holds}
          coming={coming}
          onDraw={() =>
            draw.mutate(
              { method: "POST", path: `events/${event.id}/draw`, body: { again: drawn } },
              { onSuccess: () => say("drawn") },
            )
          }
        />
        {drawn && !holds && <ToMyCard event={event} />}
      </div>
      <Exclusions people={event.participants} exclusions={exclusions} onChange={change} />
      <ChangeExclusions
        open={changing}
        onClosed={() => setChanging(false)}
        event={event}
        exclusions={exclusions}
        holds={holds}
        // what was said about the old ones is over
        onSaved={draw.reset}
      />
    </section>
  );
}

/** When it is the exclusions that leave no way to draw, with the way to them. */
function DrawFailure({ error, onChange }: { error: Error | null; onChange: () => void }) {
  const { t } = useTranslation();
  const isOfExclusions =
    error instanceof ApiError && ["DRAW_IMPOSSIBLE", "DRAW_PREDICTABLE"].includes(error.code);
  if (!error || !isOfExclusions) return <Failure error={error} />;

  return (
    <div role="alert" className="mb-4">
      <Banner
        icon="warning"
        tone="warning"
        action={
          <button
            type="button"
            className="min-h-11 shrink-0 font-bold underline underline-offset-4"
            onClick={onChange}
          >
            {t("santa.change")}
          </button>
        }
      >
        {t(messageFor(error))}
      </Banner>
    </div>
  );
}

/** To the organizer's own card, for one who takes part too. */
export function ToMyCard({ event, isMain = false }: { event: EventDetails; isMain?: boolean }) {
  const { t } = useTranslation();
  if (!hasCard(event)) return null;

  return (
    <Link
      to="/events/$eventId"
      params={{ eventId: event.id }}
      search={{ view: "card" }}
      className={`yielding flex w-full items-center justify-center ${isMain ? primaryButton : softButton}`}
    >
      {t("santa.see")}
    </Link>
  );
}

function Draw({
  event,
  drawn,
  holds,
  coming,
  onDraw,
}: {
  event: EventDetails;
  drawn: boolean;
  holds: boolean;
  coming: number;
  onDraw: () => void;
}) {
  const { t } = useTranslation();
  const name = t(drawn ? "santa.redraw" : "santa.draw");
  const follows = useWhatFollows(event);
  const look = holds ? `${softButton} w-full` : primaryButton;
  if (coming < fewest) {
    return (
      <>
        <button type="button" className={look} disabled>
          {name}
        </button>
        <p className="text-center text-small text-muted">{t("santa.tooFew")}</p>
      </>
    );
  }
  return (
    <Confirm
      trigger={name}
      className={look}
      title={t(drawn ? "santa.redrawQuestion" : "santa.drawQuestion")}
      body={follows}
      action={name}
      calm
      onConfirm={onDraw}
    />
  );
}
