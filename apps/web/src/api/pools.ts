import {
  poolInviteeSchema,
  poolSchema,
  poolSummarySchema,
  readAnswer,
  type CreatePool,
} from "@present/contracts";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { noticing, useAction, useChange } from "./change.js";
import { api } from "./client.js";

export const usePools = () =>
  useQuery({
    queryKey: ["pools"],
    queryFn: async () => readAnswer(poolSummarySchema.array(), await api("GET", "pools")),
  });

export const usePool = (id: string) =>
  useQuery({
    queryKey: ["pool", id],
    queryFn: async () => readAnswer(poolSchema, await api("GET", `pools/${id}`)),
    retry: false,
  });

/** Who among the caller's people can read a wish; nothing is asked when there is no wish. */
export const usePoolInvitees = (itemId: string | undefined) =>
  useQuery({
    queryKey: ["pool-invitees", itemId],
    queryFn: async () =>
      readAnswer(poolInviteeSchema.array(), await api("GET", `items/${itemId}/pool-invitees`)),
    enabled: itemId !== undefined,
  });

/** Opens the new pool, or tells the screen that the wish is out of reach now. */
export function useStartPool(onGone: (gone: boolean) => void = () => undefined) {
  const router = useRouter();
  return useChange(
    (values: CreatePool) =>
      noticing(onGone, async () => readAnswer(poolSchema, await api("POST", "pools", values))),
    (_, { id }) => void router.navigate({ to: "/pools/$poolId", params: { poolId: id } }),
  );
}

/** The caller's own amount in a pool; null takes it back. */
export function usePledge(poolId: string | undefined, onSaved?: () => void) {
  const { mutate, isPending, error, submittedAt } = useAction(onSaved);
  const put = (amountMinor: number | null) =>
    mutate({ method: "PUT", path: `pools/${poolId}/pledge`, body: { amountMinor } });
  return { put, isPending, error, submittedAt };
}
