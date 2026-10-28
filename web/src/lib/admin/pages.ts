import "server-only";
import { parseVmExample } from "@/components/panduan/model";
import { auditView } from "@/lib/audit";
import type { Session, SessionUser } from "@/lib/auth";
import { can } from "@/lib/auth/capabilities";
import { first } from "@/lib/page";
import {
  appInfo,
  auditActions,
  auditCount,
  auditEntry,
  auditPage,
  dbHealth,
  getSessionSetting,
  lastChainCheck,
  latestEdition,
  latestRunsPerFlow,
  listUserOptions,
  listUsers,
  myAccount,
  mySessions,
  recentErrors,
  settingsHistory,
  sourceStatuses,
  userActivity,
} from "@/lib/queries/admin";
import { getVmExample } from "@/lib/queries/issues";
import { getLevelExample, listEditionLines, listSourceDocs } from "@/lib/queries/panduan";
import { getSetting, getSettingRecord } from "@/lib/settings";
import { pageInfo, parseAuditFilter } from "./audit-filter";
import { describeUserAgent, sessionRef } from "./sessions";

/**
 * Data of the Sistem pages, /profil and /panduan: one loader per page, used by the server page (app/(app)/...) and
 * its OLR JSON route (/api/olr/...), so both read the same queries. The server page writes the view audit entry here;
 * the OLR route passes `audit: false` (its payload may be prefetched) and the OLR page writes the same entry when shown.
 * Callers ran the page's auth check (requireCapability / getApiUser + can) first.
 */

type Params = Record<string, string | string[] | undefined>;

/** /admin/kesehatan (lihat_log_audit). */
export async function loadKesehatan(admin: SessionUser, { audit = true } = {}) {
  const now = new Date();
  const db = await dbHealth();
  // The (app) layout already queried the DB, so it is reachable here; dbHealth only reports details.
  const [flows, sources, edition, errors, chain, app] = await Promise.all([
    latestRunsPerFlow(),
    sourceStatuses(),
    latestEdition(),
    recentErrors(),
    lastChainCheck(),
    appInfo(),
  ]);
  if (audit) await auditView(admin.id, "/admin/kesehatan");
  return { now, db, flows, sources, edition, errors, chain, app };
}
export type KesehatanData = Awaited<ReturnType<typeof loadKesehatan>>;

/** /admin/log (lihat_log_audit): the filtered page and the ?item= entry. */
export async function loadLog(admin: SessionUser, sp: Params, { audit = true } = {}) {
  const filter = parseAuditFilter(sp);
  const itemId = Number.parseInt(first(sp.item) ?? "", 10);
  const [total, actions, users, chain] = await Promise.all([auditCount(filter), auditActions(), listUserOptions(), lastChainCheck()]);
  const info = pageInfo(total, filter.page);
  const [rows, selected] = await Promise.all([
    auditPage(filter, info.offset),
    Number.isSafeInteger(itemId) && itemId > 0 ? auditEntry(itemId) : Promise.resolve(null),
  ]);
  const filters = { ...filter, page: undefined };
  if (audit) await auditView(admin.id, "/admin/log", { filters, page: info.page, ...(selected ? { item: selected.id } : {}) });
  return { filter, info, total, actions, users, chain, rows, selected, canExport: can(admin, "ekspor_csv") };
}
export type LogData = Awaited<ReturnType<typeof loadLog>>;

/** /admin/pengaturan (Sistem area; read-only without ubah_pengaturan). */
export async function loadPengaturan(admin: SessionUser, { audit = true } = {}) {
  // Admin reads the settings; only Super Admin changes them (the actions check ubah_pengaturan too).
  const readOnly = !can(admin, "ubah_pengaturan");
  const [viral, calibration, fourEyes, session, history] = await Promise.all([
    getSettingRecord("viral_meter"),
    getSettingRecord("viral_calibration"),
    getSettingRecord("four_eyes"),
    getSessionSetting(),
    settingsHistory(),
  ]);
  if (audit) await auditView(admin.id, "/admin/pengaturan");
  return { readOnly, viral, calibration, fourEyes, session, history };
}
export type PengaturanData = Awaited<ReturnType<typeof loadPengaturan>>;

/** /admin/pengguna (kelola_pengguna): every user (status/search filter client-side) and the ?item= user's activity. */
export async function loadPengguna(admin: SessionUser, itemId: string | undefined, { audit = true } = {}) {
  const [users, session, fourEyes] = await Promise.all([listUsers(), getSessionSetting(), getSetting("four_eyes")]);
  const selected = itemId ? users.find((u) => u.id === itemId) : undefined;
  const activity = selected ? await userActivity(selected.id) : [];
  if (audit) await auditView(admin.id, "/admin/pengguna", selected ? { item: selected.id } : {});
  return { me: { id: admin.id, role: admin.role }, users, session, fourEyes, activity };
}
export type PenggunaData = Awaited<ReturnType<typeof loadPengguna>>;

/** /profil: own account and sessions. Session rows carry an opaque ref, never the token hash. */
export async function loadProfil(session: Session) {
  const user = session.user;
  const [account, sessions] = await Promise.all([myAccount(user.id), mySessions(user.id)]);
  return {
    user: { name: user.name, email: user.email, role: user.role },
    account,
    sessions: sessions.map((s) => ({
      ref: sessionRef(s.tokenHash),
      current: s.tokenHash === session.tokenHash,
      device: describeUserAgent(s.userAgent),
      ip: s.ip,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
    })),
  };
}
export type ProfilData = Awaited<ReturnType<typeof loadProfil>>;

/** Days listed under "Ringkasan 1 kalimat". */
const EDITION_LINES = 14;

/** /panduan (any signed-in user): live settings and the worked examples. */
export async function loadPanduan() {
  const [meter, calibration, record, levelRow, lines, sources] = await Promise.all([
    getSettingRecord("viral_meter"),
    getSettingRecord("viral_calibration"),
    getVmExample(),
    getLevelExample(),
    listEditionLines(EDITION_LINES),
    listSourceDocs(),
  ]);
  // The provenance blob is only needed for the example: send the parsed numbers, not the blob.
  const example = record ? parseVmExample(record.provenance) : null;
  return {
    meter,
    calibration,
    record: record ? { name: record.name, date: record.date, vm: record.vm } : null,
    example,
    levelRow,
    lines,
    sources,
  };
}
export type PanduanData = Awaited<ReturnType<typeof loadPanduan>>;
