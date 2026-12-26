import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./client.js";

/** A change to shared data: every screen that may show it is read again. */
export function useChange<Input, Output>(change: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    // the invite preview shows nothing a change touches, and its calls are rate limited
    onSettled: () =>
      client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "invite" }),
  });
}

/** A change with nothing to read back. */
export const useAction = () =>
  useChange(async ({ method, path, body }: { method: string; path: string; body?: object }) => {
    await api(method, path, body);
  });
