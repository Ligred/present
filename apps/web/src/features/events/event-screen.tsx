import type { EventDetails } from "@present/contracts";
import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useEvent } from "../../api/events.js";
import { useMe } from "../../api/me.js";
import { PoolRow } from "../pools/pools-list.js";
import { StartPool, usePoolRecipient } from "../pools/start-pool.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { useToday } from "../shell/use-today.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { MyAnswer } from "./my-answer.js";
import { dayInWords, isBehind } from "./day.js";
import { EventMenu } from "./event-menu.js";
import { useEventWords } from "./event-words.js";
import { Participants } from "./participants.js";
import { SantaCard } from "./santa-card.js";
import { SantaDesk } from "./santa-desk.js";

const route = getRouteApi("/app/events/$eventId");

export function EventScreen() {
  const { t } = useTranslation();
  const { eventId } = route.useParams();
  const event = useEvent(eventId);
  const me = useMe();
  if (event.error instanceof ApiError && event.error.status === 404) {
    return <NotFound body={t("event.gone")} />;
  }
  if (event.error && !event.data) {
    return <Failure error={event.error} onRetry={() => void event.refetch()} />;
  }
  return event.data && me.data ? (
    <OneEvent event={event.data} myId={me.data.id} />
  ) : (
    <Loading shape="rows" titled />
  );
}

/** What it is and what to do about it on one side, who comes on the other. */
function OneEvent({ event, myId }: { event: EventDetails; myId: string }) {
  const open = event.state === "open";
  const today = useToday();

  return (
    <Screen
      title={event.title}
      back={{ to: "/events", search: isBehind(event, today) ? { tab: "past" } : {} }}
      action={event.organizing && open ? <EventMenu event={event} /> : undefined}
    >
      <div className="lg:grid lg:grid-cols-2 lg:gap-10">
        <div>
          <EventFacts event={event} />
          <EventNotes event={event} myId={myId} />
          {event.santa && <SantaCard event={event} santa={event.santa} />}
          {open && <ToDo event={event} />}
          {event.honoree && event.pools && <EventPools event={event} honoree={event.honoree} />}
        </div>
        <Participants event={event} myId={myId} />
      </div>
    </Screen>
  );
}

/** While it is ahead: the caller's answer, and the draw for its organizer. */
function ToDo({ event }: { event: EventDetails }) {
  return (
    <>
      {event.answer && <MyAnswer event={event} answer={event.answer} />}
      {event.santa && event.organizing && <SantaDesk event={event} santa={event.santa} />}
    </>
  );
}

function EventFacts({ event }: { event: EventDetails }) {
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
function EventNotes({ event, myId }: { event: EventDetails; myId: string }) {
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

/** The caller's pools for the person it is for, and the way to a new one (US6.1). */
function EventPools({
  event,
  honoree,
}: {
  event: EventDetails;
  honoree: NonNullable<EventDetails["honoree"]>;
}) {
  const { t } = useTranslation();
  const recipient = usePoolRecipient(honoree.userId);
  const mayStart = event.state === "open" && recipient;
  const pools = event.pools ?? [];
  if (!mayStart && pools.length === 0) return null;

  return (
    <section aria-labelledby="event-pools" className="mt-6">
      <h2 id="event-pools" className="mb-2 text-title font-extrabold">
        {t("event.pools")}
      </h2>
      <p className="mb-2 text-small text-muted">{t("event.poolsHint")}</p>
      <ul className="mb-3">
        {pools.map((pool) => (
          <li key={pool.id}>
            <PoolRow pool={pool} />
          </li>
        ))}
      </ul>
      {mayStart && (
        <StartPool
          recipient={honoree}
          event={{
            id: event.id,
            groupId: event.group?.id ?? null,
            people: event.participants.map((person) => person.userId),
          }}
        />
      )}
    </section>
  );
}
