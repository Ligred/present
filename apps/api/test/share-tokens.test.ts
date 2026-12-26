import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import { requireEncryptionKey, ShareTokens } from "../src/modules/wishlists/share-tokens.js";

const key = () => randomBytes(32).toString("base64");
const list = "00000000-0000-4000-8000-000000000001";

describe("share tokens (FR-006)", () => {
  it("makes a new random token each time and opens what it sealed", () => {
    const tokens = new ShareTokens({ APP_ENCRYPTION_KEY: key() });
    const [first, second] = [tokens.issue(list), tokens.issue(list)];

    expect(Buffer.from(first.token, "base64url")).toHaveLength(32);
    expect(first.token).not.toBe(second.token);
    expect(first.sealed).not.toContain(first.token);
    expect(first.hash).toBe(tokens.hash(first.token));
    expect(tokens.open(list, first.sealed)).toBe(first.token);
  });

  it("does not open a token sealed for another list, with another key, or changed", () => {
    const tokens = new ShareTokens({ APP_ENCRYPTION_KEY: key() });
    const { sealed } = tokens.issue(list);
    const other = new ShareTokens({ APP_ENCRYPTION_KEY: key() });

    expect(() => tokens.open("00000000-0000-4000-8000-000000000002", sealed)).toThrow();
    expect(() => other.open(list, sealed)).toThrow();
    const bytes = Buffer.from(sealed, "base64url");
    bytes[bytes.length - 1]! ^= 1;
    expect(() => tokens.open(list, bytes.toString("base64url"))).toThrow();
  });

  it.each([undefined, "", "short", randomBytes(16).toString("base64")])(
    "refuses the key %s at start",
    (value) => {
      expect(() => requireEncryptionKey({ APP_ENCRYPTION_KEY: value })).toThrow(
        "APP_ENCRYPTION_KEY",
      );
    },
  );
});
