import type { Group } from "@present/contracts";
import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { isAsleep } from "../../api/client.js";
import { useGroup } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { row } from "../ui/buttons.js";
import { GroupSettings, LeaveGroup } from "./group-settings.js";
import { InviteSheet } from "./invite-sheet.js";
import { MemberActions } from "./member-actions.js";
import { showsMemberActions, showsSettings } from "./permissions.js";
import { PersonLine } from "./person-line.js";

const route = getRouteApi("/app/groups/$groupId");

export function GroupScreen() {
  const { groupId } = route.useParams();
  const group = useGroup(groupId);
  // a sleeping server does not take away what was read and is being changed
  if (group.error && !isAsleep(group.error)) return <NotFound />;
  return group.data ? <Members group={group.data} /> : null;
}

function Members({ group }: { group: Group }) {
  const me = useMe();
  const account = me.data && !me.data.isGuest;

  return (
    <Screen
      title={`${group.emoji} ${group.name}`}
      action={showsSettings(group.role) ? <GroupSettings group={group} /> : undefined}
    >
      {account && <InviteSheet groupId={group.id} />}
      <ul className="my-4">
        {group.members.map((member) => (
          <Member key={member.userId} group={group} member={member} />
        ))}
      </ul>
      {account && group.role !== "owner" && <LeaveGroup groupId={group.id} userId={me.data.id} />}
    </Screen>
  );
}

function Member({ group, member }: { group: Group; member: Group["members"][number] }) {
  const { t } = useTranslation();

  return (
    <li className={row}>
      <PersonLine person={member}>
        <span className="block text-small text-muted">{t(`group.roles.${member.role}`)}</span>
      </PersonLine>
      {showsMemberActions(group.role, member.role) && (
        <MemberActions group={group} member={member} />
      )}
    </li>
  );
}
