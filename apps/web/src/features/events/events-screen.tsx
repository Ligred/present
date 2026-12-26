import type { EventSummary } from "@present/contracts";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useEvents } from "../../api/events.js";
import { useMe } from "../../api/me.js";
import { Screen } from "../shell/screen.js";
import { linkButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Segments } from "../ui/segments.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { isBehind } from "./day.js";
import { EventRow } from "./event-row.js";

const route = getRouteApi("/app/events");
const shownOnHome = 3;

/** What is ahead starts with the nearest, what is over with the latest. */
const inView = (events: EventSummary[], past: boolean) => {
  const some = events.filter((event) => isBehind(event) === past);
  return past ? some.toReversed() : some;
};

export function EventsScreen() {
  const { t } = useTranslation();
  const past = route.useSearch().tab === "past";
  const navigate = route.useNavigate();
  const events = useEvents();
  const me = useMe();
  const shown = events.data && inView(events.data, past);
  const mayCreate = me.data?.isGuest === false;

  return (
    <Screen
      title={t("event.title")}
      back={{ to: "/" }}
      action={
        mayCreate ? (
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
      {events.isPending && <Loading />}
      {shown?.length === 0 && (
        <EmptyList
          title={t(past ? "event.nonePast" : "event.none")}
          body={t(past ? "event.nonePastHint" : mayCreate ? "event.noneHint" : "event.noneGuest")}
        />
      )}
      <EventRows events={shown ?? []} />
    </Screen>
  );
}

function EventRows({ events }: { events: EventSummary[] }) {
  return (
    <ul>
      {events.map((event) => (
        <li key={event.id}>
          <EventRow event={event} />
        </li>
      ))}
    </ul>
  );
}

/** The nearest events on the home screen; it is the only way to the others. */
export function NextEvents() {
  const { t } = useTranslation();
  const events = useEvents();
  const next = inView(events.data ?? [], false);

  return (
    <section aria-labelledby="next-events" className="mb-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 id="next-events" className="text-title font-extrabold">
          {t("event.title")}
        </h2>
        <Link
          to="/events"
          aria-label={t("event.all")}
          className="flex min-h-11 min-w-11 items-center justify-center font-bold underline underline-offset-4"
        >
          {t("event.allShort")}
        </Link>
      </div>
      <Failure error={events.error} onRetry={() => void events.refetch()} />
      {events.data && next.length === 0 && <p className="text-muted">{t("event.noneAhead")}</p>}
      <EventRows events={next.slice(0, shownOnHome)} />
    </section>
  );
}
