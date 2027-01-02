import { meSchema, readAnswer, type UpdateMe } from "@present/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { followAccount } from "../i18n/index.js";
import { api } from "./client.js";

const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => {
    const me = readAnswer(meSchema, await api("GET", "me"));
    // before anything shows what was read, so that nothing is seen in two languages
    await followAccount(me.locale);
    return me;
  },
});

export const useMe = () => useQuery(meQuery);

export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (changes: UpdateMe) =>
      readAnswer(meSchema, await api("PATCH", "me", changes)),
    onSuccess: (me) => client.setQueryData(meQuery.queryKey, me),
    // it may have been made, with only the answer lost
    onError: () => client.invalidateQueries({ queryKey: meQuery.queryKey }),
  });
}
