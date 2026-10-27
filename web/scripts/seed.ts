/**
 * Idempotent seed: first admin from env + every data/seed/edition-YYYY-MM-DD/ folder.
 * Missing files are skipped. Edition-scoped lists (recommendations, official_sentiment, kl_topic_edges) are
 * replaced; everything else is upserted. A curated folder takes over a pipeline edition of the same date: the
 * pipeline's issue snapshots for that date are dropped and the pipeline leaves the date alone from then on.
 * Usage: npm run db:seed                          (DATABASE_URL)
 *        npm run db:seed -- --test                (TEST_DATABASE_URL)
 *        npm run db:seed -- --only=2026-10-19     (one edition folder; other editions are not touched)
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { REPO_DIR, requireEnv } from "./env";
import { createSql, type Sql, type TxSql } from "../src/lib/db-core";
import { appendAudit } from "../src/lib/audit-core";
import { hashPassword, passwordProblem } from "../src/lib/auth/password";
import { normalizeLevel, normalizeTier, tierOf } from "../src/lib/viral";

type Json = Record<string, unknown>;
type Tx = TxSql;

const SEED_DIR = path.join(REPO_DIR, "data", "seed");
const warnings: string[] = [];
const warn = (m: string) => warnings.push(m);

// ---------------------------------------------------------------------------
// Loose-input normalizers (seed JSON is hand-extracted from PDFs)
// ---------------------------------------------------------------------------

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  // Number parsing of seed cells ("12,5%"), not sanitisation.
  const n = typeof v === "number" ? v : Number(String(v).replace("%", "").replace(",", ".")); // nosemgrep: javascript.lang.security.audit.incomplete-sanitization.incomplete-sanitization
  return Number.isFinite(n) ? n : null;
};
const int = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const strArr = (v: unknown): string[] => arr(v).map(String).filter(Boolean);
const bool = (v: unknown): boolean => v === true || v === "true" || v === 1;

function alignment(v: unknown): "sejalan" | "perlu_diselaraskan" | "menekan" | "netral" {
  const s = String(v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s.startsWith("sejalan")) return "sejalan";
  if (s.startsWith("perlu")) return "perlu_diselaraskan";
  if (s.startsWith("menekan")) return "menekan";
  return "netral";
}

function sentiment(v: unknown): "positif" | "netral" | "negatif" | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return null;
  if (["positif", "positive", "pos", "pro", "+"].includes(s)) return "positif";
  if (["negatif", "negative", "neg", "kontra", "-"].includes(s)) return "negatif";
  return "netral";
}

function kind(v: unknown): "issue" | "program" | "challenge" {
  const s = String(v ?? "").toLowerCase();
  return s === "program" || s === "challenge" ? s : "issue";
}

/**
 * P1–P3 from the seed: explicit "P1".."P3" wins; else the printed label (Tinggi/Sedang/Rendah);
 * else the block: "arahan_ringkas" (the brief's top directives) = P1, everything else P2.
 * A numeric `priority` in the seed is the printed order and goes to sort_order.
 */
function priority(r: Json): "P1" | "P2" | "P3" {
  const p = String(r.priority ?? "").toUpperCase();
  if (p === "P1" || p === "P2" || p === "P3") return p;
  const label = String(r.priority_label ?? "").toLowerCase();
  if (label === "tinggi") return "P1";
  if (label === "sedang") return "P2";
  if (label === "rendah") return "P3";
  return r.kind === "arahan_ringkas" ? "P1" : "P2";
}

function briefKind(v: unknown): "daily" | "media_summary" | "topic" | "statement_map" {
  const s = String(v ?? "").toLowerCase();
  return s === "media_summary" || s === "topic" || s === "statement_map" ? s : "daily";
}

/** 'YYYY-MM-DD' -> WIB midnight; ISO strings pass through. */
function ts(v: unknown): Date | null {
  const s = str(v);
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00+07:00`) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function dateOnly(v: unknown): string | null {
  const d = ts(v);
  if (!d) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d); // YYYY-MM-DD
}

const prov = (tx: Tx, r: Json) => (r.source && typeof r.source === "object" ? tx.json(r.source as never) : null);
const json = (tx: Tx, v: unknown) => tx.json((v ?? []) as never);

async function readJson(dir: string, file: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(path.join(dir, file), "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error(`${path.basename(dir)}/${file}: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

async function seedAdmin(sql: Sql): Promise<string | null> {
  const email = process.env.BAKOM_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BAKOM_ADMIN_PASSWORD;
  if (!email || !password) {
    warn("BAKOM_ADMIN_EMAIL / BAKOM_ADMIN_PASSWORD belum diisi — admin pertama tidak dibuat.");
    return null;
  }
  const [existing] = await sql<{ id: string }[]>`select id from users where email = ${email}`;
  if (existing) return existing.id;
  const problem = passwordProblem(password, email);
  if (problem) throw new Error(`BAKOM_ADMIN_PASSWORD ditolak: ${problem}`);
  const [created] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash)
    values (${email}, 'Administrator', 'super_admin', ${await hashPassword(password)})
    returning id`;
  await appendAudit(sql, {
    actorId: null,
    action: "user.create",
    targetType: "user",
    targetId: created.id,
    meta: { email, role: "super_admin", via: "seed" },
  });
  console.log(`admin dibuat: ${email} (wajib aktivasi MFA saat login pertama)`);
  return created.id;
}

// ---------------------------------------------------------------------------
// Edition
// ---------------------------------------------------------------------------

async function ensureInstitution(tx: Tx, abbr: string | null): Promise<string | null> {
  if (!abbr) return null;
  const [row] = await tx`select 1 from institutions where abbr = ${abbr}`;
  if (!row) {
    warn(`institusi '${abbr}' tidak ada di institutions.json — dibuat dengan nama = singkatan`);
    await tx`insert into institutions (abbr, name) values (${abbr}, ${abbr}) on conflict do nothing`;
  }
  return abbr;
}

async function seedEdition(sql: Sql, dir: string, date: string, adminId: string | null): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const load = async (f: string) => readJson(dir, f);
  const files = {
    edition: (await load("edition.json")) as Json | null,
    issues: arr<Json>(await load("issues.json")),
    recommendations: arr<Json>(await load("recommendations.json")),
    institutions: arr<Json>(await load("institutions.json")),
    officials: arr<Json>(await load("officials.json")),
    statements: arr<Json>(await load("statements.json")),
    officialSentiment: arr<Json>(await load("official_sentiment.json")),
    outlets: arr<Json>(await load("outlets.json")),
    clusters: arr<Json>(await load("clusters.json")),
    keyArticles: arr<Json>(await load("key_articles.json")),
    programs: arr<Json>(await load("programs.json")),
    series: arr<Json>(await load("series.json")),
    briefs: arr<Json>(await load("briefs.json")),
    klEdges: arr<Json>(await load("kl_topic_edges.json")),
  };

  await sql.begin(async (tx) => {
    // Loading a curated edition is not news (issue_snapshots notification trigger, migration 015).
    await tx`set local bakom.suppress_notifications = 'on'`;
    // A curated edition owns its date: drop snapshots a pipeline run wrote for it before (no-op otherwise).
    await tx`delete from issue_snapshots where edition_date = ${date} and provenance ? 'pipeline'`;
    const e = files.edition ?? {};
    if (e.date && dateOnly(e.date) !== date) warn(`edition.json date ${String(e.date)} ≠ folder ${date}; folder dipakai`);
    await tx`
      insert into editions (date, as_of, "window", headline, summary, status_level, findings, cover_sentence, status_note, provenance)
      values (${date}, ${ts(e.as_of)}, ${str(e.window)}, ${str(e.headline)}, ${str(e.summary)},
              ${normalizeLevel(e.status_level)}, ${json(tx, arr(e.findings))}, ${str(e.cover_sentence)},
              ${str(e.status_note)}, ${prov(tx, e)})
      on conflict (date) do update set as_of = excluded.as_of, "window" = excluded."window",
        headline = excluded.headline, summary = excluded.summary, status_level = excluded.status_level,
        findings = excluded.findings, cover_sentence = excluded.cover_sentence, status_note = excluded.status_note,
        provenance = excluded.provenance, updated_at = now()`;

    for (const r of files.institutions) {
      await tx`
        insert into institutions (abbr, name, type) values (${String(r.abbr)}, ${String(r.name ?? r.abbr)}, ${str(r.type)})
        on conflict (abbr) do update set name = excluded.name, type = excluded.type`;
    }
    counts.institutions = files.institutions.length;

    for (const r of files.officials) {
      const inst = await ensureInstitution(tx, str(r.institution_abbr));
      await tx`
        insert into officials (slug, name, position, institution_abbr, "group")
        values (${String(r.slug)}, ${String(r.name)}, ${str(r.position)}, ${inst}, ${str(r.group)})
        on conflict (slug) do update set name = excluded.name, position = excluded.position,
          institution_abbr = excluded.institution_abbr, "group" = excluded."group"`;
    }
    counts.officials = files.officials.length;

    for (const r of files.issues) {
      const key = String(r.key);
      await tx`
        insert into issues (key, name, short_name, kind, responsible_kl)
        values (${key}, ${String(r.name ?? key)}, ${str(r.short_name)}, ${kind(r.kind)}, ${strArr(r.responsible_kl)})
        on conflict (key) do update set name = excluded.name, short_name = excluded.short_name,
          kind = excluded.kind, responsible_kl = excluded.responsible_kl`;
      const s = (r.snapshot ?? null) as Json | null;
      if (!s) continue;
      const vm = num(s.vm);
      await tx`
        insert into issue_snapshots (edition_date, issue_key, vm, vm_prev, tier, level, kontra_pct, pro_pct,
          online_share, social_share, trigger, summary, analysis, dos, donts, rank, provenance)
        values (${date}, ${key}, ${vm}, ${num(s.vm_prev)}, ${normalizeTier(s.tier) ?? tierOf(vm)}, ${normalizeLevel(s.level)},
          ${num(s.kontra_pct)}, ${num(s.pro_pct)}, ${num(s.online_share)}, ${num(s.social_share)}, ${str(s.trigger)},
          ${str(s.summary)}, ${json(tx, arr(s.analysis))}, ${json(tx, arr(s.dos))}, ${json(tx, arr(s.donts))},
          ${int(s.rank)}, ${prov(tx, s.source ? s : r)})
        on conflict (edition_date, issue_key) do update set vm = excluded.vm, vm_prev = excluded.vm_prev,
          tier = excluded.tier, level = excluded.level, kontra_pct = excluded.kontra_pct, pro_pct = excluded.pro_pct,
          online_share = excluded.online_share, social_share = excluded.social_share, trigger = excluded.trigger,
          summary = excluded.summary, analysis = excluded.analysis, dos = excluded.dos, donts = excluded.donts,
          rank = excluded.rank, provenance = excluded.provenance`;
    }
    counts.issues = files.issues.length;

    const issueKeys = new Set((await tx<{ key: string }[]>`select key from issues`).map((r) => r.key));
    const knownIssue = (v: unknown) => {
      const k = str(v);
      return k && issueKeys.has(k) ? k : null;
    };
    await tx`delete from recommendations where edition_date = ${date}`;
    for (const [i, r] of files.recommendations.entries()) {
      const ik = str(r.issue_key);
      if (ik && !issueKeys.has(ik)) warn(`rekomendasi #${i + 1}: issue_key '${ik}' tidak dikenal — dikosongkan`);
      await tx`
        insert into recommendations (edition_date, issue_key, priority, timing, action, actors, kpi, sort_order,
          product, kind, priority_label, goal, channel, risk, cluster_key, provenance)
        values (${date}, ${ik && issueKeys.has(ik) ? ik : null}, ${priority(r)}, ${str(r.timing)},
                ${String(r.action ?? "")}, ${strArr(r.actors)}, ${str(r.kpi)}, ${int(r.priority) ?? i},
                ${str(r.product)}, ${str(r.kind)}, ${str(r.priority_label)}, ${str(r.goal)}, ${str(r.channel)},
                ${str(r.risk)}, ${str(r.cluster_key)}, ${prov(tx, r)})`;
    }
    counts.recommendations = files.recommendations.length;

    const officialSlugs = new Set((await tx<{ slug: string }[]>`select slug from officials`).map((r) => r.slug));
    for (const [i, r] of files.statements.entries()) {
      let slug = str(r.official_slug);
      if (slug && !officialSlugs.has(slug)) {
        warn(`pernyataan no ${String(r.no)}: official_slug '${slug}' tidak dikenal — dikosongkan`);
        slug = null;
      }
      await tx`
        insert into statements (edition_date, no, date, official_slug, institution_abbr, cluster, summary, alignment,
          is_new, is_trigger, response_net, outlets, url, speaker_name, speaker_position, subtopic, period_tag,
          response_label, urls, provenance)
        values (${date}, ${int(r.no) ?? i + 1}, ${dateOnly(r.date)}, ${slug}, ${await ensureInstitution(tx, str(r.institution_abbr))},
          ${str(r.cluster)}, ${String(r.summary ?? "")}, ${alignment(r.alignment)}, ${bool(r.is_new)}, ${bool(r.is_trigger)},
          ${num(r.response_net)}, ${strArr(r.outlets)}, ${str(r.url)}, ${str(r.speaker_name)}, ${str(r.speaker_position)},
          ${str(r.subtopic)}, ${str(r.period_tag)}, ${str(r.response_label)}, ${strArr(r.urls)}, ${prov(tx, r)})
        on conflict (edition_date, no) do update set date = excluded.date, official_slug = excluded.official_slug,
          speaker_name = excluded.speaker_name, speaker_position = excluded.speaker_position, subtopic = excluded.subtopic,
          period_tag = excluded.period_tag, response_label = excluded.response_label, urls = excluded.urls,
          institution_abbr = excluded.institution_abbr, cluster = excluded.cluster, summary = excluded.summary,
          alignment = excluded.alignment, is_new = excluded.is_new, is_trigger = excluded.is_trigger,
          response_net = excluded.response_net, outlets = excluded.outlets, url = excluded.url, provenance = excluded.provenance`;
    }
    counts.statements = files.statements.length;

    await tx`delete from official_sentiment where edition_date = ${date}`;
    for (const r of files.officialSentiment) {
      let slug = str(r.official_slug);
      if (slug && !officialSlugs.has(slug)) {
        warn(`official_sentiment: '${slug}' tidak dikenal — dikosongkan`);
        slug = null;
      }
      const inst = await ensureInstitution(tx, str(r.institution_abbr));
      await tx`
        insert into official_sentiment (edition_date, scope, official_slug, institution_abbr, net_news, net_comments,
          net_comments_like_weighted, n, note, provenance)
        values (${date}, ${str(r.scope) ?? "umum"}, ${slug}, ${inst}, ${num(r.net_news)}, ${num(r.net_comments)},
          ${num(r.net_comments_like_weighted)}, ${int(r.n)}, ${str(r.note)}, ${prov(tx, r)})
        on conflict (edition_date, scope, official_slug, institution_abbr) do update set net_news = excluded.net_news,
          net_comments = excluded.net_comments, net_comments_like_weighted = excluded.net_comments_like_weighted,
          n = excluded.n, note = excluded.note, provenance = excluded.provenance`;
    }
    counts.official_sentiment = files.officialSentiment.length;

    await tx`delete from outlet_stats where edition_date = ${date}`;
    for (const r of files.outlets) {
      const name = String(r.name);
      await tx`insert into media_outlets (name, type) values (${name}, ${str(r.type)})
               on conflict (name) do update set type = coalesce(excluded.type, media_outlets.type)`;
      await tx`
        insert into outlet_stats (edition_date, scope, outlet, articles, score, volume_rank, note, provenance)
        values (${date}, ${str(r.scope) ?? "umum"}, ${name}, ${int(r.articles)}, ${num(r.score)}, ${int(r.volume_rank)},
          ${str(r.note)}, ${prov(tx, r)})
        on conflict (edition_date, scope, outlet) do update set articles = excluded.articles, score = excluded.score,
          volume_rank = excluded.volume_rank, note = excluded.note, provenance = excluded.provenance`;
    }
    counts.outlets = files.outlets.length;

    for (const r of files.clusters) {
      await tx`
        insert into clusters (edition_date, key, name, share_pct, score, positive_narrative, critical_narrative,
          scope, issue_key, "window", provenance)
        values (${date}, ${String(r.key)}, ${String(r.name ?? r.key)}, ${num(r.share_pct)}, ${num(r.score)},
                ${str(r.positive_narrative)}, ${str(r.critical_narrative)}, ${str(r.scope) ?? "umum"},
                ${knownIssue(r.issue_key)}, ${str(r.window)}, ${prov(tx, r)})
        on conflict (edition_date, key) do update set name = excluded.name, share_pct = excluded.share_pct,
          scope = excluded.scope, issue_key = excluded.issue_key, "window" = excluded."window",
          score = excluded.score, positive_narrative = excluded.positive_narrative,
          critical_narrative = excluded.critical_narrative, provenance = excluded.provenance`;
    }
    counts.clusters = files.clusters.length;

    for (const r of files.keyArticles) {
      const title = String(r.title ?? "");
      const rawId = createHash("sha1").update(`${date}|${title}|${String(r.outlet ?? "")}`).digest("hex");
      await tx`
        insert into articles (url, title, outlet, published_at, is_key, bullets, category, sentiment, issue_key,
          cluster_key, source, raw_id, provenance)
        values (${str(r.url)}, ${title}, ${str(r.outlet)}, ${ts(r.published_at)}, true, ${json(tx, arr(r.bullets))},
          ${str(r.category)}, ${sentiment(r.sentiment)}, ${knownIssue(r.issue_key)}, ${str(r.cluster_key)}, 'seed',
          ${rawId}, ${prov(tx, r)})
        on conflict (source, raw_id) do update set url = excluded.url, title = excluded.title, outlet = excluded.outlet,
          cluster_key = excluded.cluster_key,
          published_at = excluded.published_at, bullets = excluded.bullets, category = excluded.category,
          sentiment = excluded.sentiment, issue_key = excluded.issue_key, provenance = excluded.provenance`;
    }
    counts.key_articles = files.keyArticles.length;

    for (const r of files.programs) {
      const key = String(r.key);
      await tx`insert into programs (key, name, issue_key) values (${key}, ${String(r.name ?? key)}, ${knownIssue(r.issue_key)})
               on conflict (key) do update set name = excluded.name, issue_key = excluded.issue_key`;
      const s = (r.snapshot ?? null) as Json | null;
      if (!s) continue;
      await tx`
        insert into program_snapshots (edition_date, program_key, social_pro, social_kontra, news_verdict, subtopics,
          top_comment_paraphrase, vm, level, social_note, news_sentiment, provenance)
        values (${date}, ${key}, ${num(s.social_pro)}, ${num(s.social_kontra)}, ${str(s.news_verdict)},
          ${json(tx, arr(s.subtopics))}, ${str(s.top_comment_paraphrase)}, ${num(s.vm)}, ${normalizeLevel(s.level)},
          ${str(s.social_note)}, ${s.news_sentiment ? tx.json(s.news_sentiment as never) : null}, ${prov(tx, s.source ? s : r)})
        on conflict (edition_date, program_key) do update set social_pro = excluded.social_pro,
          social_kontra = excluded.social_kontra, news_verdict = excluded.news_verdict, subtopics = excluded.subtopics,
          top_comment_paraphrase = excluded.top_comment_paraphrase, vm = excluded.vm, level = excluded.level,
          social_note = excluded.social_note, news_sentiment = excluded.news_sentiment,
          provenance = excluded.provenance`;
    }
    counts.programs = files.programs.length;

    let points = 0;
    for (const r of files.series) {
      await tx`
        insert into series_meta (series_key, label, unit, note, provenance)
        values (${String(r.series_key)}, ${str(r.label)}, ${str(r.unit)}, ${str(r.note)}, ${prov(tx, r)})
        on conflict (series_key) do update set label = excluded.label, unit = excluded.unit, note = excluded.note,
          provenance = excluded.provenance`;
      for (const p of arr<Json>(r.points)) {
        const at = ts(p.ts);
        if (!at) continue;
        await tx`insert into series (series_key, ts, value) values (${String(r.series_key)}, ${at}, ${num(p.value)})
                 on conflict (series_key, ts) do update set value = excluded.value`;
        points++;
      }
    }
    counts.series_points = points;

    for (const r of files.briefs) {
      const k = briefKind(r.kind);
      const title = String(r.title ?? "Brief");
      const [brief] = await tx<{ id: string }[]>`
        insert into briefs (edition_date, kind, title, created_by, classification, topic_key, as_of, provenance)
        values (${date}, ${k}, ${title}, ${adminId}, ${str(r.classification)}, ${str(r.topic_key)}, ${ts(r.as_of)}, ${prov(tx, r)})
        on conflict (edition_date, kind, title) do update set classification = excluded.classification,
          topic_key = excluded.topic_key, as_of = excluded.as_of, provenance = excluded.provenance
        returning id`;
      // Version 1 is the seed draft; never overwrite versions people may have edited since.
      await tx`
        insert into brief_versions (brief_id, version, content, author_id, change_note)
        values (${brief.id}, 1, ${tx.json({ sections: arr(r.sections) } as never)}, ${adminId}, 'Draf awal dari data seed')
        on conflict (brief_id, version) do nothing`;
    }
    counts.briefs = files.briefs.length;

    await tx`delete from kl_topic_edges where edition_date = ${date}`;
    for (const r of files.klEdges) {
      const kindOf = r.target_kind === "instansi" ? "instansi" : "topik";
      const target = String(r.target ?? "").trim();
      if (kindOf === "instansi") await ensureInstitution(tx, target);
      await tx`
        insert into kl_topic_edges (edition_date, scope, source_abbr, target_kind, target, weight, is_new, provenance)
        values (${date}, ${str(r.scope) ?? "umum"}, ${await ensureInstitution(tx, String(r.source_abbr))}, ${kindOf}, ${target},
                ${num(r.weight) ?? 0}, ${bool(r.is_new)}, ${prov(tx, r)})`;
    }
    counts.kl_topic_edges = files.klEdges.length;
  });
  return counts;
}

// ---------------------------------------------------------------------------
// Avatars: data/seed/avatars.json -> officials.avatar_* / institutions.logo_* (docs/avatars.md)
// ---------------------------------------------------------------------------

async function seedAvatars(sql: Sql): Promise<void> {
  const data = (await readJson(SEED_DIR, "avatars.json")) as Json | null;
  if (!data) {
    warn("avatars.json tidak ada — avatar dilewati");
    return;
  }
  const credit = (r: Json) => `${String(r.artist ?? "Tidak diketahui")}, ${String(r.license ?? "lisensi tidak diketahui")}, Wikimedia Commons`;
  let people = 0;
  let logos = 0;
  await sql.begin(async (tx) => {
    for (const r of arr<Json>(data.officials)) {
      const hit = await tx`update officials set avatar_path = ${str(r.file)}, avatar_credit = ${credit(r)},
        avatar_source_url = ${str(r.source_url)} where slug = ${String(r.slug)}`;
      if (hit.count) people++;
      else warn(`avatar: pejabat ${String(r.slug)} tidak ada`);
    }
    for (const r of arr<Json>(data.institutions)) {
      // Bakom shows the client's official seal (CLAUDE.md brand assets), which needs no Commons credit.
      const seal = r.abbr === "Bakom";
      const hit = await tx`update institutions set logo_path = ${seal ? "/brand/bakom-seal.png" : str(r.file)},
        logo_credit = ${seal ? null : credit(r)}, logo_source_url = ${seal ? null : str(r.source_url)}
        where abbr = ${String(r.abbr)}`;
      if (hit.count) logos++;
      else warn(`avatar: instansi ${String(r.abbr)} tidak ada`);
    }
  });
  console.log(`avatars: pejabat=${people} instansi=${logos}`);
}

async function main() {
  const url = process.argv.includes("--test") ? requireEnv("TEST_DATABASE_URL") : requireEnv("DATABASE_URL");
  const sql = createSql(url, { max: 1 });
  try {
    const adminId = await seedAdmin(sql);
    const only = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
    if (only !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(only)) throw new Error(`--only harus YYYY-MM-DD, bukan '${only}'`);
    let folders: string[] = [];
    try {
      folders = (await readdir(SEED_DIR)).filter((f) => /^edition-\d{4}-\d{2}-\d{2}$/.test(f) && (!only || f === `edition-${only}`)).sort();
    } catch {
      warn(`folder ${SEED_DIR} tidak ada — tidak ada data edisi`);
    }
    if (only && folders.length === 0) throw new Error(`folder edition-${only} tidak ada di ${SEED_DIR}`);
    for (const folder of folders) {
      const dir = path.join(SEED_DIR, folder);
      const jsonFiles = (await readdir(dir)).filter((f) => f.endsWith(".json"));
      if (jsonFiles.length === 0) {
        warn(`${folder}: belum ada file JSON — dilewati`);
        continue;
      }
      const counts = await seedEdition(sql, dir, folder.slice("edition-".length), adminId);
      console.log(`${folder}: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(" ")}`);
    }
    await seedAvatars(sql);
    for (const w of warnings) console.warn(`peringatan: ${w}`);
    console.log("seed selesai.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
