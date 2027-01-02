import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";

type Answer = NonNullable<EventDetails["answer"]>;

/** "Are you coming?" Whoever is in the draw is asked again before leaving it. */
export function MyAnswer({ event, answer }: { event: EventDetails; answer: Answer }) {
  const { t } = useTranslation();
  const action = useAction();
  const drawn = !!event.santa?.drawnAt;
  const say = (next: Answer) =>
    action.mutate({ method: "PUT", path: `events/${event.id}/rsvp`, body: { answer: next } });
  // shown at once, so the choice does not jump back while the answer is on its way
  const shown = action.isPending ? (action.variables.body as { answer: Answer }).answer : answer;

  if (drawn && answer === "yes") {
    return (
      <div className="mb-4">
        <Confirm
          trigger={t("event.leaveDraw")}
          title={t("event.leaveDrawQuestion.title")}
          body={t("event.leaveDrawQuestion.body")}
          action={t("event.leaveDrawAction")}
          onConfirm={() => say("no")}
        />
        <Failure error={action.error} />
      </div>
    );
  }

  return (
    <fieldset className="mb-6">
      <legend className="mb-2 font-extrabold">{t("event.question")}</legend>
      <div className="grid grid-cols-2 gap-3">
        {(["yes", "no"] as const).map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={shown === each}
            // not disabled meanwhile: that would take the keyboard away from it
            aria-busy={action.isPending}
            className="min-h-12 rounded-button bg-soft px-4 font-bold aria-pressed:bg-ink aria-pressed:text-bg"
            onClick={() => {
              if (!action.isPending && each !== answer) say(each);
            }}
          >
            {t(`event.say.${each}`)}
          </button>
        ))}
      </div>
      {drawn && <p className="mt-2 text-small text-muted">{t("event.lateYes")}</p>}
      <Failure error={action.error} />
    </fieldset>
  );
}
