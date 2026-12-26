import { QueryCache, QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, isAsleep } from "./client.js";

const lookEvery = 3000;
/** After this long it is not just waking up. */
const longAfter = 30_000;

let asleep = false;
const listeners = new Set<() => void>();
const setAsleep = (next: boolean) => {
  asleep = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether something could not be read because the server is waking up. */
export const useIsAsleep = () => useSyncExternalStore(subscribe, () => asleep);

export const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (isAsleep(error)) setAsleep(true);
      },
    }),
    defaultOptions: {
      // while the server sleeps there is a screen for it, which asks again on its own
      queries: { retry: (failures, error) => !isAsleep(error) && failures < 3 },
    },
  });

/** Asks until the server answers, then reads everything again. Tells whether it takes long. */
export function useWaking(): { isLong: boolean } {
  const client = useQueryClient();
  const [isLong, setIsLong] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const long = setTimeout(() => setIsLong(true), longAfter);
    const look = async () => {
      try {
        await api("GET", "me");
      } catch (error) {
        if (isAsleep(error)) {
          timer = setTimeout(() => void look(), lookEvery);
          return;
        }
      }
      // first the answers and then the screens, so no old failure shows in between
      await client.invalidateQueries();
      setAsleep(false);
    };
    timer = setTimeout(() => void look(), lookEvery);
    return () => {
      clearTimeout(timer);
      clearTimeout(long);
    };
  }, [client]);

  return { isLong };
}
