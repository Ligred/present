import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";

// Vercel reads this file before `extends` and compiles for ES2021 when it names no target itself,
// where `Error.cause`, `toSorted` and `Promise.withResolvers` are not known
it("names its own target and lib", () => {
  const file = new URL("../tsconfig.json", import.meta.url);
  const { compilerOptions } = JSON.parse(readFileSync(file, "utf8"));
  expect(compilerOptions).toMatchObject({
    target: "es2024",
    lib: expect.arrayContaining(["es2024"]),
  });
});

it("sends the security headers with every page (#30)", () => {
  const file = new URL("../../../vercel.json", import.meta.url);
  const [all] = JSON.parse(readFileSync(file, "utf8")).headers;
  const sent = new Map<string, string>(
    all.headers.map(({ key, value }: Record<string, string>) => [key, value]),
  );
  expect(all.source).toBe("/(.*)");
  const policy = sent.get("Content-Security-Policy")?.split("; ");
  expect(policy).toEqual(
    expect.arrayContaining([
      "default-src 'self'",
      "script-src 'self' https://challenges.cloudflare.com",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ]),
  );
  expect(sent.get("X-Content-Type-Options")).toBe("nosniff");
  expect(sent.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(sent.has("Permissions-Policy")).toBe(true);
});
