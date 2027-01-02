import { giftSchema, readAnswer, type Claim, type PutClaim } from "@present/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { noticing, useChange } from "./change.js";
import { api } from "./client.js";

export const useGifts = () =>
  useQuery({
    queryKey: ["gifts"],
    queryFn: async () => readAnswer(giftSchema.array(), await api("GET", "me/gifts")),
  });

/**
 * The caller's claim on a wish and how to change it; saving null lets it go. A change is
 * shown at once, so a switch does not jump back while the answer is on its way. `onGone` tells
 * the screen whether the wish is out of reach now, because its sheet is about to disappear, and
 * `onReleased` that it was let go. `done` is what has just come of a change, for a sheet that stays.
 */
export function useClaim<Held extends Claim | null>(
  itemId: string,
  held: Held,
  onGone: (gone: boolean) => void,
  onReleased: () => void,
) {
  const [done, setDone] = useState<PutClaim["status"]>();
  const change = useChange(
    (claim: PutClaim | null) => {
      const path = `items/${itemId}/claim`;
      return noticing(onGone, () => (claim ? api("PUT", path, claim) : api("DELETE", path)));
    },
    (claim) => {
      if (!claim) return onReleased();
      // another number, a name shown or "not bought after all" shows itself
      if (!held || (held.status === "reserved" && claim.status === "bought")) setDone(claim.status);
    },
  );
  const claim: Held = held && change.isPending ? { ...held, ...change.variables } : held;
  const save = (next: PutClaim | null) => {
    setDone(undefined);
    change.mutate(next);
  };
  return { claim, busy: change.isPending, save, change, done };
}
