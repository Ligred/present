import type { Person } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { Failure } from "./failure.js";
import { useNamesInShort } from "./names-in-short.js";
import { PickField } from "./pick-field.js";
import { TickList } from "./tick-list.js";
import { useUnsaved } from "./use-unsaved.js";

/** Only who is on the screen is asked: another group shows other people. */
export const shownAmong = (ticked: string[], candidates: Person[] = []) =>
  candidates.map((person) => person.userId).filter((id) => ticked.includes(id));

/** Where a guest can take part, which is only in the groups that they came to (FR-015). */
export function useGuestHint() {
  const { t } = useTranslation();

  return ({ isGuest, groups }: Person, groupId?: string | null): string | undefined => {
    const within = groupId ? groups.filter((group) => group.id === groupId) : groups;
    const names = within.map((group) => group.name).join(", ");
    return isGuest ? t("group.guestWithin", { group: names }) : undefined;
  };
}

interface Choice {
  /** Undefined until it is known. */
  candidates: Person[] | undefined;
  /** The group that they are asked in; without one, no guest is. */
  groupId: string | null;
  error: Error | null;
  retry: () => void;
  /** Why someone may be missing. */
  hint: string;
  /** Said when there is no one to choose. */
  nobody: string;
  chosen: string[];
  onChange: (chosen: string[]) => void;
}

/** The choice of who is invited, for a sheet that asks nothing else. */
export function PeopleChoice({ candidates, error, retry, nobody, ...choice }: Choice) {
  useUnsaved(choice.chosen.length > 0);
  if (!candidates) return <Failure error={error} onRetry={retry} />;
  if (!candidates.length) return <p className="text-small text-muted">{nobody}</p>;

  return <People people={candidates} {...choice} />;
}

/** The same as one field of a longer form. */
export function PeopleField({ candidates, error, retry, nobody, ...choice }: Choice) {
  const { t } = useTranslation();
  const inShort = useNamesInShort();
  const { chosen } = choice;
  useUnsaved(chosen.length > 0);
  if (!candidates) return <Failure error={error} onRetry={retry} />;
  if (!candidates.length) return <p className="text-small text-muted">{nobody}</p>;
  const names = candidates
    .filter((person) => chosen.includes(person.userId))
    .map((person) => person.displayName);

  return (
    <PickField label={t("pool.invitees")} value={inShort(names)} empty={t("common.choosePeople")}>
      <People people={candidates} {...choice} />
    </PickField>
  );
}

function People({
  people,
  groupId,
  hint,
  chosen,
  onChange,
}: { people: Person[] } & Pick<Choice, "groupId" | "hint" | "chosen" | "onChange">) {
  const { t } = useTranslation();
  const guestHint = useGuestHint();

  return (
    <>
      <p className="mb-3 text-small text-muted">{hint}</p>
      <TickList
        label={t("pool.invitees")}
        rows={people.map((person) => ({
          id: person.userId,
          label: person.displayName,
          face: person,
          hint: guestHint(person, groupId),
        }))}
        chosen={chosen}
        onChange={onChange}
      />
    </>
  );
}
