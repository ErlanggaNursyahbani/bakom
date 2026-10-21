import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** Unit tests: `npm test`. Files: src/**\/*.test.ts(x) and test/**\/*.test.ts(x) (not test/int). */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "test/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    exclude: ["test/int/**", "node_modules/**"],
    setupFiles: ["test/setup.ts"],
    env: {
      TZ: "UTC",
      SESSION_SECRET: "test-session-secret-0123456789abcdef0123456789",
      TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
      DATABASE_URL: "postgres://unused/unused",
    },
  },
});
