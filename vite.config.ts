import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    // Prose is owned by the orchestrator and is not reformatted by the toolchain.
    ignorePatterns: ["**/*.md", "specs/**", "docs/**", "supabase/.temp/**", "design/**"],
  },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
