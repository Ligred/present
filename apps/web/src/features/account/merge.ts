import type { AuthError } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../api/client.js";
import { useMe } from "../../api/me.js";
import { supabase } from "../../auth/supabase.js";
import { say } from "../../toast.js";

// kept for this tab only: it survives the redirect of a Google sign-in
const key = "present.merge";
/** The account that asked first. Nobody else who signs in here gets what the guest had. */
const accountKey = "present.merge.account";

/**
 * Remembers the guest about to sign in elsewhere, so their groups follow (US8.6). After an error
 * nobody may sign in: it is the only way back to what the guest has.
 */
export async function rememberGuest(): Promise<AuthError | null> {
  // a fresh token, so it does not expire while the person signs in elsewhere
  const { data, error } = await supabase.auth.refreshSession();
  if (data.session) {
    forgetGuest();
    sessionStorage.setItem(key, data.session.access_token);
  }
  return error;
}

export function forgetGuest(): void {
  sessionStorage.removeItem(key);
  sessionStorage.removeItem(accountKey);
}

/** The guest whose things this account still waits for. */
function waitingGuest(accountId: string | undefined): string | null {
  const account = sessionStorage.getItem(accountKey);
  return account === null || account === accountId ? sessionStorage.getItem(key) : null;
}

/** These say that this guest will never be moved; a 401 is about the account that asks. */
const final = [400, 403];

async function merge(guestToken: string, accountId: string): Promise<void> {
  sessionStorage.setItem(accountKey, accountId);
  try {
    await api("POST", "me/merge-guest", { guestToken });
  } catch (error) {
    if (error instanceof ApiError && final.includes(error.status)) forgetGuest();
    throw error;
  }
  forgetGuest();
}

/** Once the account is signed in, moves over the guest that was remembered. */
export function usePendingMerge() {
  const { data: me } = useMe();
  const client = useQueryClient();
  const isWaiting = me?.isGuest === false && waitingGuest(me.id) !== null;

  const { error, refetch } = useQuery({
    queryKey: ["merge", me?.id],
    queryFn: async () => {
      const guest = waitingGuest(me?.id);
      if (!me || !guest) return true;
      try {
        await merge(guest, me.id);
        say("merged");
      } finally {
        // also after a refusal: everything may have moved with only the answer lost
        if (!waitingGuest(me.id)) {
          await client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "merge" });
        }
      }
      return true;
    },
    enabled: isWaiting,
    retry: false,
  });
  return {
    error,
    isWaiting,
    tryAgain: () => void refetch(),
    dismiss: () => client.removeQueries({ queryKey: ["merge"] }),
  };
}
