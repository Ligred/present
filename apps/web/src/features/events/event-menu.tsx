import type { EventDetails } from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction, useSaving } from "../../api/change.js";
import { usePeople } from "../../api/groups.js";
import { secretSanta } from "../../i18n/locale.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { PeopleChoice, shownAmong } from "../ui/people-choice.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { Sheet } from "../ui/sheet.js";
import { BudgetField, EventFields, useEventFields } from "./event-fields.js";

/** What the organizer can change while the event is ahead. */
export function EventMenu({ event }: { event: EventDetails }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<"edit" | "invite">();
  const closed = () => setOpened(undefined);
  const cancel = useAction();
  const follows = [
    t(event.santa?.drawnAt ? "event.cancelQuestion.drawn" : "event.cancelQuestion.body"),
    // nobody else can have pools in an event, and whom it is for is not told that there are any
    ...(event.honoree ? [t("event.poolsGoOn")] : []),
  ];
  const actions: Action[] = [
    { icon: "edit", label: t("event.edit"), run: () => setOpened("edit") },
    { icon: "people", label: t("pool.inviteMore"), run: () => setOpened("invite") },
    {
      icon: "trash",
      label: t("event.cancel"),
      danger: true,
      question: {
        title: t("event.cancelQuestion.title"),
        body: follows.join(" "),
        action: t("event.cancel"),
        back: t("common.keep"),
      },
      run: () => cancel.mutateAsync({ method: "DELETE", path: `events/${event.id}` }),
      said: "cancelled",
    },
  ];

  return (
    <>
      <ActionMenu label={t("event.actions")} actions={actions} />
      <Sheet open={opened === "edit"} onClosed={closed} title={t("event.edit")}>
        {(close) => <EditEvent event={event} close={close} />}
      </Sheet>
      <Sheet open={opened === "invite"} onClosed={closed} title={t("pool.inviteMore")}>
        {(close) => <InviteMore event={event} close={close} />}
      </Sheet>
    </>
  );
}

function EditEvent({ event, close }: { event: EventDetails; close: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const action = useSaving(close);
  const fields = useEventFields(event);

  return (
    <form
      id={formId}
      className="space-y-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        fields.submit((body) =>
          action.mutate({ method: "PATCH", path: `events/${event.id}`, body }),
        );
      }}
    >
      <Fixed event={event} />
      <EventFields
        fields={fields}
        titleHint={t(event.santa ? "event.santaName" : "event.occasionName")}
      />
      <BudgetField fields={fields} />
      <SheetFooter
        form={formId}
        submit={t("list.save")}
        disabled={action.isPending}
        error={action.error}
      />
    </form>
  );
}

/** What was chosen for good when the event was made (US6.1). */
function Fixed({ event: { santa, group, honoree } }: { event: EventDetails }) {
  const { t } = useTranslation();
  const facts = [
    { label: t("event.kind"), value: santa ? secretSanta : t("event.occasion") },
    { label: t("pool.group"), value: group ? `${group.emoji} ${group.name}` : t("pool.noGroup") },
    ...(santa
      ? []
      : [{ label: t("event.whom"), value: honoree?.displayName ?? t("event.forNobody") }]),
  ];

  return (
    <div className="rounded-field bg-soft px-4 py-3">
      <dl className="space-y-2">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-caption font-bold text-muted">{label}</dt>
            <dd className="font-bold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-small text-muted">{t("event.fixed")}</p>
    </div>
  );
}

/** The organizer's own people who are not in it yet: of its group, or registered ones. */
export function InviteMore({ event, close }: { event: EventDetails; close: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const action = useSaving(close);
  const people = usePeople();
  const [ticked, setTicked] = useState<string[]>([]);
  const { group, honoree } = event;
  const there = new Set([
    honoree?.userId,
    ...event.participants.map((participant) => participant.userId),
  ]);
  const candidates = people.data?.filter(
    (person) =>
      !there.has(person.userId) &&
      (group ? person.groups.some((each) => each.id === group.id) : !person.isGuest),
  );
  const chosen = shownAmong(ticked, candidates);

  return (
    <form
      id={formId}
      onSubmit={(submitted) => {
        submitted.preventDefault();
        action.mutate({
          method: "POST",
          path: `events/${event.id}/participants`,
          body: { people: chosen },
        });
      }}
    >
      <PeopleChoice
        candidates={candidates}
        groupId={group?.id ?? null}
        error={people.error}
        retry={() => void people.refetch()}
        hint={t(group ? "pool.onlyGroup" : "pool.onlyYours")}
        nobody={t("pool.nobodyElse")}
        chosen={chosen}
        onChange={setTicked}
      />
      <SheetFooter
        form={formId}
        submit={t("pool.invite")}
        disabled={action.isPending || chosen.length === 0}
        error={action.error}
      />
    </form>
  );
}
