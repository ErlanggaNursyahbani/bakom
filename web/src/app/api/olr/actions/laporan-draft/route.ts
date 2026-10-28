import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { laporanUser } from "@/lib/olr/laporan";
import type { OlrLaporanHref } from "@/lib/olr/types";
import { periodDraftHref, quickDraftHref, topicDraftHref } from "@/lib/reports/brief-ops";

const schema = z.object({ kind: z.enum(["quick", "topic", "period"]), form: z.record(z.string(), z.string()) });

/**
 * OLR: Generate cepat / Report Topik Custom / Buat laporan periode (createQuickDraftAction, createTopicDraftAction,
 * createPeriodDraftAction; buat_draf_laporan). The form fields as strings; answers where the action would redirect.
 */
export async function POST(req: NextRequest) {
  const user = await laporanUser("buat_draf_laporan");
  if (user instanceof NextResponse) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  const { kind, form } = parsed.data;
  const href =
    kind === "quick"
      ? await quickDraftHref(user, { jenis: form.jenis, d: form.d, isu: form.isu })
      : kind === "topic"
        ? await topicDraftHref(user, { topik: form.topik, d: form.d })
        : await periodDraftHref(user, form);
  return NextResponse.json({ href } satisfies OlrLaporanHref);
}
