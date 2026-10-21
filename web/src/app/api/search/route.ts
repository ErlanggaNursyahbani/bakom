import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";

interface Hit {
  type: string;
  label: string;
  sublabel?: string;
  href: string;
}

/** Command-palette search over issues, officials, institutions, programs. */
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ data: [] });
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

  const [issues, officials, institutions, programs] = await Promise.all([
    sql<{ key: string; name: string }[]>`
      select key, name from issues where name ilike ${like} or short_name ilike ${like} or key ilike ${like}
      order by similarity(name, ${q}) desc limit 5`,
    sql<{ slug: string; name: string; position: string | null }[]>`
      select slug, name, position from officials where name ilike ${like}
      order by similarity(name, ${q}) desc limit 5`,
    sql<{ abbr: string; name: string }[]>`
      select abbr, name from institutions where name ilike ${like} or abbr ilike ${like} limit 5`,
    sql<{ key: string; name: string }[]>`
      select key, name from programs where name ilike ${like} or key ilike ${like} limit 5`,
  ]);

  const data: Hit[] = [
    ...issues.map((r) => ({ type: "Isu", label: r.name, href: `/isu/${encodeURIComponent(r.key)}` })),
    ...officials.map((r) => ({
      type: "Tokoh",
      label: r.name,
      sublabel: r.position ?? undefined,
      href: `/tokoh/${encodeURIComponent(r.slug)}`,
    })),
    ...institutions.map((r) => ({ type: "K/L", label: r.abbr, sublabel: r.name, href: `/tokoh?kl=${encodeURIComponent(r.abbr)}` })),
    ...programs.map((r) => ({ type: "Program", label: r.name, href: `/program/${encodeURIComponent(r.key)}` })),
  ];
  return NextResponse.json({ data });
}
