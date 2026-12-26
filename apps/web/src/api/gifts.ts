import { giftSchema, type Claim, type PutClaim } from "@present/contracts";
import { useQuery } from "@tanstack/react-query";
import { useChange } from "./change.js";
import { api, ApiError } from "./client.js";

export const useGifts = () =>
  useQuery({
    queryKey: ["gifts"],
    queryFn: async () => giftSchema.array().parse(await api("GET", "me/gifts")),
  });

/**
 * The caller's claim on a wish and how to change it; saving null lets it go. A change is
 * shown at once, so a switch does not jump back while the answer is on its way. `onGone` tells
 * the screen whether the wish is out of reach now, because its sheet is about to disappear.
 */
export function useClaim<Held extends Claim | null>(
  itemId: string,
  held: Held,
  onGone: (gone: boolean) => void,
) {
  const change = useChange(async (claim: PutClaim | null) => {
    const path = `items/${itemId}/claim`;
    onGone(false);
    try {
      await (claim ? api("PUT", path, claim) : api("DELETE", path));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) onGone(true);
      throw error;
    }
  });
  const claim: Held = held && change.isPending ? { ...held, ...change.variables } : held;
  return { claim, busy: change.isPending, save: change.mutate, error: change.error };
}
