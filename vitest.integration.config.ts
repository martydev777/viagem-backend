import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",

    include: [
      "src/tests/integration/**/*.integration.test.ts",
    ],

    setupFiles: [
      "src/tests/integration/setup.ts",
    ],

    fileParallelism: false,

    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

