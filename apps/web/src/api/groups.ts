import {
  createdInviteSchema,
  groupSchema,
  groupSummarySchema,
  invitePreviewSchema,
  inviteSchema,
  personSchema,
  type AcceptInvite,
  type CreateGroup,
  type CreateInvite,
  type GroupSummary,
} from "@present/contracts";
import { useQuery } from "@tanstack/react-query";
import { useChange } from "./change.js";
import { api } from "./client.js";
import { untilAwake } from "./query-client.js";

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
    ...untilAwake,
    // the server limits these calls per address, so one visit asks once
    staleTime: Infinity,
  });

export const useCreateGroup = (leave: (group: GroupSummary) => void) =>
  useChange(
    async (values: CreateGroup) => groupSummarySchema.parse(await api("POST", "groups", values)),
    (_values, group) => leave(group),
  );

export const useAcceptInvite = () =>
  useChange(async (values: AcceptInvite) =>
    groupSummarySchema.parse(await api("POST", "invites/accept", values)),
  );

export const useCreateInvite = (groupId: string) =>
  useChange(async (options: Pick<CreateInvite, "maxUses">) =>
    createdInviteSchema.parse(await api("POST", `groups/${groupId}/invites`, options)),
  );
