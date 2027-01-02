import type { EventDetails } from "@present/contracts";
import { Banner } from "../ui/banner.js";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useEvent } from "../../api/events.js";
import { useMe } from "../../api/me.js";
import { PoolRow } from "../pools/pools-list.js";
import { StartEventPool } from "../pools/start-event-pool.js";
import { usePoolRecipient } from "../pools/start-pool.js";
import type { Back } from "../shell/back-link.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { useToday } from "../shell/use-today.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { isBehind } from "./day.js";
import { EventMenu } from "./event-menu.js";
import { DrawnAt, EventFacts, EventNotes } from "./event-notes.js";
import { MyAnswer } from "./my-answer.js";
import { Participants } from "./participants.js";
import { SantaDesk, ToMyCard } from "./santa-desk.js";
import { hasCard, SantaScreen } from "./santa-screen.js";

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

/** The card of the draw for who takes part in it; the organizer comes to it from their own screen. */
function OneEvent({ event, myId }: { event: EventDetails; myId: string }) {
  const { view } = route.useSearch();
  const today = useToday();
  const toEvents: Back = { to: "/events", search: isBehind(event, today) ? { tab: "past" } : {} };
  const drawnAt = (!event.organizing || view === "card") && hasCard(event) && event.santa?.drawnAt;

  return (
    <Step deeper={!!drawnAt}>
      {drawnAt ? (
        <SantaScreen
          event={event}
          drawnAt={drawnAt}
          myId={myId}
          back={
            event.organizing ? { to: "/events/$eventId", params: { eventId: event.id } } : toEvents
          }
        />
      ) : (
        <Plan event={event} myId={myId} back={toEvents} />
      )}
    </Step>
  );
}

/** Two screens at one address: each comes in, and gets the keyboard, as one of its own would. */
function Step({ deeper, children }: { deeper: boolean; children: ReactNode }) {
  const [before, setBefore] = useState(deeper);
  const [way, setWay] = useState("");
  const screen = useRef<HTMLDivElement>(null);
  if (before !== deeper) {
    setBefore(deeper);
    setWay(deeper ? "animate-deeper" : "animate-back");
  }
  useEffect(() => {
    if (!way || document.activeElement !== document.body) return;
    screen.current?.querySelector("h1")?.focus({ preventScroll: true });
  }, [way]);

  return (
    <div key={String(deeper)} ref={screen} className={way}>
      {children}
    </div>
  );
}

/** What it is and what to do about it on one side, the gifts and who comes on the other. */
function Plan({ event, myId, back }: { event: EventDetails; myId: string; back: Back }) {
  const mayChange = event.organizing && event.state === "open";

  return (
    <Screen
      title={event.title}
      back={back}
      action={mayChange ? <EventMenu event={event} /> : undefined}
      beside={
        <div className="space-y-6">
          {event.honoree && event.pools && <EventPools event={event} honoree={event.honoree} />}
          <Participants event={event} myId={myId} mayChange={mayChange} />
        </div>
      }
    >
      <EventFacts event={event} />
      <EventNotes event={event} myId={myId} />
      {event.santa && event.state !== "cancelled" && <DrawNote event={event} santa={event.santa} />}
      <ToDo event={event} />
    </Screen>
  );
}

/** When the draw was, or that there was none yet. The organizer sees that where they draw. */
function DrawNote({
  event,
  santa,
}: {
  event: EventDetails;
  santa: NonNullable<EventDetails["santa"]>;
}) {
  const { t } = useTranslation();
  if (santa.drawnAt) return <DrawnAt at={santa.drawnAt} />;
  return (
    event.state === "open" &&
    !event.organizing && (
      <div className="mb-4">
        <Banner icon="clock">{t("santa.notYet")}</Banner>
      </div>
    )
  );
}

/** The caller's answer and the draw while it is ahead; afterwards the organizer's card stays. */
function ToDo({ event }: { event: EventDetails }) {
  if (event.state !== "open") return event.organizing && <ToMyCard event={event} isMain />;
  return (
    <>
      {event.answer && !hasCard(event) && <MyAnswer event={event} answer={event.answer} />}
      {event.santa && event.organizing && <SantaDesk event={event} santa={event.santa} />}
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
    <section aria-labelledby="event-pools">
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
        <StartEventPool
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
