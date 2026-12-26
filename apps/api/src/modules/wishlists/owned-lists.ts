import { and, asc, inArray } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { forbidden, notFound } from "../../http.js";
import { canReadList, type Viewer } from "../access/predicates.js";
import { wishlists } from "./wishlists.schema.js";

type List = typeof wishlists.$inferSelect;

/** A list they cannot read is a 404; someone else's that they can read is a 403. */
function requireOwn(me: Viewer, list: List | undefined): List {
  if (!list) throw notFound();
  if (list.ownerId !== me.id) throw forbidden();
  return list;
}

/**
 * The caller's own lists, locked until the transaction ends, so changes to one list take turns.
 * They are locked in id order, so two callers cannot wait for each other, and judged in the
 * order given, so a refusal about a later one says nothing about an earlier one.
 */
export async function lockOwnLists(tx: Transaction, me: Viewer, listIds: string[]) {
  const rows = await tx
    .select()
    .from(wishlists)
    .where(and(inArray(wishlists.id, listIds), canReadList(me)))
    .orderBy(asc(wishlists.id))
    .for("update");
  return listIds.map((id) =>
    requireOwn(
      me,
      rows.find((row) => row.id === id),
    ),
  );
}

export async function lockOwnList(tx: Transaction, me: Viewer, listId: string): Promise<List> {
  const [list] = await lockOwnLists(tx, me, [listId]);
  return requireOwn(me, list);
}
