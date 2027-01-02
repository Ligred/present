import type { EventSummary } from "@present/contracts";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useEvents } from "../../api/events.js";
import { useMe } from "../../api/me.js";
import { Screen } from "../shell/screen.js";
import { useToday } from "../shell/use-today.js";
import { linkButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Section } from "../ui/section.js";
import { Segments } from "../ui/segments.js";
import { Rising } from "../ui/rising.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { isBehind } from "./day.js";
import { EventRow } from "./event-row.js";

const route = getRouteApi("/app/events");
const shownOnHome = 3;

/** What is ahead starts with the nearest, what is over with the latest. */
const inView = (events: EventSummary[], past: boolean, today: Date) => {
  const some = events.filter((event) => isBehind(event, today) === past);
  return past ? some.toReversed() : some;
};

export function EventsScreen() {
  const { t } = useTranslation();
  const past = route.useSearch().tab === "past";
  const navigate = route.useNavigate();
  const events = useEvents();
  const me = useMe();
  const today = useToday();
  const shown = events.data && inView(events.data, past, today);
  const mayCreate = me.data?.isGuest === false;
  // with nothing ahead the way to a new one stands under the word on that
  const startsHere = mayCreate && !past && shown?.length === 0;

  return (
    <Screen
      title={t("event.title")}
      width="page"
      back={{ to: "/" }}
      action={
        mayCreate && !startsHere && !events.isPending ? (
          <Link to="/events/new" className={linkButton}>
            {t("event.new")}
          </Link>
        ) : undefined
      }
    >
      <Segments
        label={t("event.title")}
        options={[
          { value: "next", label: t("event.tabs.next") },
          { value: "past", label: t("event.tabs.past") },
        ]}
        value={past ? "past" : "next"}
        onChange={(tab) => void navigate({ search: tab === "past" ? { tab } : {}, replace: true })}
      />
      <Failure error={events.error} onRetry={() => void events.refetch()} />
      {events.isPending && <Loading shape="rowCards" />}
      {shown?.length === 0 && (
        <EmptyList
          title={t(past ? "event.nonePast" : "event.none")}
          body={t(past ? "event.nonePastHint" : mayCreate ? "event.noneHint" : "event.noneGuest")}
        >
          {startsHere && (
            <Link to="/events/new" className={linkButton}>
              {t("event.create")}
            </Link>
          )}
        </EmptyList>
      )}
      <EventRows events={shown ?? []} className="row-cards" />
    </Screen>
  );
}

function EventRows({ events, className }: { events: EventSummary[]; className?: string }) {
  return (
    <Rising className={className}>
      {events.map((event) => (
        <li key={event.id}>
          <EventRow event={event} />
        </li>
      ))}
    </Rising>
  );
}

/** What is ahead of the person, the nearest first. */
export const nextEvents = (events: EventSummary[], today: Date) => inView(events, false, today);

/** The nearest events on the home screen; it is the only way to the others. */
export function NextEvents({ events }: { events: EventSummary[] }) {
  const { t } = useTranslation();

  return (
    <Section
      id="next-events"
      title={t("event.title")}
      all={{ to: "/events", label: t("event.all") }}
    >
      {events.length === 0 && <p className="text-muted">{t("event.noneAhead")}</p>}
      <EventRows events={events.slice(0, shownOnHome)} />
    </Section>
  );
}
