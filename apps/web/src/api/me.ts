import { meSchema, type Me, type UpdateMe } from "@present/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../auth/supabase.js";

async function authorization(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return `Bearer ${data.session?.access_token ?? ""}`;
}

async function request(init?: RequestInit): Promise<Me> {
  const response = await fetch("/api/me", {
    ...init,
    headers: {
      authorization: await authorization(),
      "content-type": "application/json",
    },
  });
  // the API no longer accepts this session, for example after account deletion
  if (response.status === 401) await supabase.auth.signOut({ scope: "local" });
  if (!response.ok) throw new Error(`request failed with ${response.status}`);
  return meSchema.parse(await response.json());
}

const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => request() });

export const useMe = () => useQuery(meQuery);

export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: UpdateMe) => request({ method: "PATCH", body: JSON.stringify(changes) }),
    onSuccess: (me) => client.setQueryData(meQuery.queryKey, me),
  });
}
