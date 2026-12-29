import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Keep the suite scoped to SPECORS source tests. Development sandboxes may
    // contain unrelated cached agent/plugin test files outside the repository.
    include: ["src/**/*.test.ts"],
    exclude: [
      "node_modules/**",
      "dist/**",
      "src-tauri/**",
      ".codex/**",
      ".claude/**",
      ".productos/**",
    ],
  },
});
