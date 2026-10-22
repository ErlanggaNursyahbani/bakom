/**
 * Demo mode (BAKOM_DEMO_NO_LOGIN=1): a correct password signs in without MFA (the demo accounts from
 * scripts/demo-accounts.ts). Only honoured when APP_URL points at this machine, unless BAKOM_DEMO_PUBLIC=1 also
 * opts a deployed demo in (the user-approved Vercel demo). Plain process.env reads: the proxy imports this too.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function demoNoLogin(): boolean {
  if (process.env.BAKOM_DEMO_NO_LOGIN !== "1") return false;
  if (process.env.BAKOM_DEMO_PUBLIC === "1") return true;
  try {
    return LOCAL_HOSTS.has(new URL(process.env.APP_URL ?? "").hostname);
  } catch {
    return false;
  }
}
