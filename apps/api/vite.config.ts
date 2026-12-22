import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/main.ts"],
    // contracts ships TypeScript sources, so it has to be part of the bundle
    deps: { alwaysBundle: ["@present/contracts"] },
  },
});
