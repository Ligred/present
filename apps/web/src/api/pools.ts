import {
  poolInviteeSchema,
  poolSchema,
  poolSummarySchema,
  type CreatePool,
} from "@present/contracts";
import { useQuery } from "@tanstack/react-query";
import { useChange } from "./change.js";
import { api } from "./client.js";

export const usePools = () =>
  useQuery({
    queryKey: ["pools"],
    queryFn: async () => poolSummarySchema.array().parse(await api("GET", "pools")),
  });

export const usePool = (id: string) =>
  useQuery({
    queryKey: ["pool", id],
    queryFn: async () => poolSchema.parse(await api("GET", `pools/${id}`)),
    retry: false,
  });

/** Who among the caller's people can read a wish; nothing is asked when there is no wish. */
export const usePoolInvitees = (itemId: string | undefined) =>
  useQuery({
    queryKey: ["pool-invitees", itemId],
    queryFn: async () =>
      poolInviteeSchema.array().parse(await api("GET", `items/${itemId}/pool-invitees`)),
    enabled: itemId !== undefined,
  });

export const useStartPool = () =>
  useChange(async (values: CreatePool) => poolSchema.parse(await api("POST", "pools", values)));
