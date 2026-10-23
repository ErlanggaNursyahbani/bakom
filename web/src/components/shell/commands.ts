/**
 * Command palette entries (pure; unit-tested in commands.test.ts). Groups: Modul, Hasil pencarian, Profiling aktor,
 * Report topik custom, Tanggal, Report cepat, Panduan, Sistem, Akun.
 */
import { fmtDate } from "@/lib/format";
import { ADMIN_NAV, PRODUCT_NAV, SYSTEM_NAV } from "@/lib/nav";
import { hrefWith, rangeQuery } from "@/lib/range";
import type { EditionOption } from "./EditionPicker";

/** One palette entry: a link, or the logout action. */
export interface Command {
  group: string;
  label: string;
  sublabel?: string;
  /** Keyboard hint shown on the right (module number). */
  hint?: string;
  /** Extra words the filter matches. */
  keywords?: string;
  href?: string;
  logout?: true;
}

export interface Hit {
  type: string;
  label: string;
  sublabel?: string;
  href: string;
}

/** Quick-generate entries on /laporan (`?cepat=<id>`, read by the Generate Report page). */
export const QUICK_REPORTS = [
  { id: "daily", label: "Daily Brief" },
  { id: "flash", label: "Flash isu" },
  { id: "presiden", label: "President & VP" },
  { id: "program", label: "Program Prioritas" },
  { id: "kl", label: "K/L" },
] as const;

const TOPIC_MIN = 3;
export const SEARCH_MIN = 2;
const DATES_IDLE = 5;
const DATES_MATCHED = 8;

/** Path + extra params, keeping the selected day or range. */
function withRange(path: string, range: string, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams(range.slice(1));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const q = p.toString();
  return `${path}${q ? `?${q}` : ""}`;
}

/** Every palette command for the current query (pure; unit-tested). `hits` = server entity search results. */
export function buildCommands(opts: {
  q: string;
  isAdmin: boolean;
  /** Tier may profile actors (profiling_aktor) / draft reports (buat_draf_laporan); otherwise those groups are hidden. */
  canProfile: boolean;
  canDraft: boolean;
  editions: EditionOption[];
  pathname: string;
  search: URLSearchParams;
  hits: Hit[];
}): Command[] {
  const { isAdmin, canProfile, canDraft, editions, pathname, search, hits } = opts;
  const raw = opts.q.trim();
  const term = raw.toLowerCase();
  const range = rangeQuery(search);
  const match = (c: Command) => !term || [c.label, c.sublabel, c.keywords].some((t) => t?.toLowerCase().includes(term));

  const modules: Command[] = PRODUCT_NAV.map((n, i) => ({
    group: "Modul",
    label: n.label,
    hint: String(i + 1),
    keywords: `${n.section} ${n.question} buka modul`,
    href: `${n.href}${range}`,
  }));
  const system: Command[] = [...SYSTEM_NAV, ...(isAdmin ? ADMIN_NAV : [])].map((n) => ({
    group: "Sistem",
    label: n.label,
    sublabel: n.question,
    keywords: n.section,
    href: `${n.href}${range}`,
  }));
  const latest = editions[0]?.date;
  const dates: Command[] = latest
    ? editions.map((e) => ({
        group: "Tanggal",
        label: `Buka edisi ${fmtDate(e.date, "EEEE, d MMM yyyy")}`,
        sublabel: e.kind === "curated" ? "Edisi kurasi" : "Edisi pipeline (Viral Meter)",
        keywords: `${e.date} tanggal edisi`,
        href: hrefWith(pathname, search, { mode: "day", date: e.date }, latest),
      }))
    : [];
  const reports: Command[] = QUICK_REPORTS.map((r) => ({
    group: "Report cepat",
    label: `Generate ${r.label}`,
    sublabel: "Draf dari data edisi terpilih",
    keywords: "laporan report generate cepat",
    href: withRange("/laporan", range, { cepat: r.id }),
  }));
  const guide: Command = {
    group: "Panduan",
    label: "Cara menghitung Viral Meter",
    sublabel: "Knowledge Management",
    keywords: "vm rumus panduan km",
    href: "/panduan#vm",
  };
  const profiling: Command =
    raw.length >= SEARCH_MIN
      ? { group: "Profiling aktor", label: `Profil aktor: “${raw}”`, href: withRange("/isu", range, { q: raw }) }
      : { group: "Profiling aktor", label: "Telusuri aktor (Profiling)", keywords: "profil aktor tokoh akun", href: withRange("/isu", range) };
  const topic: Command[] =
    canDraft && raw.length >= TOPIC_MIN
      ? [{ group: "Report topik custom", label: `Buat report topik: “${raw}”`, href: withRange("/laporan", range, { topik: raw }) }]
      : [];
  const account: Command[] = [
    { group: "Akun", label: "Profil", keywords: "akun sandi mfa", href: "/profil" },
    { group: "Akun", label: "Logout", keywords: "keluar sign out akun", logout: true },
  ];
  const found: Command[] =
    raw.length >= SEARCH_MIN
      ? hits.map((h) => ({ group: "Hasil pencarian", label: h.label, sublabel: h.sublabel ? `${h.type} · ${h.sublabel}` : h.type, href: h.href }))
      : [];

  return [
    ...modules.filter(match),
    ...found,
    ...(!canProfile ? [] : raw.length >= SEARCH_MIN ? [profiling] : [profiling].filter(match)),
    ...topic,
    ...dates.filter(match).slice(0, term ? DATES_MATCHED : DATES_IDLE),
    ...(canDraft ? reports.filter(match) : []),
    ...[guide].filter(match),
    ...system.filter(match),
    ...account.filter(match),
  ];
}
