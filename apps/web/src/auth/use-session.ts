import { useEffect, useState } from "react";
import { hasSession, supabase } from "./supabase.js";

/** Whether someone is signed in; undefined until that is known. */
export function useSession(): boolean | undefined {
  const [session, setSession] = useState<boolean>();

  useEffect(() => {
    void hasSession().then(setSession);
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next !== null));
    return () => data.subscription.unsubscribe();
  }, []);

  return session;
}
