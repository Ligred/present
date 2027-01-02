import type { AuthError } from "@supabase/supabase-js";
import { useLocation, useRouter } from "@tanstack/react-router";
import { supabase } from "../../auth/supabase.js";
import { say } from "../../toast.js";
import { forgetGuest, rememberGuest } from "../account/merge.js";
import { forgetUpgrade } from "../account/use-upgrade.js";

/** Off until Google's own settings are made; then no button and no word is about it. */
export const isGoogleOn = () => import.meta.env.VITE_GOOGLE_SIGN_IN === "true";

/** To sign in, to add Google to a guest, or to move a guest into the account that has it. */
export type Errand = "signIn" | "link" | "move";

/** Why somebody came back with nothing; `taken` is an account that another person here has. */
type GoogleFault = "cancelled" | "taken" | "failed";

declare module "@tanstack/react-router" {
  interface HistoryState {
    googleFault?: GoogleFault;
  }
}

/** The one address that Google and the sign-in server lead back to, whatever page it began on. */
const returnPath = "/google";
// where to go on; the token of an invite or a list is in it, and this tab alone may know that (FR-006)
const key = "present.google";

interface Trip {
  errand: Errand;
  /** With the fragment. */
  from: string;
}

/** Leaves for Google. Only what keeps the person here is answered. */
export async function leaveForGoogle(errand: Errand): Promise<AuthError | null> {
  // one remembered for a trip that had no return must not be moved after this one
  if (errand === "link") forgetGuest();
  const lost = errand === "move" ? await rememberGuest() : null;
  if (lost) return lost;
  const { origin, pathname, search, hash } = window.location;
  const trip: Trip = { errand, from: pathname + search + hash };
  sessionStorage.setItem(key, JSON.stringify(trip));
  const way = {
    provider: "google",
    // otherwise Google takes the account it was given last, also when that was the wrong one
    options: { redirectTo: origin + returnPath, queryParams: { prompt: "select_account" } },
  } as const;
  const { error } = await (errand === "link"
    ? supabase.auth.linkIdentity(way)
    : supabase.auth.signInWithOAuth(way));
  return error;
}

interface Arrival {
  pathname: string;
  searchStr: string;
}

/** Whether an address is the answer to a trip. An old one is answered at the start page (GoTrue). */
export const isFromGoogle = ({ pathname, searchStr }: Arrival) =>
  pathname === returnPath ||
  (sessionStorage.getItem(key) !== null && new URLSearchParams(searchStr).has("error"));

/** Ends the trip: signs in, and says where the person goes on. Nothing of the address is kept. */
export async function comeBack({ searchStr }: Arrival) {
  const trip = JSON.parse(sessionStorage.getItem(key) ?? "null") as Trip | null;
  sessionStorage.removeItem(key);
  const href = trip?.from ?? "/welcome";
  const answer = new URLSearchParams(searchStr);
  const code = answer.get("code");
  if (!code && !answer.has("error")) return { href, state: {} };

  const googleFault = code ? await signIn(code) : faultOf(answer);
  if (googleFault) {
    if (trip?.errand === "move") forgetGuest();
    return { href, state: { googleFault } };
  }
  forgetUpgrade();
  if (trip?.errand === "link") say("upgraded");
  return { href, state: {} };
}

async function signIn(code: string): Promise<GoogleFault | undefined> {
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return error ? "failed" : undefined;
}

const takenCodes = ["identity_already_exists", "email_exists"];

function faultOf(answer: URLSearchParams): GoogleFault {
  const code = answer.get("error_code");
  if (code) return takenCodes.includes(code) ? "taken" : "failed";
  // what Google itself says has no code of the sign-in server
  return answer.get("error") === "access_denied" ? "cancelled" : "failed";
}

/** What became of a trip that began on this page. */
export const useGoogleFault = () =>
  useLocation({ select: ({ state }) => (isGoogleOn() ? state.googleFault : undefined) });

/** Once it was read and left, or every reload of the page would say it again. */
export function useForgetFault() {
  const { history } = useRouter();
  return () => {
    const { href, state } = history.location;
    if (state.googleFault) history.replace(href, {});
  };
}
