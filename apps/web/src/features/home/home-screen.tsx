import type { EventSummary, GroupSummary, Me, Person } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isRefusal } from "../../api/client.js";
import { useEvents } from "../../api/events.js";
import { useGifts } from "../../api/gifts.js";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { usePools } from "../../api/pools.js";
import { GuestNotice, NameNotice } from "../account/notices.js";
import { daysUntil } from "../events/day.js";
import { NextEvents, nextEvents } from "../events/events-screen.js";
import { InviteSheet } from "../groups/invite-sheet.js";
import { NewGroup } from "../groups/new-group.js";
import { BirthdayLine, PersonLine } from "../groups/person-line.js";
import { Columns } from "../shell/columns.js";
import { Screen } from "../shell/screen.js";
import { useToday } from "../shell/use-today.js";
import { Avatar } from "../ui/avatar.js";
import { linkButton, row, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { Section } from "../ui/section.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { NewItem } from "../wishlists/new-item.js";
import { closest, soonDays } from "./closest.js";
import { Giving } from "./giving.js";
import { NextBirthday } from "./next-birthday.js";

const groupsShown = 6;
const peopleShown = 4;

/** What a read holds; nothing that was remembered once the person may not read it any more. */
const readable = <Row,>({ data, error }: { data: Row[] | undefined; error: Error | null }) =>
  isRefusal(error) ? [] : data;

/** What comes next and what there is to do about it; the tabs have the whole of each part. */
export function HomeScreen() {
  const reads = {
    me: useMe(),
    groups: useGroups(),
    people: usePeople(),
    events: useEvents(),
    gifts: useGifts(),
    pools: usePools(),
  };
  const all = Object.values(reads);
  const today = useToday();
  // all at once, so nothing moves under a finger while the rest arrives
  if (all.some((read) => read.isPending)) return <Loading shape="home" />;
  // a guest whose group is gone may read nothing but themselves, which is no failure
  const failed = all.filter((read) => read.error && !isRefusal(read.error));

  return (
    <Home
      today={today}
      me={reads.me.data}
      groups={readable(reads.groups)}
      people={readable(reads.people)}
      ahead={nextEvents(readable(reads.events) ?? [], today)}
      giving={
        <Giving
          // the order is settled by a fresh answer, not by what is remembered
          key={String(reads.gifts.isFetchedAfterMount)}
          gifts={readable(reads.gifts) ?? []}
          pools={readable(reads.pools) ?? []}
        />
      }
      failure={
        <Failure
          error={failed[0]?.error ?? null}
          onRetry={() => void Promise.all(failed.map((read) => read.refetch()))}
        />
      }
    />
  );
}

function Home({
  today,
  me,
  groups,
  people,
  ahead,
  giving,
  failure,
}: {
  today: Date;
  me: Me | undefined;
  /** Unknown when they could not be read, which is not the same as none. */
  groups: GroupSummary[] | undefined;
  people: Person[] | undefined;
  ahead: EventSummary[];
  giving: ReactNode;
  failure: ReactNode;
}) {
  const { t } = useTranslation();
  const { next, others } = closest(people ?? [], today);
  const rest = (
    <>
      <Start me={me} groups={groups} people={people} />
      {giving}
      <Ahead events={ahead} isAlone={groups?.length === 0} />
      <Groups groups={groups ?? []} />
      <Closest people={others} />
    </>
  );

  return (
    <Screen
      title={titleFor(t, !!next || ahead.some((event) => isSoon(event, today)), me)}
      action={me && <ProfileLink me={me} />}
      width={next ? "columns" : "column"}
    >
      <GuestNotice />
      <NameNotice />
      {failure}
      {next ? <Columns left={<NextBirthday person={next} />}>{rest}</Columns> : rest}
    </Screen>
  );
}

/** With nobody to plan anything with there is no need to say that nothing is planned. */
const Ahead = ({ events, isAlone }: { events: EventSummary[]; isAlone: boolean }) =>
  isAlone && events.length === 0 ? null : <NextEvents events={events} />;

const isSoon = ({ state, date }: EventSummary, today: Date) =>
  state !== "cancelled" && daysUntil(date, today) <= soonDays;

function titleFor(t: TFunction, isBusy: boolean, me: Me | undefined) {
  if (isBusy) return t("home.soon");
  return me?.displayName ? t("home.hello", { name: me.displayName }) : t("home.helloYou");
}

function ProfileLink({ me }: { me: Me }) {
  const { t } = useTranslation();

  return (
    <Link to="/profile" aria-label={t("nav.profile")} className="shrink-0 rounded-pill">
      <Avatar person={{ ...me, userId: me.id }} className="size-11 text-lead" />
    </Link>
  );
}

/** For someone who has nobody here yet: nobody sees their wishes, and they see nobody's. */
function Start({
  me,
  groups,
  people,
}: {
  me: Me | undefined;
  groups: GroupSummary[] | undefined;
  people: Person[] | undefined;
}) {
  const { t } = useTranslation();
  if (!me || !groups || people?.length !== 0) return null;
  const [group] = groups;
  if (me.isGuest) {
    return group ? null : <EmptyList title={t("home.noGroup")} body={t("home.noGroupHint")} />;
  }

  return (
    <EmptyList title={t("home.start")} body={t(group ? "home.inviteHint" : "home.startHint")}>
      {group ? (
        <InviteSheet group={group} />
      ) : (
        <NewGroup trigger={t("group.create")} className={linkButton} />
      )}
      <NewItem trigger={t("item.addTo")} className={softButton} />
    </EmptyList>
  );
}

function Groups({ groups }: { groups: GroupSummary[] }) {
  const { t } = useTranslation();
  if (!groups.length) return null;

  return (
    <Section
      id="home-groups"
      title={t("home.groups")}
      all={{ to: "/people", label: t("home.allGroups") }}
    >
      <ul className="flex flex-wrap gap-2">
        {groups.slice(0, groupsShown).map((group) => (
          <li key={group.id} className="max-w-full">
            <Link
              to="/groups/$groupId"
              params={{ groupId: group.id }}
              className="flex min-h-11 items-center gap-2 rounded-pill bg-soft px-4 text-small font-extrabold"
            >
              <span aria-hidden="true">{group.emoji}</span>
              <span className="line-clamp-1 break-all">{group.name}</span>
              <span aria-hidden="true" className="text-muted">
                {group.memberCount}
              </span>
              <span className="sr-only">{t("people.total", { count: group.memberCount })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Closest({ people }: { people: Person[] }) {
  const { t } = useTranslation();
  if (!people.length) return null;

  return (
    <Section
      id="home-people"
      title={t("home.people")}
      all={{ to: "/people", label: t("home.allPeople") }}
    >
      <Rising>
        {people.slice(0, peopleShown).map((person) => (
          <li key={person.userId}>
            <Link to="/people/$userId" params={{ userId: person.userId }} className={row}>
              <Avatar person={person} className="size-12 text-lead" />
              <PersonLine person={person}>
                {person.birthday && <BirthdayLine birthday={person.birthday} />}
              </PersonLine>
            </Link>
          </li>
        ))}
      </Rising>
    </Section>
  );
}
