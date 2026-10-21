/**
 * Runs once at server start: fail fast on missing/invalid secrets instead of on first use
 * (see instrumentation-node.ts). Skipped during `next build`, which needs no secrets.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    await import("./instrumentation-node");
  }
}
