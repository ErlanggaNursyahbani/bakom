import { env } from "@/lib/env";

// Exit instead of throwing: Next would otherwise keep serving 500s, and the container would look alive.
try {
  env();
} catch (err) {
  console.error(`[bakom] ${(err as Error).message}`);
  process.exit(1);
}
