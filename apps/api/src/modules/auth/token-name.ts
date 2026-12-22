import { displayNameMaxLength, isVisible, stripFormat } from "@present/contracts";

/**
 * A name from a sign-in provider, made safe to store: control and invisible characters
 * are removed (Postgres refuses NUL) and it is cut to the limit between characters.
 */
export function tokenName(value: unknown): string {
  if (typeof value !== "string") return "";
  const clean = stripFormat(value.replace(/\p{Cc}/gu, "")).trim();
  if (!isVisible(clean)) return "";
  return [...clean].slice(0, displayNameMaxLength).join("").trim();
}
