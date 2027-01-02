import type { Group } from "@present/contracts";
import { getRouteApi } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { isRefusal } from "../../api/client.js";
import { useGroup } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { NotFound } from "../shell/not-found.js";
import { Screen } from "../shell/screen.js";
import { Avatar } from "../ui/avatar.js";
import { row } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { GroupSettings, LeaveGroup } from "./group-settings.js";
import { InviteSheet } from "./invite-sheet.js";
import { MemberActions } from "./member-actions.js";
import { mayRevoke, showsMemberActions, showsSettings } from "./permissions.js";
import { PersonLine } from "./person-line.js";

const route = getRouteApi("/app/groups/$groupId");

export function GroupScreen() {
  const { groupId } = route.useParams();
  const group = useGroup(groupId);
  if (isRefusal(group.error)) return <NotFound />;
  if (!group.data && !group.error) return <Loading shape="rows" titled />;
  return (
    <>
      <Failure error={group.error} onRetry={() => void group.refetch()} />
      {/* what was read stays, and with it what is being changed */}
      {group.data && <Members group={group.data} />}
    </>
  );
}

function Members({ group }: { group: Group }) {
  const { t } = useTranslation();
  const me = useMe();
  const account = me.data && !me.data.isGuest;

  return (
    <Screen
      title={`${group.emoji} ${group.name}`}
      back={{ to: "/people" }}
      action={showsSettings(group.role) ? <GroupSettings group={group} /> : undefined}
      beside={
        <>
          <Rising className="mb-4">
            {group.members.map((member) => (
              <Member key={member.userId} group={group} member={member} />
            ))}
          </Rising>
          {account && group.role !== "owner" && (
            <LeaveGroup groupId={group.id} userId={me.data.id} />
          )}
        </>
      }
    >
      <p className="mb-4 text-muted">{t("people.total", { count: group.members.length })}</p>
      {account && <InviteSheet groupId={group.id} mayRevoke={mayRevoke(me.data.id, group.role)} />}
    </Screen>
  );
}

function Member({ group, member }: { group: Group; member: Group["members"][number] }) {
  const { t } = useTranslation();

  return (
    <li className={row}>
      <Avatar person={member} className="size-11" />
      <PersonLine person={member}>
        <span className="block text-small text-muted">{t(`group.roles.${member.role}`)}</span>
      </PersonLine>
      {showsMemberActions(group.role, member.role) && (
        <MemberActions group={group} member={member} />
      )}
    </li>
  );
}
