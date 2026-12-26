import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { usePoolInvitees } from "../../api/pools.js";
import { Failure } from "../ui/failure.js";
import { Tick, toggled } from "../ui/tick.js";

/** What a pool is for, as far as it decides who can be asked to join. */
interface PoolSubject {
  recipientId: string | undefined;
  /** Without one, it is for something that is on no list. */
  itemId: string | undefined;
  /** With one, only its members, and only then guests (FR-015). */
  groupId: string | null;
}

/** The people the caller can invite: their own, and only those who can read the wish. */
export function usePoolCandidates({ recipientId, itemId, groupId }: PoolSubject) {
  const people = usePeople();
  const readers = usePoolInvitees(itemId);
  const known = people.data?.filter(
    (person) =>
      person.userId !== recipientId &&
      (groupId ? person.groups.some((group) => group.id === groupId) : !person.isGuest),
  );
  const canRead = new Set(readers.data?.map((reader) => reader.userId));
  const ready = itemId === undefined || readers.data;
  return {
    data: ready
      ? known?.filter((person) => itemId === undefined || canRead.has(person.userId))
      : undefined,
    error: people.error ?? readers.error,
    retry: () => {
      void people.refetch();
      if (itemId !== undefined) void readers.refetch();
    },
  };
}

/** The choice of who is asked to join. */
export function PoolPeople({
  candidates,
  hint,
  chosen,
  onChange,
}: {
  candidates: ReturnType<typeof usePoolCandidates>;
  hint: string;
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const { t } = useTranslation();

  return (
    <fieldset className="mb-4">
      <legend className="mb-1 font-extrabold">{t("pool.invitees")}</legend>
      <Failure error={candidates.error} onRetry={candidates.retry} />
      {candidates.data && (
        <>
          <p className="mb-2 text-small text-muted">
            {candidates.data.length ? hint : t("pool.nobody")}
          </p>
          <div className="rounded-card bg-soft px-4 empty:hidden">
            {candidates.data.map((person) => (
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
