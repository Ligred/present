import { updateMeSchema } from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import { tokenName } from "../src/modules/auth/token-name.js";

describe("display names", () => {
  it.each(["Ol\u0000ia", "Ol\nia", "Ol\u0085ia", "Ol\u007fia"])(
    "refuses a control character in %j",
    (displayName) => {
      expect(updateMeSchema.safeParse({ displayName }).success).toBe(false);
    },
  );

  it("strips control characters from a token name", () => {
    expect(tokenName(" \u0000Ol\tia\u0085 ")).toBe("Olia");
  });

  it("cuts a long name to 80 without splitting a character", () => {
    const name = tokenName(`${"a".repeat(79)}🎁🎁`);

    expect(name).toBe("a".repeat(79));
  });
});
