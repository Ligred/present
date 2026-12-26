/** What the driver and the system say when there is no connection, or it broke. */
const codes = new Set([
  "CONNECT_TIMEOUT",
  "CONNECTION_CLOSED",
  "CONNECTION_DESTROYED",
  "CONNECTION_ENDED",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
  // the same from `fetch`, which asks the sign-in server
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
  // the server is starting or stopping
  "57P01",
  "57P02",
  "57P03",
]);

/**
 * Why a request failed when there was no server to ask, and not because of what was asked. Only
 * a code: the message can carry the connection string.
 */
export function whyUnreachable(error: unknown): string | undefined {
  for (let each = error; each instanceof Error; each = each.cause) {
    const { code } = each as { code?: unknown };
    if (typeof code !== "string") continue;
    // class 08 is about connections
    if (codes.has(code) || /^08...$/.test(code)) return code;
    // what the pooler answers for a paused project, and for one that does not exist
    if (code === "XX000" && /tenant/i.test(each.message)) return "no such project, or paused";
  }
  return undefined;
}

export const isUnreachable = (error: unknown): boolean => whyUnreachable(error) !== undefined;
