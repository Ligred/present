import type { EventDetails } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGiftee } from "../../api/events.js";
import { Avatar } from "../ui/avatar.js";
import { Confetti } from "../ui/confetti.js";
import { Failure } from "../ui/failure.js";

type Santa = NonNullable<EventDetails["santa"]>;

/** What a participant can know of the draw: that it was, and their own giftee (US6.3). */
export function SantaCard({ event, santa }: { event: EventDetails; santa: Santa }) {
  const { t, i18n } = useTranslation();
  if (event.state === "cancelled") return null;
  if (!santa.drawnAt) {
    return event.state === "open" && !event.organizing ? (
      <p className="mb-4 rounded-button bg-soft p-4">{t("santa.notYet")}</p>
    ) : null;
  }
  const when = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(santa.drawnAt));

  const takesPart = event.answer === "yes";
  // the organizer reads it at the draw itself
  const toldToWait = takesPart && !event.organizing;

  return (
    <>
      {takesPart && <MyGiftee eventId={event.id} />}
      <p className="mb-4 text-small text-muted">{t("santa.drawnAt", { when })}</p>
      {santa.needsRedraw && event.state === "open" && toldToWait && (
        <p className="mb-4 rounded-button bg-soft p-4">{t("santa.wait")}</p>
      )}
    </>
  );
}

/** Closed until it is touched, because someone may be looking at the screen too. */
function MyGiftee({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);

  return (
    <section
      aria-label={t("santa.card")}
      className={`mb-4 flex min-h-64 flex-col items-center justify-center gap-4 rounded-card bg-santa p-6 text-center text-white ${shown ? "animate-flip" : ""}`}
    >
      {/* always there, so that a screen reader hears who it is */}
      <div role="status" className="w-full">
        {shown ? (
          <Opened eventId={eventId} />
        ) : (
          // only the words, so that the button stands still under a finger
          <p className="animate-breathe text-title font-extrabold">{t("santa.whom")}</p>
        )}
      </div>
      <button
        type="button"
        aria-expanded={shown}
        className="min-h-12 rounded-button bg-badge px-6 font-extrabold text-on-badge"
        onClick={() => setShown(!shown)}
      >
        {t(shown ? "santa.hide" : "santa.show")}
      </button>
      <p className="text-small">{t(shown ? "santa.secret" : "santa.alone")}</p>
    </section>
  );
}

/** The giftee and the way to their lists. It is asked for only when it is opened. */
function Opened({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const { data, error, refetch } = useGiftee(eventId);
  if (error && !data) {
    return (
      <div className="rounded-button bg-bg px-4 py-2 text-ink">
        <Failure error={error} onRetry={() => void refetch()} />
      </div>
    );
  }
  if (!data) return <p>{t("common.loading")}</p>;
  if (!data.giftee) return <p className="text-lead font-extrabold">{t("santa.nobody")}</p>;

  return (
    <>
      <Confetti />
      <Avatar person={data.giftee} className="mx-auto mb-3 size-24 text-heading" />
      <p className="text-small">{t("santa.giftee")}</p>
      <p className="mb-2 text-heading font-extrabold break-words">{data.giftee.displayName}</p>
      {data.lists.length === 0 && <p>{t("santa.noLists")}</p>}
      <ul>
        {data.lists.map((list) => (
          <li key={list.id}>
            <Link
              to="/lists/$listId"
              params={{ listId: list.id }}
              className="flex min-h-11 items-center justify-center font-bold wrap-anywhere underline underline-offset-4"
            >
              {t("gifting.toList", { title: list.title })}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
