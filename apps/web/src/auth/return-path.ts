/** Only a path inside this app is followed after sign-in (US1.4). */
export function returnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  const base = "http://app.invalid";
  const url = new URL(value, base);
  if (url.origin !== base || url.pathname.startsWith("//") || url.pathname === "/welcome")
    return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}
