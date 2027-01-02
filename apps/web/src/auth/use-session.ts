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

/** The address of the account that is signed in, once it is known; a guest has none. */
export function useAccountEmail(): string | undefined {
  const [email, setEmail] = useState<string>();

  useEffect(() => {
    // it says the session it has at once
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setEmail(session?.user.email),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  return email;
}
