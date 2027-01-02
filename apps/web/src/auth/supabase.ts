import { createClient, isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";

/**
 * A paused project answers 540. The library takes that for a refusal and forgets the session;
 * for an outage, which it is, the session waits.
 */
const patientFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  return response.status === 540 ? new Response(response.body, { status: 503 }) : response;
};

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    // an address signs nobody in by itself; the answer of Google is read by features/auth/google.ts
    auth: { flowType: "pkce", detectSessionInUrl: false },
    global: { fetch: patientFetch },
  },
);

const patience = 4000;

/**
 * The session, or "asleep" when there is one but the sign-in server does not answer to renew it.
 * The library itself goes on trying for half a minute, and nobody should look at nothing so long.
 */
export async function readSession(): Promise<Session | "asleep" | null> {
  let timer: number | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(resolve, patience);
  });
  const answer = await Promise.race([supabase.auth.getSession(), late]);
  clearTimeout(timer);
  if (!answer || isAuthRetryableFetchError(answer.error)) return "asleep";
  return answer.data.session;
}

export const hasSession = async (): Promise<boolean> => (await readSession()) !== null;
