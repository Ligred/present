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
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { GroupInvites } from "./group-invites.js";
import { GroupMenu } from "./group-menu.js";
import { groupInShort } from "./group-words.js";
import { InviteSheet } from "./invite-sheet.js";
import { MemberActions } from "./member-actions.js";
import { showsMemberActions } from "./permissions.js";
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
      {group.data && <Details group={group.data} />}
    </>
  );
}

function Details({ group }: { group: Group }) {
  const { t } = useTranslation();
  const me = useMe().data;
  // a guest invites nobody, and has no other place to go to
  const account = me && !me.isGuest ? me : undefined;

  return (
    <Screen
      title={`${group.emoji} ${group.name}`}
      back={{ to: "/people" }}
      action={account && <GroupMenu group={group} myId={account.id} />}
      beside={
        <>
          <Members group={group} myId={me?.id} />
          {account && <GroupInvites group={group} myId={account.id} />}
        </>
      }
    >
      <p className="-mt-2 mb-4 text-muted">{groupInShort(t, group.members.length, group.role)}</p>
      {account && <InviteSheet group={group} />}
    </Screen>
  );
}

function Members({ group, myId }: { group: Group; myId: string | undefined }) {
  const { t } = useTranslation();
  const list = useFocusAfterRemoval<HTMLUListElement>(group.members.length);

  return (
    <section aria-labelledby="members" className="mb-6">
      <h2 id="members" className="mb-2 text-title font-extrabold">
        {t("pool.members")}
      </h2>
      <Rising ref={list} tabIndex={-1} className="outline-none">
        {group.members.map((member) => (
          <Member key={member.userId} group={group} member={member} isMe={member.userId === myId} />
        ))}
      </Rising>
    </section>
  );
}

function Member({
  group,
  member,
  isMe,
}: {
  group: Group;
  member: Group["members"][number];
  isMe: boolean;
}) {
  const { t } = useTranslation();

  return (
    <li className={`${row} relative`}>
      <Avatar person={member} className="size-11" />
      <PersonLine person={member} isMe={isMe} leads={!isMe}>
        <span className="block text-small text-muted">
          {t(member.isGuest ? "group.noEmail" : `group.roles.${member.role}`)}
        </span>
      </PersonLine>
      {!isMe && showsMemberActions(group.role, member.role) && (
        // over the link that the rest of the row is
        <span className="relative">
          <MemberActions group={group} member={member} />
        </span>
      )}
    </li>
  );
}
