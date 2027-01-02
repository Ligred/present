import type { EventDetails } from "@present/contracts";
import { Banner } from "../ui/banner.js";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useContext, useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { applyTheme, storedTheme } from "../../theme.js";
import type { Back } from "../shell/back-link.js";
import { Screen } from "../shell/screen.js";
import { Covered } from "../shell/use-page.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { DrawnAt, EventFacts, EventNotes } from "./event-notes.js";
import { Participants } from "./participants.js";
import { SantaCard } from "./santa-card.js";

/** Whether the caller is in the draw that was made, so that there is a card for them. */
export const hasCard = ({ santa, answer, state }: EventDetails) =>
  !!santa?.drawnAt && answer === "yes" && state !== "cancelled";

/** The color of the whole window, and of the bar of the phone over it, while this is shown. */
function useSantaGround() {
  const isCovered = useContext(Covered);
  useLayoutEffect(() => {
    if (isCovered) return undefined;
    const { dataset } = document.documentElement;
    dataset.ground = "santa";
    applyTheme(storedTheme());
    return () => {
      delete dataset.ground;
      applyTheme(storedTheme());
    };
  }, [isCovered]);
}

/** A drawn event for someone who takes part in it (US6.3). */
export function SantaScreen({
  event,
  drawnAt,
  myId,
  back,
}: {
  event: EventDetails;
  drawnAt: string;
  myId: string;
  back: Back;
}) {
  const { t } = useTranslation();
  useSantaGround();
  const open = event.state === "open";

  return (
    <div className="mx-auto max-w-115">
      <Screen
        title={event.title}
        back={back}
        action={open ? <TakingPart event={event} /> : undefined}
      >
        <EventFacts event={event} />
        <EventNotes event={event} myId={myId} />
        {open && event.santa?.needsRedraw && (
          <div className="mb-4">
            <Banner icon="warning" tone="warning">
              {t(event.organizing ? "santa.broken" : "santa.wait")}
            </Banner>
          </div>
        )}
        {/* a new draw closes the card, or the old name would stand on it */}
        <SantaCard key={`${event.id} ${drawnAt}`} eventId={event.id} />
        <p className="mb-1 text-center text-caption font-bold text-muted">{t("santa.secret")}</p>
        <DrawnAt at={drawnAt} className="text-center" />
        <Participants event={event} myId={myId} />
      </Screen>
    </div>
  );
}

/** The way out of the draw, which has to be made again then. */
function TakingPart({ event }: { event: EventDetails }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const router = useRouter();
  const action = useAction();
  const leave: Action = {
    icon: "close",
    label: t("event.leaveDraw"),
    danger: true,
    question: {
      title: t("event.leaveDrawQuestion.title"),
      body: t("event.leaveDrawQuestion.body"),
      action: t("event.leaveDrawAction"),
    },
    run: async () => {
      await action.mutateAsync({
        method: "PUT",
        path: `events/${event.id}/rsvp`,
        body: { answer: "no" },
      });
      // there is no card anymore, and an organizer came to it from the event
      if (event.organizing && router.history.canGoBack()) return router.history.back();
      void navigate({ to: "/events/$eventId", params: { eventId: event.id }, replace: true });
    },
    said: "left",
  };

  return <ActionMenu label={t("event.part")} actions={[leave]} />;
}
