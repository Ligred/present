import { usePeople } from "../../api/groups.js";
import { usePoolInvitees } from "../../api/pools.js";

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

/** Why someone may be missing from the choice. */
export function hintFor(isWish: boolean, groupId: string | null) {
  if (isWish) return groupId ? "pool.onlyGroupReaders" : "pool.onlyReaders";
  return groupId ? "pool.onlyGroup" : "pool.onlyYours";
}
