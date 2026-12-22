import { displayNameMaxLength, stripFormat } from "@present/contracts";

/**
 * A name from a sign-in provider, made safe to store: control characters are removed
 * (Postgres refuses NUL) and it is cut to the limit between characters, not inside one.
 */
export function tokenName(value: unknown): string {
  if (typeof value !== "string") return "";
  let name = "";
  for (const character of stripFormat(value.replace(/\p{Cc}/gu, "")).trim()) {
    if (name.length + character.length > displayNameMaxLength) break;
    name += character;
  }
  return name.trim();
}
