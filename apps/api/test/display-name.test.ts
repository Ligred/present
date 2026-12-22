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

    expect(name).toBe(`${"a".repeat(79)}🎁`);
  });
});

describe("invisible format characters", () => {
  const hidden = "\u202eO\u200bl\u2066i\ufeffa\u2069";

  it("are stripped from names from a token and from a request", () => {
    expect(tokenName(hidden)).toBe("Olia");
    expect(updateMeSchema.parse({ displayName: hidden })).toEqual({ displayName: "Olia" });
  });

  it("do not make an empty name look filled", () => {
    expect(tokenName("\u200b\u200d\u200c")).toBe("");
    expect(updateMeSchema.safeParse({ displayName: "\u200b\u200d" }).success).toBe(false);
  });

  it("keep the joiners that emoji and some scripts are written with", () => {
    for (const name of ["👨‍👩‍👧", "می‌روم", "🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}"])
      expect(tokenName(name)).toBe(name);
  });

  it("strip tags that make no flag", () => {
    expect(tokenName("Ol\u{e0067}\u{e007f}ia")).toBe("Olia");
    expect(tokenName("🏴\u{e0067}")).toBe("🏴");
  });
});
