import { onlineManager, QueryCache, QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, ApiError, isAsleep, isRefusal } from "./client.js";

const lookEvery = 3000;
/** After this long it is not just waking up. */
const longAfter = 30_000;

let asleep = false;
/** How many screens wait for it to wake; there is one, but for a moment there can be two. */
let waiting = 0;
/** How many reads have met a sleeping server. */
let refused = 0;
const listeners = new Set<() => void>();
const setAsleep = (next: boolean) => {
  asleep = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const isAsleepNow = () => asleep;
/** Whether something could not be read because the server is waking up. */
export const useIsAsleep = () => useSyncExternalStore(subscribe, isAsleepNow, isAsleepNow);

/** A read that is refused, and not answered with "not found", is one of a guest in no group. */
export const isForbidden = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 403;

export function createQueryClient(): QueryClient {
  // it hears only of changes, so an app opened without a connection would take itself for online,
  // fail, and not ask again when the connection is there
  onlineManager.setOnline(navigator.onLine !== false);
  const client = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        // the group may have gone since it was read
        if (isForbidden(error)) void client.invalidateQueries({ queryKey: ["groups"] });
        if (!isAsleep(error)) return;
        refused += 1;
        setAsleep(true);
      },
      // an invite and a shared list have no screen for it, so any answer there says it is awake
      onSuccess: () => {
        if (asleep && !waiting) setAsleep(false);
      },
    }),
    defaultOptions: {
      // while the server sleeps there is a screen for it, which asks again on its own
      queries: {
        retry: (failures, error) => !isAsleep(error) && !isRefusal(error) && failures < 3,
      },
    },
  });
  return client;
}

/**
 * For a screen outside the shell: goes on asking while the server sleeps. Meanwhile there is no
 * `error` yet, so the screen says what `failureReason` holds.
 */
export const untilAwake = {
  retry: (_failures: number, error: Error) => isAsleep(error),
  retryDelay: lookEvery,
};

/** Whether every screen could be read again. */
async function readAgain(client: QueryClient): Promise<boolean> {
  const before = refused;
  await client.invalidateQueries();
  return refused === before;
}

/** Asks until the server answers, then reads everything again. Tells whether it takes long. */
export function useWaking(): { isLong: boolean } {
  const client = useQueryClient();
  const [isLong, setIsLong] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    waiting += 1;
    const long = setTimeout(() => setIsLong(true), longAfter);
    const isAwake = () =>
      api("GET", "me").then(
        () => true,
        (error) => !isAsleep(error),
      );
    const look = async () => {
      // first the answers and then the screens, so no old failure shows in between
      const isOver = (await isAwake()) && !gone && (await readAgain(client));
      if (gone) return;
      if (isOver) setAsleep(false);
      else timer = setTimeout(() => void look(), lookEvery);
    };
    timer = setTimeout(() => void look(), lookEvery);
    return () => {
      gone = true;
      waiting -= 1;
      clearTimeout(timer);
      clearTimeout(long);
    };
  }, [client]);

  return { isLong };
}
