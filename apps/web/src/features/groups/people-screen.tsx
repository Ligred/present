import type { GroupSummary, Person } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { soonDays } from "../home/closest.js";
import { Screen } from "../shell/screen.js";
import { useToday } from "../shell/use-today.js";
import { Avatar } from "../ui/avatar.js";
import { linkButton, row, softButton } from "../ui/buttons.js";
import { Faces } from "../ui/faces.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { Photo } from "../wishlists/photo.js";
import { daysLeft, nextBirthday } from "./birthday.js";
import { groupInShort } from "./group-words.js";
import { NewGroup } from "./new-group.js";
import { BirthdayDate, PersonLine } from "./person-line.js";

export function PeopleScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const groups = useGroups();
  const people = usePeople();
  const mayCreate = me.data && !me.data.isGuest;

  return (
    <Screen
      title={t("people.title")}
      width="columns"
      action={
        mayCreate ? <NewGroup trigger={t("people.newGroup")} className={softButton} /> : undefined
      }
    >
      {groups.data?.length === 0 ? (
        <EmptyList title={t("people.empty")} body={t("people.emptyHint")}>
          {mayCreate && <NewGroup trigger={t("group.create")} className={linkButton} />}
        </EmptyList>
      ) : (
        // both scroll with the page: many groups are higher than a window
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-10">
          <div className="min-w-0">
            <Failure error={groups.error} onRetry={() => void groups.refetch()} />
            {groups.isPending && <Loading shape="groups" />}
            <Rising className="space-y-4">
              {groups.data?.map((group) => (
                <li key={group.id}>
                  <GroupCard group={group} />
                </li>
              ))}
            </Rising>
          </div>
          <Connections />
        </div>
      )}
    </Screen>
  );
}

function GroupCard({ group }: { group: GroupSummary }) {
  const { t } = useTranslation();

  return (
    <Link
      to="/groups/$groupId"
      params={{ groupId: group.id }}
      className="block rounded-card bg-soft p-1.5 transition-transform duration-250 ease-sheet hover:-translate-y-1"
    >
      {group.covers.length > 0 && <Strip photos={group.covers} />}
      <span className="flex items-center gap-3 px-3 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-bold break-words">
            <span aria-hidden="true">{group.emoji}</span> {group.name}
          </span>
          <span className="block text-small text-muted">
            {groupInShort(t, group.memberCount, group.role)}
          </span>
        </span>
        <Faces people={group.faces} />
      </span>
    </Link>
  );
}

const columns = ["grid-cols-1", "grid-cols-[1.4fr_1fr]", "grid-cols-[1.4fr_1fr_1fr]"];

/** Up to three photos side by side, the first one wider. */
function Strip({ photos }: { photos: string[] }) {
  return (
    <span
      className={`grid h-32 gap-0.75 overflow-hidden rounded-photo ${columns[photos.length - 1]}`}
    >
      {photos.map((url, index) => (
        // two wishes may share a picture, and the order is all that tells them apart
        // oxlint-disable-next-line react/no-array-index-key
        <Photo key={`${index}-${url}`} url={url} className="min-w-0" />
      ))}
    </span>
  );
}

function Connections() {
  const { t } = useTranslation();
  const people = usePeople();
  if (people.error && !people.data)
    return <Failure error={people.error} onRetry={() => void people.refetch()} />;
  if (!people.data?.length) return null;

  return (
    <section aria-labelledby="connections" className="min-w-0">
      <h2 id="connections" className="mb-2 text-title font-extrabold">
        {t("people.connections")}
      </h2>
      <Rising>
        {people.data.map((person) => (
          <li key={person.userId}>
            <Connection person={person} />
          </li>
        ))}
      </Rising>
    </section>
  );
}

function Connection({ person }: { person: Person }) {
  const { birthday } = person;

  return (
    <Link to="/people/$userId" params={{ userId: person.userId }} className={row}>
      <Avatar person={person} className="size-11" />
      <PersonLine person={person}>
        <span className="block text-small break-words text-muted">
          {person.groups.map((group) => group.name).join(", ")}
        </span>
        {birthday && (
          <span className="block text-small text-muted">
            <BirthdayDate birthday={birthday} />
          </span>
        )}
      </PersonLine>
      {birthday && <Soon birthday={birthday} />}
    </Link>
  );
}

/** How many days are left, once there are few enough to think of a gift. */
function Soon({ birthday }: { birthday: NonNullable<Person["birthday"]> }) {
  const { t } = useTranslation();
  const { days } = nextBirthday(birthday, useToday());

  return (
    days <= soonDays && (
      <span className="shrink-0 rounded-pill bg-soft px-3 py-1 text-caption font-bold text-hot">
        {daysLeft(t, days)}
      </span>
    )
  );
}
