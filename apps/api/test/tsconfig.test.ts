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
