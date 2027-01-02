import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useToday } from "../shell/use-today.js";
import { dayInWords } from "./day.js";
import { useEventWords } from "./event-words.js";

export function EventFacts({ event }: { event: EventDetails }) {
  const { t, i18n } = useTranslation();
  const words = useEventWords();
  const today = useToday();
  const { organizing, organizer } = event;
  const facts = [
    dayInWords(event.date, i18n.language, today),
    ...words(event),
    organizing
      ? t("pool.organizing")
      : organizer && t("pool.organizer", { name: organizer.displayName }),
  ].filter(Boolean);

  return <p className="mb-4 break-words text-muted">{facts.join(" · ")}</p>;
}

/** Always there, so that a screen reader hears it when the event is over. */
export function EventNotes({ event, myId }: { event: EventDetails; myId: string }) {
  const { t } = useTranslation();
  const { state, honoree } = event;
  const isMine = honoree?.userId === myId;

  return (
    <>
      <div role="status">
        {state !== "open" && (
          <p className="mb-4 animate-pop rounded-button bg-soft p-4 font-bold">
            {t(`event.over.${state}`)}
          </p>
        )}
      </div>
      {isMine && <p className="mb-4 rounded-button bg-soft p-4">{t("event.yours")}</p>}
      {honoree && !isMine && (
        <p className="mb-4 text-small break-words text-muted">
          {t("event.secret", { name: honoree.displayName })}
        </p>
      )}
    </>
  );
}

/** When the pairs were drawn last: after a new draw, that the giftee may be another one. */
export function DrawnAt({ at, className = "" }: { at: string; className?: string }) {
  const { t, i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(at));

  return (
    <p className={`mb-4 text-small text-muted ${className}`}>{t("santa.drawnAt", { when })}</p>
  );
}
