import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    fileParallelism: false,
    // a busy computer is slow, not wrong
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
