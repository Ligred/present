import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./client.js";

/**
 * A change to shared data: every screen that may show it is read again. `leave` runs before
 * that, also when the reading takes away the screen the change was made on.
 */
export function useChange<Input, Output>(
  change: (input: Input) => Promise<Output>,
  leave?: (input: Input) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (_, input) => leave?.(input),
    // the invite preview shows nothing a change touches, and its calls are rate limited
    onSettled: () =>
      client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "invite" }),
  });
}

/** A change with nothing to read back. */
export const useAction = (leave?: () => void) =>
  useChange(async ({ method, path, body }: { method: string; path: string; body?: object }) => {
    await api(method, path, body);
  }, leave);
