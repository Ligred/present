import { useMutation, useQueryClient } from "@tanstack/react-query";
import { say } from "../toast.js";
import { api, ApiError } from "./client.js";

/**
 * A change to shared data: every screen that may show it is read again. `leave` runs before
 * that, also when the reading takes away the screen the change was made on.
 */
export function useChange<Input, Output>(
  change: (input: Input) => Promise<Output>,
  leave?: (input: Input, output: Output) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (output, input) => leave?.(input, output),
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

/** A change made in a sheet, which closes with it. */
export const useSaving = (close: () => void) =>
  useAction(() => {
    close();
    say("saved");
  });

/**
 * Tells the screen whether what is being changed is out of reach now, because the sheet that
 * would say so is about to disappear with it.
 */
export async function noticing<Output>(
  onGone: (gone: boolean) => void,
  change: () => Promise<Output>,
): Promise<Output> {
  onGone(false);
  try {
    return await change();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) onGone(true);
    throw error;
  }
}

/** The error of whichever of these was asked for last, if it failed. */
export const lastError = (...changes: { error: Error | null; submittedAt: number }[]) =>
  changes.reduce((last, each) => (each.submittedAt > last.submittedAt ? each : last)).error;
