import type { EventDetails, Exclusion } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { primaryButton } from "../auth/field.js";
import { row, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Select } from "../ui/select.js";
import { Sheet } from "../ui/sheet.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";

type Participant = EventDetails["participants"][number];
type Pair = [Participant, Participant];

/** Each two people once: here an exclusion always holds both ways. */
function toPairs(exclusions: Exclusion[], people: Participant[]): Pair[] {
  const excluded = new Set(
    exclusions.flatMap(({ giverId, receiverId }) => [
      `${giverId} ${receiverId}`,
      `${receiverId} ${giverId}`,
    ]),
  );
  return people.flatMap((one, index) =>
    people
      .slice(index + 1)
      .filter((other) => excluded.has(`${one.userId} ${other.userId}`))
      .map((other): Pair => [one, other]),
  );
}

const toExclusions = (pairs: Pair[]): Exclusion[] =>
  pairs.flatMap(([{ userId: one }, { userId: other }]) => [
    { giverId: one, receiverId: other },
    { giverId: other, receiverId: one },
  ]);

/** Who shall not give to whom, for example a couple (US6.2). Only the organizer sees this. */
export function Exclusions({
  event,
  exclusions,
  drawn,
}: {
  event: EventDetails;
  exclusions: Exclusion[];
  drawn: boolean;
}) {
  const { t } = useTranslation();
  const people = event.participants;
  const pairs = toPairs(exclusions, people);
  const action = useAction();
  const list = useFocusAfterRemoval<HTMLUListElement>(pairs.length);
  const save = (next: Pair[], onSuccess?: () => void) =>
    action.mutate(
      {
        method: "PUT",
        path: `events/${event.id}/exclusions`,
        body: { exclusions: toExclusions(next) },
      },
      { onSuccess: () => onSuccess?.() },
    );

  return (
    <section aria-labelledby="exclusions">
      <h3 id="exclusions" className="font-extrabold">
        {t("santa.exclusions")}
      </h3>
      <p className="mb-2 text-small text-muted">{t("santa.exclusionsHint")}</p>
      <ul ref={list} tabIndex={-1} className="mb-2 outline-none">
        {pairs.map((pair) => {
          const names = { one: pair[0].displayName, other: pair[1].displayName };
          return (
            <li key={`${pair[0].userId} ${pair[1].userId}`} className={row}>
              <span className="min-w-0 flex-1 break-words">{t("santa.pair", names)}</span>
              <button
                type="button"
                className={softButton}
                aria-label={t("santa.removePair", names)}
                aria-busy={action.isPending}
                onClick={() => {
                  if (!action.isPending) save(pairs.filter((each) => each !== pair));
                }}
              >
                {t("santa.allow")}
              </button>
            </li>
          );
        })}
      </ul>
      <Failure error={action.error} />
      {people.length > 1 && (
        <Sheet trigger={t("santa.addPair")} className={softButton} title={t("santa.newPair")}>
          {(close) => (
            <NewPair
              people={people}
              drawn={drawn}
              busy={action.isPending}
              error={action.error}
              onAdd={(pair) => save([...pairs, pair], close)}
            />
          )}
        </Sheet>
      )}
    </section>
  );
}

function NewPair({
  people,
  drawn,
  busy,
  error,
  onAdd,
}: {
  people: Participant[];
  drawn: boolean;
  busy: boolean;
  error: Error | null;
  onAdd: (pair: Pair) => void;
}) {
  const { t } = useTranslation();
  const [oneId, setOne] = useState(people[0]?.userId ?? "");
  const [otherId, setOther] = useState(people[1]?.userId ?? "");
  const one = people.find((person) => person.userId === oneId);
  const other = people.find((person) => person.userId === otherId);
  const options = people.map((person) => (
    <option key={person.userId} value={person.userId}>
      {person.displayName}
    </option>
  ));

  return (
    <form
      className="mb-2 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (one && other && one !== other) onAdd([one, other]);
      }}
    >
      <Select label={t("santa.one")} value={oneId} onChange={setOne}>
        {options}
      </Select>
      <Select label={t("santa.other")} value={otherId} onChange={setOther}>
        {options}
      </Select>
      <p className="text-small text-muted">
        {t(one === other ? "santa.twoPeople" : "santa.bothWays")}
      </p>
      {drawn && <p className="rounded-button bg-soft p-4">{t("santa.changesDraw")}</p>}
      <button type="submit" className={primaryButton} disabled={busy || one === other}>
        {t("santa.add")}
      </button>
      <Failure error={error} />
    </form>
  );
}
