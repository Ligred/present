import type { GroupSummary, Person } from "@present/contracts";
import { Link, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useCreateGroup, useGroups, usePeople } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { Screen } from "../shell/screen.js";
import { row, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { GroupForm } from "./group-form.js";
import { PersonLine } from "./person-line.js";

export function PeopleScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const groups = useGroups();

  return (
    <Screen
      title={t("people.title")}
      action={me.data && !me.data.isGuest ? <NewGroup /> : undefined}
    >
      <Failure error={groups.error} />
      {groups.data?.length === 0 && <p className="text-muted">{t("people.empty")}</p>}
      <Groups groups={groups.data ?? []} />
      <Connections />
    </Screen>
  );
}

function NewGroup() {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateGroup();

  return (
    <Sheet trigger={t("people.newGroup")} className={softButton} title={t("people.newGroup")}>
      {() => (
        <>
          <GroupForm
            initial={{ name: "", emoji: "" }}
            submit={t("group.create")}
            busy={create.isPending}
            onSubmit={(values) =>
              create.mutate(values, {
                onSuccess: (group) =>
                  void router.navigate({ to: "/groups/$groupId", params: { groupId: group.id } }),
              })
            }
          />
          <Failure error={create.error} />
        </>
      )}
    </Sheet>
  );
}

function Groups({ groups }: { groups: GroupSummary[] }) {
  const { t } = useTranslation();

  return (
    <ul className="mb-6">
      {groups.map((group) => (
        <li key={group.id}>
          <Link to="/groups/$groupId" params={{ groupId: group.id }} className={row}>
            <span aria-hidden="true" className="text-heading">
              {group.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-bold break-words">{group.name}</span>
              <span className="text-small text-muted">
                {t("people.members", { total: group.memberCount })}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Connections() {
  const { t } = useTranslation();
  const people = usePeople();
  if (!people.data?.length) return null;

  return (
    <section aria-labelledby="connections">
      <h2 id="connections" className="mb-2 text-title font-extrabold">
        {t("people.connections")}
      </h2>
      <ul>
        {people.data.map((person) => (
          <Connection key={person.userId} person={person} />
        ))}
      </ul>
    </section>
  );
}

function Connection({ person }: { person: Person }) {
  return (
    <li className={row}>
      <PersonLine person={person}>
        <span className="block text-small text-muted">
          {person.groups.map((group) => group.name).join(" · ")}
        </span>
      </PersonLine>
    </li>
  );
}
