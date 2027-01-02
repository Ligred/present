import type { EventDetails, Exclusion } from "@present/contracts";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { Icon } from "../shell/icons.js";
import { Avatar } from "../ui/avatar.js";
import { iconButton, row, softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { RowWords } from "../ui/row-words.js";
import { SheetDone, SheetFooter } from "../ui/sheet-footer.js";
import { Sheet } from "../ui/sheet.js";
import { TickList } from "../ui/tick-list.js";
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

const keyOf = ([one, other]: Pair) => `${one.userId} ${other.userId}`;
const namesOf = ([one, other]: Pair) => ({ one: one.displayName, other: other.displayName });

/** Who shall not give to whom, for example a couple (US6.2). Only the organizer sees this. */
export function Exclusions({
  people,
  exclusions,
  onChange,
}: {
  people: Participant[];
  exclusions: Exclusion[];
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const pairs = toPairs(exclusions, people);

  return (
    <section aria-labelledby="exclusions">
      <div className="flex items-center justify-between gap-3">
        <h3 id="exclusions" className="text-lead font-extrabold">
          {t("santa.exclusions")}
        </h3>
        {people.length > 1 && (
          <button
            type="button"
            className="min-h-11 shrink-0 font-bold underline underline-offset-4"
            onClick={onChange}
          >
            {t("santa.change")}
          </button>
        )}
      </div>
      <p className="text-small text-muted">{t("santa.onlyYou")}</p>
      <ul>
        {pairs.map((pair) => (
          <PairRow key={keyOf(pair)} pair={pair} />
        ))}
      </ul>
    </section>
  );
}

function PairRow({ pair, children }: { pair: Pair; children?: ReactNode }) {
  const { t } = useTranslation();

  return (
    <li className={row}>
      <span className="flex">
        {pair.map((person) => (
          <span key={person.userId} className="rounded-pill border-2 border-bg not-first:-ml-3">
            <Avatar person={person} className="size-9 text-small" />
          </span>
        ))}
      </span>
      <RowWords label={t("santa.pair", namesOf(pair))} hint={t("santa.bothWays")} />
      {children}
    </li>
  );
}

/** While the draw `holds`, the organizer is told that a change undoes it. */
export function ChangeExclusions({
  open,
  onClosed,
  ...change
}: { open: boolean; onClosed: () => void } & Change) {
  const { t } = useTranslation();

  return (
    <Sheet open={open} onClosed={onClosed} title={t("santa.exclusions")}>
      {(close) => (
        <>
          <Pairs {...change} />
          <SheetDone onDone={close} />
        </>
      )}
    </Sheet>
  );
}

interface Change {
  event: EventDetails;
  exclusions: Exclusion[];
  holds: boolean;
  onSaved: () => void;
}

function Pairs({ event, exclusions, holds, onSaved }: Change) {
  const { t } = useTranslation();
  const people = event.participants;
  const pairs = toPairs(exclusions, people);
  const removing = useAction(onSaved);
  // what went wrong with one says nothing about the other
  const adding = useAction(onSaved);
  const isPending = removing.isPending || adding.isPending;
  const list = useFocusAfterRemoval<HTMLUListElement>(pairs.length);
  const save = (action: typeof adding, next: Pair[], onSuccess?: () => void) =>
    action.mutate(
      {
        method: "PUT",
        path: `events/${event.id}/exclusions`,
        body: { exclusions: toExclusions(next) },
      },
      { onSuccess },
    );

  return (
    <>
      <p className="mb-2 text-small text-muted">{t("santa.exclusionsHint")}</p>
      {pairs.length === 0 && <p className="mb-4 font-bold">{t("santa.noPairs")}</p>}
      <ul ref={list} tabIndex={-1} className="mb-4 outline-none">
        {pairs.map((pair) => (
          <PairRow key={keyOf(pair)} pair={pair}>
            <RemovePair
              pair={pair}
              holds={holds}
              busy={isPending}
              onRemove={() =>
                save(
                  removing,
                  pairs.filter((each) => each !== pair),
                )
              }
            />
          </PairRow>
        ))}
      </ul>
      <Failure error={removing.error} />
      <Sheet
        trigger={t("santa.addPair")}
        className={`${softButton} w-full`}
        title={t("santa.newPair")}
        onClosed={() => adding.reset()}
      >
        {(close) => (
          <NewPair
            people={people}
            pairs={pairs}
            holds={holds}
            busy={isPending}
            error={adding.error}
            onAdd={(pair) => save(adding, [...pairs, pair], close)}
          />
        )}
      </Sheet>
    </>
  );
}

/** Asks first only when it would undo a draw: putting the pair back does not bring that back. */
function RemovePair({
  pair,
  holds,
  busy,
  onRemove,
}: {
  pair: Pair;
  holds: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const remove = () => {
    if (!busy) onRemove();
  };

  return (
    <>
      <button
        type="button"
        className={iconButton}
        aria-label={t("santa.removePair", namesOf(pair))}
        aria-busy={busy}
        onClick={() => (holds ? setAsking(true) : remove())}
      >
        <Icon name="close" />
      </button>
      <Confirm
        open={asking}
        onClosed={() => setAsking(false)}
        title={t("santa.removePairQuestion")}
        body={`${t("santa.pair", namesOf(pair))}. ${t("santa.changesDraw")}`}
        action={t("santa.allow")}
        onConfirm={remove}
      />
    </>
  );
}

function NewPair({
  people,
  pairs,
  holds,
  busy,
  error,
  onAdd,
}: {
  people: Participant[];
  pairs: Pair[];
  holds: boolean;
  busy: boolean;
  error: Error | null;
  onAdd: (pair: Pair) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [chosen, setChosen] = useState<string[]>([]);
  const [one, other] = people.filter((person) => chosen.includes(person.userId));
  const pair: Pair | undefined = one && other && [one, other];
  const isThere = !!pair && pairs.some((each) => keyOf(each) === keyOf(pair));

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        if (pair && !isThere) onAdd(pair);
      }}
    >
      <p className="mb-3 text-small text-muted">{t("santa.choosePair")}</p>
      {holds && <p className="mb-3 rounded-button bg-soft p-4">{t("santa.changesDraw")}</p>}
      <TickList
        label={t("santa.newPair")}
        rows={people.map((person) => ({
          id: person.userId,
          label: person.displayName,
          face: person,
        }))}
        chosen={chosen}
        // of three the first one goes, so that there are two
        onChange={(next) => setChosen(next.slice(-2))}
      />
      <p role="status" className="font-bold not-empty:mt-3">
        {isThere && t("santa.pairThere")}
      </p>
      <SheetFooter
        form={formId}
        submit={t("santa.add")}
        disabled={busy || !pair || isThere}
        error={error}
      />
    </form>
  );
}
