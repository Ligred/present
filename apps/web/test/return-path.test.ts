import { describe, expect, it } from "vite-plus/test";
import { returnPath } from "../src/auth/return-path.js";

describe("returnPath", () => {
  it.each(["/lists", "/lists/1?tab=a#token"])("keeps %s", (path) => {
    expect(returnPath(path)).toBe(path);
  });

  it.each([
    undefined,
    "",
    "lists",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "/\t/evil.example",
    "/welcome?return=/lists",
  ])("falls back to home for %s", (path) => {
    expect(returnPath(path)).toBe("/");
  });
});
