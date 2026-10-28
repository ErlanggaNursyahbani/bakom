import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every module's GET route must answer exactly what the bundle seeds under the same URL (a mismatch renders one
// payload shape from the route and another after the bundle warm-up). Loaders echo their arguments plus a Date, so
// the comparison covers the params each side passes and the JSON round trip.
const { user, echo } = vi.hoisted(() => {
  const user = { id: "u1", role: "super_admin" };
  const at = new Date("2026-10-25T00:00:00.000Z");
  const echo = (name: string) => vi.fn(async (...args: unknown[]) => ({ name, args: args.filter((a) => a !== user), at }));
  return { user, echo };
});

vi.mock("@/lib/auth", () => ({ getApiUser: vi.fn(async () => user) }));
vi.mock("@/lib/olr/data", async (orig) => ({
  ...(await orig<typeof import("@/lib/olr/data")>()),
  overviewPage: echo("overview"),
  presidenPage: echo("presiden"),
}));
vi.mock("@/lib/olr/isu", () => ({ isuPage: echo("isu"), programPage: echo("program") }));
vi.mock("@/lib/olr/kl", () => ({ klPage: echo("kl") }));
vi.mock("@/lib/olr/media", () => ({ mediaPage: echo("media") }));
vi.mock("@/lib/olr/org", () => ({ orgPage: echo("org") }));
vi.mock("@/lib/olr/laporan", () => ({ laporanPage: echo("laporan"), laporanUser: vi.fn(async () => user) }));

import { buildBundle, OLR_BUNDLE } from "@/lib/olr/bundle";
import { GET as overview } from "@/app/api/olr/overview/route";
import { GET as presiden } from "@/app/api/olr/presiden/route";
import { GET as isu } from "@/app/api/olr/isu/route";
import { GET as program } from "@/app/api/olr/program/route";
import { GET as kl } from "@/app/api/olr/kl/route";
import { GET as media } from "@/app/api/olr/media/route";
import { GET as org } from "@/app/api/olr/org/route";
import { GET as laporan } from "@/app/api/olr/laporan/route";
import type { SessionUser } from "@/lib/auth";

const ROUTES: Record<string, (req: NextRequest) => Promise<Response>> = { overview, presiden, isu, program, kl, media, org, laporan };

describe("bundle vs standalone routes", () => {
  beforeEach(() => vi.clearAllMocks());

  it("has a route for every bundle key", () => {
    expect(Object.keys(OLR_BUNDLE).sort()).toEqual(Object.keys(ROUTES).sort());
  });

  for (const d of [undefined, "2026-10-25", "2026-10-28"]) {
    it(`every key's bundled payload equals its route's (d=${d ?? "latest"})`, async () => {
      const bundle = await buildBundle(user as unknown as SessionUser, d, Object.keys(OLR_BUNDLE));
      for (const [key, get] of Object.entries(ROUTES)) {
        const url = OLR_BUNDLE[key].apiUrl(d);
        const res = await get(new NextRequest(new URL(url, "http://imac.local")));
        expect(res.status, key).toBe(200);
        const routeJson = await res.text();
        expect(bundle[key].url, key).toBe(url);
        expect(JSON.stringify(bundle[key].data), key).toBe(routeJson);
        expect(res.headers.get("etag"), key).toBe(bundle[key].etag);
      }
    });
  }
});
