import i18next from "i18next";
import { readSession, supabase } from "../auth/supabase.js";

/** A refusal from the API; `code` is what gets translated. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`request failed with ${status} ${code}`);
  }
}

/** The server is there but what it needs is not: on the free plan the database can be asleep. */
export const isAsleep = (error: unknown): boolean =>
  error instanceof ApiError && [502, 503, 504].includes(error.status) && !isUnanswered(error);

/** The server understood and said no; asking again gets the same answer. */
export const isRefusal = (error: unknown): boolean =>
  error instanceof ApiError && error.status < 500;

/** A change may have been made, although no answer said so. */
export const isUnanswered = (error: unknown): boolean =>
  error instanceof ApiError && error.code === "UNANSWERED";

async function headers(body: unknown): Promise<HeadersInit> {
  const session = await readSession();
  if (session === "asleep") throw new ApiError(503, "DATABASE_UNAVAILABLE");
  const token = session?.access_token;
  const { language } = i18next;
  return {
    // the first request of a person makes their profile, in the language they see
    ...(language && { "accept-language": language }),
    ...(token && { authorization: `Bearer ${token}` }),
    ...(body !== undefined && { "content-type": "application/json" }),
  };
}

async function refusal(response: Response): Promise<ApiError> {
  // the API no longer accepts this session, for example after account deletion
  if (response.status === 401) await supabase.auth.signOut({ scope: "local" });
  const body = (await response.json().catch(() => ({}))) as { code?: string };
  return new ApiError(response.status, body.code ?? "");
}

/** Asked with a POST, because what they ask about may be in no server log; they change nothing. */
const questions = ["invites/preview", "shared", "link-preview"];
const isRead = (method: string, path: string) => method === "GET" || questions.includes(path);

/** Nobody can tell a server that takes this long from one that sleeps. */
const readLimit = 15_000;
/** Longer, because after it nobody knows whether the change was made. */
const writeLimit = 30_000;

/** What no answer in time means: for a read the same as a sleeping server. */
function inTime(error: unknown, reading: boolean): unknown {
  if (!(error instanceof Error) || error.name !== "TimeoutError") return error;
  return reading ? new ApiError(503, "DATABASE_UNAVAILABLE") : new ApiError(504, "UNANSWERED");
}

/** Calls the API with the current session; `body` makes it a JSON request. */
export async function api(method: string, path: string, body?: unknown): Promise<unknown> {
  const reading = isRead(method, path);
  const init = {
    method,
    headers: await headers(body),
    ...(body !== undefined && { body: JSON.stringify(body) }),
  };
  try {
    // the limit holds for the whole answer, not only for its beginning
    const signal = AbortSignal.timeout(reading ? readLimit : writeLimit);
    const response = await fetch(`/api/${path}`, { ...init, signal });
    if (!response.ok) throw await refusal(response);
    return response.status === 204 ? undefined : await response.json();
  } catch (error) {
    throw inTime(error, reading);
  }
}
