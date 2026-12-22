import { supabase } from "../auth/supabase.js";

/** A refusal from the API; `code` is what gets translated. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`request failed with ${status} ${code}`);
  }
}

async function headers(body: unknown): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return {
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

/** Calls the API with the current session; `body` makes it a JSON request. */
export async function api(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: await headers(body),
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw await refusal(response);
  return response.status === 204 ? undefined : response.json();
}
