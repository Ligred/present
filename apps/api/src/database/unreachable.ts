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
  // the server is starting or stopping
  "57P01",
  "57P02",
  "57P03",
]);

/** Whether a query failed because there is no database to ask, not because of the query. */
export function isUnreachable(error: unknown): boolean {
  for (let each = error; each instanceof Error; each = each.cause) {
    const { code } = each as { code?: unknown };
    if (typeof code !== "string") continue;
    // class 08 is about connections
    if (codes.has(code) || /^08...$/.test(code)) return true;
    // what the pooler of a paused project answers
    if (code === "XX000" && /tenant/i.test(each.message)) return true;
  }
  return false;
}
