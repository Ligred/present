import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    testTimeout: 20_000,
    // integration tests need Postgres and run through test:integration
    exclude: ["**/node_modules/**", "test/integration/**"],
  },
  pack: {
    entry: ["src/main.ts"],
    // contracts ships TypeScript sources, so it has to be part of the bundle
    deps: { alwaysBundle: ["@present/contracts"] },
  },
});
