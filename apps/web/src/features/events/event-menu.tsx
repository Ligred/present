import type { EventDetails } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { usePeople } from "../../api/groups.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { PeopleChoice, shownAmong } from "../ui/people-choice.js";
import { Sheet } from "../ui/sheet.js";
import { Step } from "../wishlists/step.js";
import { EventFields, useEventFields } from "./event-fields.js";

type StepName = "menu" | "edit" | "invite";

/** What the organizer can change while the event is ahead. */
export function EventMenu({ event }: { event: EventDetails }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<StepName>("menu");
  const titles = {
    menu: t("event.actions"),
    edit: t("event.edit"),
    invite: t("pool.inviteMore"),
  };

  return (
    <Sheet
      trigger="⋯"
      triggerLabel={t("event.actions")}
      className={softButton}
      title={titles[step]}
      onClosed={() => setStep("menu")}
    >
      {(close) => (
        <Step key={step}>
          {step === "menu" && (
            <>
              <button type="button" className={quietButton} onClick={() => setStep("edit")}>
                {t("event.edit")}
              </button>
              <button type="button" className={quietButton} onClick={() => setStep("invite")}>
                {t("pool.inviteMore")}
              </button>
              <CancelEvent event={event} close={close} />
            </>
          )}
          {step === "edit" && <EditEvent event={event} close={close} />}
          {step === "invite" && <InviteMore event={event} close={close} />}
        </Step>
      )}
    </Sheet>
  );
}

function EditEvent({ event, close }: { event: EventDetails; close: () => void }) {
  const { t } = useTranslation();
  const action = useAction(close);
  const fields = useEventFields(event);

  return (
    <form
      className="mb-2 space-y-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        fields.submit((body) =>
          action.mutate({ method: "PATCH", path: `events/${event.id}`, body }),
        );
      }}
    >
      <EventFields
        fields={fields}
        titleHint={t(event.santa ? "event.santaName" : "event.occasionName")}
      />
      <p className="text-small text-muted">{t("event.fixed")}</p>
      <button type="submit" className={primaryButton} disabled={action.isPending}>
        {t("list.save")}
      </button>
      <Failure error={action.error} />
    </form>
  );
}

/** The organizer's own people who are not in it yet: of its group, or registered ones. */
export function InviteMore({ event, close }: { event: EventDetails; close: () => void }) {
  const { t } = useTranslation();
  const action = useAction(close);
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
      className="mb-2"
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
        error={people.error}
        retry={() => void people.refetch()}
        hint={t(group ? "pool.onlyGroup" : "pool.onlyYours")}
        nobody={t("pool.nobodyElse")}
        chosen={chosen}
        onChange={setTicked}
      />
      <button
        type="submit"
        className={primaryButton}
        disabled={action.isPending || chosen.length === 0}
      >
        {t("pool.invite")}
      </button>
      <Failure error={action.error} />
    </form>
  );
}

function CancelEvent({ event, close }: { event: EventDetails; close: () => void }) {
  const { t } = useTranslation();
  const action = useAction(close);
  const question = [
    t(event.santa?.drawnAt ? "event.cancelDrawn" : "event.cancelQuestion"),
    // nobody else can have pools in an event, and whom it is for is not told that there are any
    ...(event.honoree ? [t("event.poolsGoOn")] : []),
  ];

  return (
    <>
      <Confirm
        trigger={t("event.cancel")}
        question={question.join(" ")}
        action={t("event.cancel")}
        onConfirm={() => action.mutate({ method: "DELETE", path: `events/${event.id}` })}
      />
      <Failure error={action.error} />
    </>
  );
}
