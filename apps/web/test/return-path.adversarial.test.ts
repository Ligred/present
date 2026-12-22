import { describe, expect, it } from "vite-plus/test";
import { returnPath } from "../src/auth/return-path.js";

const origin = "https://present.example";

/** Where the browser would actually go if it followed the answer from this app's page. */
const destination = (path: string) => new URL(path, `${origin}/welcome`);

const hostile = [
  "//evil.example",
  "///evil.example",
  "////evil.example",
  "//evil.example/lists",
  "//user@evil.example",
  "/\\evil.example",
  "/\\\\evil.example",
  "/\\/evil.example",
  "\\\\evil.example",
  "\\/evil.example",
  "https://evil.example",
  "HTTPS://evil.example",
  "http:evil.example",
  "https:/evil.example",
  "javascript:alert(document.domain)",
  "JavaScript:alert(1)",
  " javascript:alert(1)",
  "\njavascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "/\t/evil.example",
  "/\n/evil.example",
  "/\r\n/evil.example",
  "\t//evil.example",
  " //evil.example",
  "\n//evil.example",
  "/./evil.example",
  "/.//evil.example",
  "/..//evil.example",
  "/a/..//evil.example",
  "/a/../..//evil.example",
  "/%2e%2e//evil.example",
  "/%2E/%2Fevil.example",
  `/${encodeURIComponent("//evil.example")}`,
  `/${encodeURIComponent("/\\evil.example")}`,
  `/${encodeURIComponent(encodeURIComponent("//evil.example"))}`,
  encodeURIComponent("//evil.example"),
  encodeURIComponent("https://evil.example"),
  "/\uFF0F/evil.example",
  "\uFF0F\uFF0Fevil.example",
  "/\u2215\u2215evil.example",
  "/\u3000/evil.example",
  "/\u0000//evil.example",
  "/@evil.example",
  "/https://evil.example",
  "/lists?next=//evil.example",
  "/lists#//evil.example",
  `/${"a".repeat(100_000)}`,
];

describe("returnPath with a hostile return address (US1.4)", () => {
  it.each(hostile)("keeps %j inside the app", (value) => {
    const path = returnPath(value);

    expect(path.startsWith("/")).toBe(true);
    expect(path.startsWith("//")).toBe(false);
    expect(path.startsWith("/\\")).toBe(false);
    const target = destination(path);
    expect(target.origin).toBe(origin);
    expect(target.protocol).toBe("https:");
  });

  it.each(hostile)("gives an answer for %j that stays the same when checked again", (value) => {
    const path = returnPath(value);

    expect(returnPath(path)).toBe(path);
  });

  it.each([
    "//evil.example",
    "https://evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "/\t/evil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    encodeURIComponent("//evil.example"),
  ])("sends %j home", (value) => {
    expect(returnPath(value)).toBe("/");
  });

  it.each([
    null,
    42,
    true,
    {},
    ["//evil.example"],
    ["/lists"],
    { toString: () => "/lists" },
    { toString: () => "//evil.example" },
    new URL("https://evil.example/lists"),
  ])("sends a value that is not text (%j) home", (value) => {
    expect(returnPath(value)).toBe("/");
  });

  it.each(["/welcome", "/welcome?return=%2Flists", "/welcome#top", "/./welcome", "/a/../welcome"])(
    "does not return to the sign-in screen itself from %j",
    (value) => {
      expect(returnPath(value)).toBe("/");
    },
  );

  it.each(["/lists", "/lists/1?tab=a#token", "/people?group=1&x=%2F%2F"])(
    "keeps the same-origin link %j",
    (value) => {
      expect(returnPath(value)).toBe(value);
    },
  );
});
