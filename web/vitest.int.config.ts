import path from "node:path";
import { defineConfig } from "vitest/config";

/** Integration tests against TEST_DATABASE_URL (bakom_test): `npm run test:int`. Files run serially. */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "test/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["test/int/**/*.int.test.ts"],
    fileParallelism: false,
  },
});
