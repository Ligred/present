import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { Avatar } from "../ui/avatar.js";
import { row, softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { InviteMore } from "./event-menu.js";

type Participant = EventDetails["participants"][number];

/** Who is invited and what they said (US6.1). */
export function Participants({ event, myId }: { event: EventDetails; myId: string }) {
  const { t } = useTranslation();
  const { participants, organizing } = event;
  const list = useFocusAfterRemoval<HTMLUListElement>(participants.length);
  const mayChange = organizing && event.state === "open";
  const kind = event.santa ? "santa" : "occasion";

  return (
    <section aria-labelledby="participants" className="mt-6 lg:mt-0">
      <h2 id="participants" className="mb-2 text-title font-extrabold">
        {t("pool.members")}
      </h2>
      {participants.length === 0 && <p className="mb-2 text-muted">{t("event.nobody")}</p>}
      <ul ref={list} tabIndex={-1} className="mb-4 outline-none">
        {participants.map((person) => (
          <li key={person.userId} className={row}>
            <Avatar person={person} className="size-11" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-bold break-words">
                {person.userId === myId
                  ? t("pool.you", { name: person.displayName })
                  : person.displayName}
                {person.isGuest && (
                  <span className="ml-2 rounded-pill bg-soft px-2 text-small">
                    {t("group.guest")}
                  </span>
                )}
              </span>
              <span
                className={`block text-small ${person.answer === "yes" ? "text-ok-text" : "text-muted"}`}
              >
                {t(`event.said.${kind}.${person.answer}`)}
              </span>
            </span>
            {mayChange && person.userId !== myId && <TakeOut event={event} person={person} />}
          </li>
        ))}
      </ul>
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
  const title = t("group.actions", { name: person.displayName });
  const breaksDraw = !!event.santa?.drawnAt && person.answer === "yes";

  return (
    <Sheet trigger="⋯" triggerLabel={title} className={softButton} title={title}>
      {() => (
        <>
          <Confirm
            trigger={t("event.remove")}
            question={t(breaksDraw ? "event.removeFromDraw" : "event.removeQuestion", {
              name: person.displayName,
            })}
            action={t("event.remove")}
            onConfirm={() =>
              action.mutate({
                method: "DELETE",
                path: `events/${event.id}/participants/${person.userId}`,
              })
            }
          />
          <Failure error={action.error} />
        </>
      )}
    </Sheet>
  );
}
