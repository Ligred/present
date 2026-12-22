import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    fileParallelism: false,
  },
});
