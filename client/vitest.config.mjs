import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
  // The tests cover plain TypeScript, so skip the app's PostCSS setup.
  css: { postcss: {} },
});
