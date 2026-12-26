import type { PoolInvitee } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { usePoolInvitees } from "../../api/pools.js";
import { Failure } from "../ui/failure.js";
import { Tick, toggled } from "../ui/tick.js";

type PersonCandidate = Pick<PoolInvitee, "userId" | "displayName" | "isGuest">;

/** What a pool is for, as far as it decides who can be asked to join. */
interface PoolSubject {
  recipientId: string | undefined;
  /** Without one, it is for something that is on no list. */
  itemId: string | undefined;
}

/**
 * The people the caller can invite: their own, and only those who can read the wish. With a
 * group, only its members, and only then guests (FR-015).
 */
export function usePoolCandidates({ recipientId, itemId }: PoolSubject) {
  const people = usePeople();
  const readers = usePoolInvitees(itemId);
  const canRead = new Set(readers.data?.map((reader) => reader.userId));
  const ready = itemId === undefined || readers.data;
  const known = ready
    ? people.data?.filter(
        (person) =>
          person.userId !== recipientId && (itemId === undefined || canRead.has(person.userId)),
      )
    : undefined;
  return {
    /** Undefined until it is known. */
    within: (groupId: string | null) =>
      known?.filter((person) =>
        groupId ? person.groups.some((group) => group.id === groupId) : !person.isGuest,
      ),
    error: people.error ?? readers.error,
    retry: () => {
      void people.refetch();
      if (itemId !== undefined) void readers.refetch();
    },
  };
}

/** Only who is on the screen is asked: another group shows other people. */
export const shownAmong = (ticked: string[], candidates: PersonCandidate[] = []) =>
  candidates.map((person) => person.userId).filter((id) => ticked.includes(id));

/** Why someone may be missing from the choice. */
export function hintFor(isWish: boolean, groupId: string | null) {
  if (isWish) return groupId ? "pool.onlyGroupReaders" : "pool.onlyReaders";
  return groupId ? "pool.onlyGroup" : "pool.onlyYours";
}

/** The choice of who is asked to join. */
export function PoolPeople({
  candidates,
  error,
  retry,
  hint,
  nobody,
  chosen,
  onChange,
}: Pick<ReturnType<typeof usePoolCandidates>, "error" | "retry"> & {
  candidates: PersonCandidate[] | undefined;
  hint: ReturnType<typeof hintFor>;
  /** Said when there is no one to choose. */
  nobody: "pool.nobody" | "pool.nobodyInGroup" | "pool.nobodyElse";
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const { t } = useTranslation();

  return (
    <fieldset className="mb-4">
      <legend className="mb-1 font-extrabold">{t("pool.invitees")}</legend>
      <Failure error={error} onRetry={retry} />
      {candidates && (
        <>
          <p className="mb-2 text-small text-muted">{t(candidates.length ? hint : nobody)}</p>
          <div className="rounded-card bg-soft px-4 empty:hidden">
            {candidates.map((person) => (
              <Tick
                key={person.userId}
                label={person.displayName}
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
