import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../api/client.js";
import { useMe } from "../../api/me.js";
import { supabase } from "../../auth/supabase.js";

// kept for this tab only: it survives the redirect of a Google sign-in
const key = "present.merge";

/** Remembers the guest about to sign in elsewhere, so their groups follow (US8.6). */
export async function rememberGuest(): Promise<void> {
  // a fresh token, so it does not expire while the person signs in elsewhere
  const { data } = await supabase.auth.refreshSession();
  if (data.session) sessionStorage.setItem(key, data.session.access_token);
}

export const forgetGuest = () => sessionStorage.removeItem(key);

async function merge(guestToken: string): Promise<void> {
  try {
    await api("POST", "me/merge-guest", { guestToken });
  } catch (error) {
    // a refusal will not change on a retry
    if (error instanceof ApiError && error.status < 500) forgetGuest();
    throw error;
  }
  forgetGuest();
}

/** Once the account is signed in, moves over the guest that was remembered. */
export function usePendingMerge() {
  const me = useMe();
  const client = useQueryClient();
  const token = sessionStorage.getItem(key);

  return useQuery({
    queryKey: ["merge", me.data?.id],
    queryFn: async () => {
      await merge(token ?? "");
      await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "merge" });
      return true;
    },
    enabled: me.data?.isGuest === false && token !== null,
    retry: false,
  });
}
