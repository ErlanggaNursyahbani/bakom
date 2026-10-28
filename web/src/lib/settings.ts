import "server-only";
import { z } from "zod";
import { sql } from "./db";
import { writeAudit } from "./audit";
import { DEFAULT_VIRAL_CALIBRATION, DEFAULT_VIRAL_CONFIG, type ViralConfig } from "./viral";

/**
 * Typed, versioned settings. Every write bumps `version`, copies the value into
 * settings_history and writes a 'settings.update' audit entry.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const schemas = {
  viral_meter: z.object({
    tierGoldMin: z.number().min(0).max(100),
    tierRedMin: z.number().min(0).max(100),
    siagaVmHigh: z.number().min(0).max(100),
    siagaKontraHigh: z.number().min(0).max(100),
    siagaVmMid: z.number().min(0).max(100),
    siagaKontraMid: z.number().min(0).max(100),
  }).refine((v) => v.tierGoldMin < v.tierRedMin, "Batas emas harus di bawah batas merah"),
  four_eyes: z.object({ enabled: z.boolean() }),
  // The client's reference method (pipeline/README.md, Score); changed by migration, not by the admin form.
  // A row of the old fitted shape (no `method`) fails this schema, so the defaults apply until migration 025.
  viral_calibration: z.object({
    method: z.literal("reference-2026-10"),
    wViral: z.number().min(0).max(1),
    triggerBonus: z.number().min(0).max(20),
    momentumMinVolume: z.number().min(0),
    triggers: z.array(z.object({ issue: z.string(), from: isoDate, to: isoDate.optional(), label: z.string().optional() })),
  }),
};

export type SettingKey = keyof typeof schemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof schemas)[K]>;

const DEFAULTS: { [K in SettingKey]: SettingValue<K> } = {
  viral_meter: DEFAULT_VIRAL_CONFIG,
  four_eyes: { enabled: true },
  viral_calibration: DEFAULT_VIRAL_CALIBRATION,
};

export interface SettingRecord<K extends SettingKey> {
  key: K;
  value: SettingValue<K>;
  version: number;
  updatedBy: string | null;
  updatedAt: Date | null;
}

export async function getSettingRecord<K extends SettingKey>(key: K): Promise<SettingRecord<K>> {
  const [row] = await sql<{ value: unknown; version: number; updatedBy: string | null; updatedAt: Date }[]>`
    select value, version, updated_by, updated_at from settings where key = ${key}`;
  const parsed = row ? schemas[key].safeParse(row.value) : null;
  if (!row || !parsed?.success) {
    return { key, value: DEFAULTS[key], version: row?.version ?? 0, updatedBy: null, updatedAt: null };
  }
  return { key, value: parsed.data as SettingValue<K>, version: row.version, updatedBy: row.updatedBy, updatedAt: row.updatedAt };
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  return (await getSettingRecord(key)).value;
}

export function getViralConfig(): Promise<ViralConfig> {
  return getSetting("viral_meter");
}

/**
 * Validate and save a new version. Throws z.ZodError on invalid input.
 * `expectedVersion` (optional) gives optimistic concurrency: throws if someone saved in between.
 */
export async function updateSetting<K extends SettingKey>(
  key: K,
  value: unknown,
  actorId: string,
  expectedVersion?: number,
): Promise<SettingRecord<K>> {
  const parsed = schemas[key].parse(value) as SettingValue<K>;
  const saved = await sql.begin(async (tx) => {
    const [cur] = await tx<{ version: number; value: unknown }[]>`
      select version, value from settings where key = ${key} for update`;
    if (expectedVersion !== undefined && (cur?.version ?? 0) !== expectedVersion) {
      throw new Error("Pengaturan sudah diubah pengguna lain. Muat ulang halaman.");
    }
    const version = (cur?.version ?? 0) + 1;
    const [row] = await tx<{ updatedAt: Date }[]>`
      insert into settings (key, value, version, updated_by, updated_at)
      values (${key}, ${tx.json(parsed as never)}, ${version}, ${actorId}, now())
      on conflict (key) do update set value = excluded.value, version = excluded.version,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at
      returning updated_at`;
    await tx`
      insert into settings_history (key, version, value, updated_by, updated_at)
      values (${key}, ${version}, ${tx.json(parsed as never)}, ${actorId}, ${row.updatedAt})`;
    await writeAudit(
      { actorId, action: "settings.update", targetType: "setting", targetId: key, meta: { version, previous: cur?.value ?? null, value: parsed } },
      tx,
    );
    return { version, updatedAt: row.updatedAt };
  });
  return { key, value: parsed, version: saved.version, updatedBy: actorId, updatedAt: saved.updatedAt };
}
