import { resolve } from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "src"),
      "@integrations": resolve(import.meta.dirname, "integrations"),
      "@test": resolve(import.meta.dirname, "test"),
      "@public": resolve(import.meta.dirname, "public"),
      "@scripts": resolve(import.meta.dirname, "scripts"),
    },
  },
  test: {
    include: ["test/oracles/**/*.oracle.vitest.ts"],
  },
});
