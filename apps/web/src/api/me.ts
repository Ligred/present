import { meSchema, type UpdateMe } from "@present/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client.js";

const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => meSchema.parse(await api("GET", "me")),
});

export const useMe = () => useQuery(meQuery);

export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (changes: UpdateMe) => meSchema.parse(await api("PATCH", "me", changes)),
    onSuccess: (me) => client.setQueryData(meQuery.queryKey, me),
  });
}
