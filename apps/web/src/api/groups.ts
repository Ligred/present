import {
  createdInviteSchema,
  groupSchema,
  groupSummarySchema,
  invitePreviewSchema,
  inviteSchema,
  personSchema,
  readAnswer,
  type AcceptInvite,
  type CreateGroup,
  type CreateInvite,
  type GroupSummary,
} from "@present/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useChange } from "./change.js";
import { api } from "./client.js";
import { useMe } from "./me.js";
import { isForbidden, untilAwake } from "./query-client.js";

async function readGroups(): Promise<GroupSummary[]> {
  try {
    return readAnswer(groupSummarySchema.array(), await api("GET", "groups"));
  } catch (error) {
    // only a guest who is in no group is refused this (FR-013)
    if (isForbidden(error)) return [];
    throw error;
  }
}

export const useGroups = (enabled = true) =>
  useQuery({ queryKey: ["groups"], queryFn: readGroups, enabled });

/** Whether this is a guest whose group is gone: the API refuses them everything but themselves. */
export function useIsGroupless(): boolean {
  const isGuest = useMe().data?.isGuest === true;
  const groups = useGroups(isGuest);
  return isGuest && groups.data?.length === 0;
}

/**
 * `retryOnMount` is false for a part of a screen that waits for them itself: one that comes after
 * a refusal would ask again, the screen would wait again, and so on without end.
 */
export const usePeople = ({ retryOnMount = true }: { retryOnMount?: boolean } = {}) =>
  useQuery({
    queryKey: ["people"],
    queryFn: async () => readAnswer(personSchema.array(), await api("GET", "people")),
    retryOnMount,
  });

export const useGroup = (id: string) =>
  useQuery({
    queryKey: ["group", id],
    queryFn: async () => readAnswer(groupSchema, await api("GET", `groups/${id}`)),
    retry: false,
  });

export const useInvites = (groupId: string) =>
  useQuery({
    queryKey: ["invites", groupId],
    queryFn: async () =>
      readAnswer(inviteSchema.array(), await api("GET", `groups/${groupId}/invites`)),
  });

/** What an invite link leads to. It is read again for who signs in: they may be in the group. */
export const useInvitePreview = (token: string, session: boolean | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["invite", token, session],
    queryFn: async () =>
      readAnswer(invitePreviewSchema, await api("POST", "invites/preview", { token })),
    enabled: enabled && token !== "" && session !== undefined,
    ...untilAwake,
    // the server limits these calls per address, so one visit asks once
    staleTime: Infinity,
  });

export const useCreateGroup = (leave: (group: GroupSummary) => void) =>
  useChange(
    async (values: CreateGroup) =>
      readAnswer(groupSummarySchema, await api("POST", "groups", values)),
    (_values, group) => leave(group),
  );

export function useAcceptInvite() {
  const client = useQueryClient();
  return useChange(
    async (values: AcceptInvite) =>
      readAnswer(groupSummarySchema, await api("POST", "invites/accept", values)),
    // or the group would open on the word that there is none
    () => client.removeQueries({ queryKey: ["groups"] }),
  );
}

export const useCreateInvite = (groupId: string) =>
  useChange(async (options: Pick<CreateInvite, "maxUses">) =>
    readAnswer(createdInviteSchema, await api("POST", `groups/${groupId}/invites`, options)),
  );
