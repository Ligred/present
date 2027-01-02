import type { GroupSummary, Person } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { Screen } from "../shell/screen.js";
import { Avatar } from "../ui/avatar.js";
import { linkButton, row, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { EmptyList } from "../wishlists/empty-list.js";
import { NewGroup } from "./new-group.js";
import { PersonLine } from "./person-line.js";

export function PeopleScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const groups = useGroups();
  const people = usePeople();
  const mayCreate = me.data && !me.data.isGuest;

  return (
    <Screen
      title={t("people.title")}
      action={
        mayCreate ? <NewGroup trigger={t("people.newGroup")} className={softButton} /> : undefined
      }
      beside={people.data?.length === 0 ? undefined : <Connections />}
    >
      <Failure error={groups.error} onRetry={() => void groups.refetch()} />
      {groups.isPending && <Loading shape="rows" />}
      {groups.data?.length === 0 && (
        <EmptyList title={t("people.empty")} body={t("people.emptyHint")}>
          {mayCreate && <NewGroup trigger={t("group.create")} className={linkButton} />}
        </EmptyList>
      )}
      <Groups groups={groups.data ?? []} />
    </Screen>
  );
}

function Groups({ groups }: { groups: GroupSummary[] }) {
  const { t } = useTranslation();

  return (
    <Rising>
      {groups.map((group) => (
        <li key={group.id}>
          <Link to="/groups/$groupId" params={{ groupId: group.id }} className={row}>
            <span aria-hidden="true" className="text-heading">
              {group.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-bold break-words">{group.name}</span>
              <span className="text-small text-muted">
                {t("people.total", { count: group.memberCount })}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </Rising>
  );
}

function Connections() {
  const { t } = useTranslation();
  const people = usePeople();
  if (people.error && !people.data)
    return <Failure error={people.error} onRetry={() => void people.refetch()} />;
  if (!people.data?.length) return null;

  return (
    <section aria-labelledby="connections">
      <h2 id="connections" className="mb-2 text-title font-extrabold">
        {t("people.connections")}
      </h2>
      <Rising>
        {people.data.map((person) => (
          <Connection key={person.userId} person={person} />
        ))}
      </Rising>
    </section>
  );
}

function Connection({ person }: { person: Person }) {
  return (
    <li>
      <Link to="/people/$userId" params={{ userId: person.userId }} className={row}>
        <Avatar person={person} className="size-11" />
        <PersonLine person={person}>
          <span className="block text-small text-muted">
            {person.groups.map((group) => group.name).join(" · ")}
          </span>
        </PersonLine>
      </Link>
    </li>
  );
}
