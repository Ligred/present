import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Avatar } from "../ui/avatar.js";
import { row, softButton } from "../ui/buttons.js";
import { Sheet } from "../ui/sheet.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { Rising } from "../ui/rising.js";
import { InviteMore } from "./event-menu.js";
import { Tag } from "./tag.js";

type Participant = EventDetails["participants"][number];

/** Who is invited and what they said (US6.1), and last who has not said anything. */
export function Participants({
  event,
  myId,
  mayChange = false,
}: {
  event: EventDetails;
  myId: string;
  mayChange?: boolean;
}) {
  const { t } = useTranslation();
  const isSilent = (person: Participant) => person.answer === "invited";
  const participants = event.participants.toSorted(
    (one, other) => Number(isSilent(one)) - Number(isSilent(other)),
  );
  const list = useFocusAfterRemoval<HTMLUListElement>(participants.length);
  const kind = event.santa ? "santa" : "occasion";

  return (
    <section aria-labelledby="participants">
      <h2 id="participants" className="mb-2 text-title font-extrabold">
        {t("pool.members")}
      </h2>
      {participants.length === 0 && <p className="mb-2 text-muted">{t("event.nobody")}</p>}
      <Rising ref={list} tabIndex={-1} className="mb-4 outline-none">
        {participants.map((person) => (
          <li key={person.userId} className={row}>
            <Avatar person={person} className="size-11" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-bold break-words">
                {person.userId === myId
                  ? t("pool.you", { name: person.displayName })
                  : person.displayName}
              </span>
              {person.isGuest && (
                <span className="block text-small text-muted">{t("group.guest")}</span>
              )}
            </span>
            <Tag tone={person.answer === "yes" ? "ok" : "plain"}>
              {t(`event.said.${kind}.${person.answer}`)}
            </Tag>
            {mayChange && person.userId !== myId && <TakeOut event={event} person={person} />}
          </li>
        ))}
      </Rising>
      {mayChange && (
        <Sheet trigger={t("pool.inviteMore")} className={softButton} title={t("pool.inviteMore")}>
          {(close) => <InviteMore event={event} close={close} />}
        </Sheet>
      )}
    </section>
  );
}

function TakeOut({ event, person }: { event: EventDetails; person: Participant }) {
  const { t } = useTranslation();
  const action = useAction();
  const name = person.displayName;
  const breaksDraw = !!event.santa?.drawnAt && person.answer === "yes";
  const remove: Action = {
    icon: "close",
    label: t("event.remove"),
    danger: true,
    question: {
      title: t("event.removeQuestion.title", { name }),
      body: t(breaksDraw ? "event.removeQuestion.fromDraw" : "event.removeQuestion.body", { name }),
      action: t("event.remove"),
    },
    run: () =>
      action.mutateAsync({
        method: "DELETE",
        path: `events/${event.id}/participants/${person.userId}`,
      }),
    said: "removed",
  };

  return <ActionMenu label={t("group.actions", { name })} actions={[remove]} />;
}
