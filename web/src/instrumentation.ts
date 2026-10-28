/**
 * Runs once at server start: fail fast on missing/invalid secrets instead of on first use
 * (see instrumentation-node.ts). Skipped during `next build`, which needs no secrets.
 */
export async function register(): Promise<void> {
  // The OLR speed-test Vercel build (next.config OLR_TEST) has no server-side data and none of these secrets.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build" && process.env.BAKOM_OLR_TEST !== "1") {
    await import("./instrumentation-node");
  }
}
