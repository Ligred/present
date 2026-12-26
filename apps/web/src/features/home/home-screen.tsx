import type { GroupSummary, Me, Person } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useEvents } from "../../api/events.js";
import { useGifts } from "../../api/gifts.js";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { usePools } from "../../api/pools.js";
import { GuestNotice } from "../account/guest-notice.js";
import { NextEvents, nextEvents } from "../events/events-screen.js";
import { NewGroup } from "../groups/new-group.js";
import { PersonLine } from "../groups/person-line.js";
import { Screen } from "../shell/screen.js";
import { Avatar } from "../ui/avatar.js";
import { linkButton, row, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Section } from "../ui/section.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { NewItem } from "../wishlists/new-item.js";
import { closest } from "./closest.js";
import { Giving } from "./giving.js";
import { NextBirthday } from "./next-birthday.js";

const groupsShown = 6;
const peopleShown = 4;

/** What comes next and what there is to do about it; the tabs have the whole of each part. */
export function HomeScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const groups = useGroups();
  const people = usePeople();
  const events = useEvents();
  const gifts = useGifts();
  const pools = usePools();
  const reads = [me, groups, people, events, gifts, pools];
  // all at once, so nothing moves under a finger while the rest arrives
  if (reads.some((read) => read.isPending)) return <Loading />;

  const { next, others } = closest(people.data ?? []);
  const ahead = nextEvents(events.data ?? []);
  const failed = reads.find((read) => read.error);
  const retry = () => reads.filter((read) => read.error).map((read) => read.refetch());
  const greeting = me.data?.displayName
    ? t("home.hello", { name: me.data.displayName })
    : t("home.helloYou");

  return (
    <Screen
      title={(next ?? ahead.length) ? t("home.soon") : greeting}
      action={me.data && <ProfileLink me={me.data} />}
    >
      <GuestNotice />
      <Failure error={failed?.error ?? null} onRetry={() => void retry()} />
      {next && <NextBirthday person={next} />}
      {groups.data?.length === 0 && <Start />}
      <Giving gifts={gifts.data ?? []} pools={pools.data ?? []} />
      {(ahead.length > 0 || !!groups.data?.length) && <NextEvents events={ahead} />}
      {!!groups.data?.length && <Groups groups={groups.data} />}
      {others.length > 0 && <Closest people={others} />}
    </Screen>
  );
}

function ProfileLink({ me }: { me: Me }) {
  const { t } = useTranslation();

  return (
    <Link to="/profile" aria-label={t("nav.profile")} className="shrink-0 rounded-pill">
      <Avatar person={{ ...me, userId: me.id }} className="size-11 text-lead" />
    </Link>
  );
}

/** For someone who is in no group yet: nobody sees their wishes, and they see nobody's. */
function Start() {
  const { t } = useTranslation();

  return (
    <EmptyList title={t("home.start")} body={t("home.startHint")}>
      <NewGroup trigger={t("group.create")} className={linkButton} />
      <NewItem trigger={t("item.addTo")} className={softButton} />
    </EmptyList>
  );
}

function Groups({ groups }: { groups: GroupSummary[] }) {
  const { t } = useTranslation();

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
              <span className="sr-only">{t("people.members", { total: group.memberCount })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Closest({ people }: { people: Person[] }) {
  const { t } = useTranslation();

  return (
    <Section
      id="home-people"
      title={t("home.people")}
      all={{ to: "/people", label: t("home.allPeople") }}
    >
      <ul>
        {people.slice(0, peopleShown).map((person) => (
          <li key={person.userId}>
            <Link to="/people/$userId" params={{ userId: person.userId }} className={row}>
              <Avatar person={person} className="size-12 text-lead" />
              <PersonLine person={person} />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
