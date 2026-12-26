import { and, eq } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { forbidden, notFound } from "../../http.js";
import { canReadList, type Viewer } from "../access/predicates.js";
import { wishlists } from "./wishlists.schema.js";

/**
 * The caller's own list, locked until the transaction ends, so changes to one list take turns.
 * A list they cannot read is a 404; someone else's that they can read is a 403.
 */
export async function lockOwnList(tx: Transaction, me: Viewer, listId: string) {
  const [list] = await tx
    .select()
    .from(wishlists)
    .where(and(eq(wishlists.id, listId), canReadList(me)))
    .for("update");
  if (!list) throw notFound();
  if (list.ownerId !== me.id) throw forbidden();
  return list;
}
