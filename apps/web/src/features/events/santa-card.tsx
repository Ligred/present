import type { Giftee } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { useGiftee } from "../../api/events.js";
import { primaryButton } from "../auth/field.js";
import { Avatar } from "../ui/avatar.js";
import { softButton } from "../ui/buttons.js";
import { Confetti } from "../ui/confetti.js";
import { Failure } from "../ui/failure.js";
import { Photo } from "../wishlists/photo.js";

/** The same size on both sides, so that nothing jumps when it turns. */
const side =
  "paper flex min-h-105 w-full flex-col items-center justify-center gap-2.5 rounded-sheet bg-bg p-4.5 text-center text-ink shadow-santa lg:min-h-110";

/**
 * Whom the person gives to (US6.3). Closed until it is touched, because someone may be looking at
 * the screen too: until then the name is neither here nor asked for.
 */
export function SantaCard({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const [celebrated, setCelebrated] = useState(false);
  const card = useRef<HTMLElement>(null);
  const cover = useRef<HTMLButtonElement>(null);
  /** The button that was pressed is gone then, so the keyboard goes to what took its place. */
  const turn = (open: boolean) => {
    flushSync(() => setShown(open));
    (open ? card : cover).current?.focus({ preventScroll: true });
  };

  return (
    <section ref={card} tabIndex={-1} aria-label={t("santa.card")} className="mb-6 outline-none">
      {/* always there, so that a screen reader hears who it is */}
      <div role="status">{shown && <Opened eventId={eventId} isFirst={!celebrated} />}</div>
      {shown ? (
        <button
          type="button"
          className={`${softButton} mt-3 w-full`}
          onClick={() => {
            setCelebrated(true);
            turn(false);
          }}
        >
          {t("santa.hide")}
        </button>
      ) : (
        <button
          ref={cover}
          type="button"
          className={`${side} animate-breathe`}
          onClick={() => turn(true)}
        >
          <span aria-hidden="true" className="text-[7.5rem] leading-none font-extrabold text-santa">
            ?
          </span>
          <span className="text-title font-extrabold">{t("santa.whom")}</span>{" "}
          <span className="text-caption font-bold text-muted">{t("santa.alone")}</span>
        </button>
      )}
    </section>
  );
}

function Opened({ eventId, isFirst }: { eventId: string; isFirst: boolean }) {
  const { t } = useTranslation();
  const { data, error, refetch } = useGiftee(eventId);
  if (!data) {
    return (
      <div className={`${side} animate-flip`}>
        {error ? <Failure error={error} onRetry={() => void refetch()} /> : t("common.loading")}
      </div>
    );
  }

  return (
    <div className={`${side} animate-flip`}>
      {data.giftee ? (
        <MyGiftee giftee={data.giftee} lists={data.lists} isFirst={isFirst} />
      ) : (
        <p className="text-lead font-extrabold">{t("santa.nobody")}</p>
      )}
    </div>
  );
}

/** Who it is, and the way to what they wish for. */
function MyGiftee({
  giftee,
  lists,
  isFirst,
}: {
  giftee: NonNullable<Giftee["giftee"]>;
  lists: Giftee["lists"];
  isFirst: boolean;
}) {
  const { t } = useTranslation();

  return (
    <>
      {isFirst && <Confetti />}
      <Avatar person={giftee} className="size-24 text-hero" />
      <p className="font-bold text-muted">{t("santa.giftee")}</p>
      <p className="w-full text-[2.5rem] leading-tight font-extrabold tracking-tight wrap-anywhere">
        {giftee.displayName}
      </p>
      <Strip urls={lists[0]?.covers ?? []} />
      {lists.length === 0 && <p className="font-bold text-muted">{t("santa.noLists")}</p>}
      <ul className="w-full space-y-2">
        {lists.map((list) => (
          <li key={list.id}>
            <Link
              to="/lists/$listId"
              params={{ listId: list.id }}
              className={`${primaryButton} yielding flex items-center justify-center py-2 wrap-anywhere`}
            >
              {lists.length === 1
                ? t("santa.openList")
                : t("gifting.toList", { title: list.title })}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

const columns = ["grid-cols-1", "grid-cols-[1.4fr_1fr]", "grid-cols-[1.4fr_1fr_1fr]"];

/** Up to three pictures of what they wish for, the first one wider. */
function Strip({ urls }: { urls: string[] }) {
  const some = urls.slice(0, columns.length);
  if (some.length === 0) return null;

  return (
    <span
      className={`grid h-32 w-full gap-[3px] overflow-hidden rounded-photo lg:h-27.5 ${columns[some.length - 1]}`}
    >
      {some.map((url, index) => (
        // two wishes may share a picture, and the order is all that tells them apart
        // oxlint-disable-next-line react/no-array-index-key
        <Photo key={`${index}-${url}`} url={url} className="min-h-0 min-w-0" />
      ))}
    </span>
  );
}
