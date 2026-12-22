interface Request {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | undefined };
}

/**
 * The address a limit is counted against. A forwarding header is believed only on Vercel,
 * which sets it itself; elsewhere any caller could write one and escape the limit.
 */
export function clientAddress(
  { headers, socket }: Request,
  env: { VERCEL?: string | undefined },
): string {
  const forwarded = env.VERCEL ? headers["x-vercel-forwarded-for"] : undefined;
  return String(forwarded ?? "").split(",")[0] || (socket.remoteAddress ?? "");
}
