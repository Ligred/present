import type { Person } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { Failure } from "./failure.js";
import { Tick, toggled } from "./tick.js";
import { useUnsaved } from "./use-unsaved.js";

type Candidate = Pick<Person, "userId" | "displayName" | "avatarUrl" | "isGuest">;

/** Only who is on the screen is asked: another group shows other people. */
export const shownAmong = (ticked: string[], candidates: Candidate[] = []) =>
  candidates.map((person) => person.userId).filter((id) => ticked.includes(id));

/** The choice of who is invited. */
export function PeopleChoice({
  candidates,
  error,
  retry,
  hint,
  nobody,
  chosen,
  onChange,
}: {
  /** Undefined until it is known. */
  candidates: Candidate[] | undefined;
  error: Error | null;
  retry: () => void;
  /** Why someone may be missing. */
  hint: string;
  /** Said when there is no one to choose. */
  nobody: string;
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const { t } = useTranslation();
  useUnsaved(chosen.length > 0);

  return (
    <fieldset className="mb-4">
      <legend className="mb-1 font-extrabold">{t("pool.invitees")}</legend>
      <Failure error={error} onRetry={retry} />
      {candidates && (
        <>
          <p className="mb-2 text-small text-muted">{candidates.length ? hint : nobody}</p>
          <div className="rounded-card bg-soft px-4 empty:hidden">
            {candidates.map((person) => (
              <Tick
                key={person.userId}
                label={person.displayName}
                face={person}
                hint={person.isGuest ? t("group.guest") : undefined}
                checked={chosen.includes(person.userId)}
                onChange={() => onChange(toggled(chosen, person.userId))}
              />
            ))}
          </div>
        </>
      )}
    </fieldset>
  );
}
