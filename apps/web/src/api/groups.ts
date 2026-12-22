import {
  createdInviteSchema,
  groupSchema,
  groupSummarySchema,
  invitePreviewSchema,
  inviteSchema,
  personSchema,
  type AcceptInvite,
  type CreateGroup,
} from "@present/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client.js";

export const useGroups = () =>
  useQuery({
    queryKey: ["groups"],
    queryFn: async () => groupSummarySchema.array().parse(await api("GET", "groups")),
  });

export const usePeople = () =>
  useQuery({
    queryKey: ["people"],
    queryFn: async () => personSchema.array().parse(await api("GET", "people")),
  });

export const useGroup = (id: string) =>
  useQuery({
    queryKey: ["group", id],
    queryFn: async () => groupSchema.parse(await api("GET", `groups/${id}`)),
    retry: false,
  });

export const useInvites = (groupId: string) =>
  useQuery({
    queryKey: ["invites", groupId],
    queryFn: async () => inviteSchema.array().parse(await api("GET", `groups/${groupId}/invites`)),
  });

export const useInvitePreview = (token: string) =>
  useQuery({
    queryKey: ["invite", token],
    queryFn: async () => invitePreviewSchema.parse(await api("POST", "invites/preview", { token })),
    enabled: token !== "",
    retry: false,
    // the server limits these calls per address, so one visit asks once
    staleTime: Infinity,
  });

/** A change to groups or memberships: everything that shows them is read again. */
function useChange<Input, Output>(change: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    // the invite preview shows nothing a change touches, and its calls are rate limited
    onSettled: () =>
      client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "invite" }),
  });
}

export const useCreateGroup = () =>
  useChange(async (values: CreateGroup) =>
    groupSummarySchema.parse(await api("POST", "groups", values)),
  );

export const useAcceptInvite = () =>
  useChange(async (values: AcceptInvite) =>
    groupSummarySchema.parse(await api("POST", "invites/accept", values)),
  );

export const useCreateInvite = (groupId: string) =>
  useChange(async () =>
    createdInviteSchema.parse(await api("POST", `groups/${groupId}/invites`, {})),
  );

/** Every other change is a request with nothing to read back. */
export const useGroupAction = () =>
  useChange(async ({ method, path, body }: { method: string; path: string; body?: object }) => {
    await api(method, path, body);
  });
