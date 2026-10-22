/**
 * Demo mode without login (BAKOM_DEMO_NO_LOGIN=1): every request acts as the env admin (BAKOM_ADMIN_EMAIL).
 * Only honoured when APP_URL points at this machine, so it can never switch on for a deployed server.
 * Plain process.env reads: the proxy imports this too.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function demoNoLogin(): boolean {
  if (process.env.BAKOM_DEMO_NO_LOGIN !== "1") return false;
  try {
    return LOCAL_HOSTS.has(new URL(process.env.APP_URL ?? "").hostname);
  } catch {
    return false;
  }
}
