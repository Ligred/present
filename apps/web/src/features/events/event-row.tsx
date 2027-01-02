import type { EventSummary } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useToday } from "../shell/use-today.js";
import { row } from "../ui/buttons.js";
import { dayNumber, otherYear, shortMonth } from "./day.js";
import { useEventWords } from "./event-words.js";

/** Said to everyone in a draw, because nothing else tells them that there are pairs, or new ones. */
function drawOf({ state, santa }: EventSummary) {
  if (state !== "open" || !santa?.drawnAt) return undefined;
  return santa.needsRedraw ? "broken" : "done";
}

/** What the caller could do next, or how it ended; nothing for an event that just is. */
function markOf({ state, answer, organizing, santa }: EventSummary) {
  if (state !== "open") return state === "cancelled" ? state : undefined;
  if (answer === "invited") return answer;
  return (organizing && santa && toDraw(santa)) || (answer ?? undefined);
}

const toDraw = ({ drawnAt, needsRedraw }: NonNullable<EventSummary["santa"]>) => {
  if (!drawnAt) return "draw";
  return needsRedraw ? "redraw" : undefined;
};

export function EventRow({ event }: { event: EventSummary }) {
  const { t, i18n } = useTranslation();
  const words = useEventWords();
  const today = useToday();
  const mark = markOf(event);
  const draw = drawOf(event);
  const facts = [
    // first, because a narrow phone cuts the end off
    draw && t(`event.drawn.${draw}`),
    otherYear(event.date, today),
    ...words(event),
    t("event.people", { total: event.peopleCount }),
  ].filter(Boolean);

  return (
    <Link to="/events/$eventId" params={{ eventId: event.id }} className={row}>
      <span className="flex size-14 shrink-0 flex-col items-center justify-center rounded-button bg-soft">
        <span className="text-lead leading-none font-extrabold">
          {dayNumber(event.date, i18n.language)}
        </span>{" "}
        <span className="text-label text-muted">{shortMonth(event.date, i18n.language)}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold break-words">{event.title}</span>
        <span className="line-clamp-3 text-small break-words text-muted">{facts.join(" · ")}</span>
      </span>
      {mark && (
        <span className="shrink-0 rounded-pill bg-soft px-3 py-1 text-small font-bold">
          {t(`event.mark.${mark}`)}
        </span>
      )}
    </Link>
  );
}
