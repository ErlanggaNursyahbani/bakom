import { sql } from "./db";

export const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1440, height: 900 },
];

/** Every app route (contract §3). Dynamic segments are filled from the test DB at run time. */
export const APP_ROUTES = [
  "/",
  "/presiden",
  "/isu",
  "/isu/[key]",
  "/kl",
  "/kl/[slug]",
  "/media",
  "/program",
  "/program/[key]",
  "/laporan",
  "/laporan/[id]",
  "/laporan/[id]/print",
  "/panduan",
  "/admin/pengguna",
  "/admin/log",
  "/admin/kesehatan",
  "/admin/pengaturan",
  "/profil",
];

/** Routes with a range mode (CONTRACT "Date range"). */
export const RANGE_ROUTES = ["/", "/isu", "/isu/[key]", "/kl", "/kl/[slug]", "/media", "/program", "/program/[key]", "/laporan"];

const SAMPLE: Record<string, () => Promise<{ v: string | null }[]>> = {
  "[key]@/isu": () => sql`select key as v from issues order by key limit 1`,
  "[slug]@/kl": () => sql`select slug as v from officials order by slug limit 1`,
  "[key]@/program": () => sql`select key as v from programs order by key limit 1`,
  "[id]@/laporan": () => sql`select id::text as v from briefs order by created_at limit 1`,
};

/** Concrete URL for a route pattern, or null when the test DB has nothing to point it at. */
export async function resolveRoute(pattern: string): Promise<string | null> {
  const m = pattern.match(/^(\/[^/]+)\/(\[[a-z]+\])(.*)$/);
  if (!m) return pattern;
  const [, base, segment, rest] = m;
  const [row] = await SAMPLE[`${segment}@${base}`]();
  return row?.v ? `${base}/${encodeURIComponent(row.v)}${rest}` : null;
}
