import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const people = await import("@/lib/queries/people");
const { sql } = await import("@/lib/db");

/** Own date and `zz-av-` keys so this never collides with other suites. */
const D = "2002-03-03";
const INST = "zz-av Inst";
const WITH = "zz-av-foto";
const WITHOUT = "zz-av-tanpa";
const LOGO = "/avatars/institutions/zz.webp";
const PHOTO = "/avatars/officials/zz.webp";

async function cleanup() {
  await sql`delete from editions where date = ${D}`;
  await sql`delete from officials where slug in (${WITH}, ${WITHOUT})`;
  await sql`delete from institutions where abbr = ${INST}`;
}

beforeAll(async () => {
  await cleanup();
  await sql`insert into editions (date, headline) values (${D}, 'Uji avatar')`;
  await sql`insert into institutions (abbr, name, logo_path, logo_credit, logo_source_url)
    values (${INST}, 'Instansi Avatar', ${LOGO}, 'Seniman, CC0, Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Z.svg')`;
  await sql`insert into officials (slug, name, institution_abbr, avatar_path, avatar_credit, avatar_source_url)
    values (${WITH}, 'Dengan Foto', ${INST}, ${PHOTO}, 'Fotografer, Public domain, Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Z.jpg'),
           (${WITHOUT}, 'Tanpa Foto', ${INST}, null, null, null)`;
  await sql`insert into statements (edition_date, no, official_slug, institution_abbr, speaker_name, summary, alignment)
    values (${D}, 1, ${WITH}, ${INST}, null, 'a', 'sejalan'),
           (${D}, 2, ${WITHOUT}, ${INST}, null, 'b', 'sejalan'),
           (${D}, 3, null, ${INST}, 'Instansi (pernyataan lembaga)', 'c', 'netral')`;
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("people queries carry avatar columns (bakom_test)", () => {
  it("statements get the speaker photo and the institution logo for fallback", async () => {
    const byNo = new Map((await people.listStatements(D)).map((s) => [s.no, s]));
    expect(byNo.get(1)).toMatchObject({ avatarPath: PHOTO, avatarSourceUrl: "https://commons.wikimedia.org/wiki/File:Z.jpg", logoPath: LOGO });
    expect(byNo.get(2)).toMatchObject({ avatarPath: null, logoPath: LOGO, logoCredit: "Seniman, CC0, Wikimedia Commons" });
    expect(byNo.get(3)).toMatchObject({ avatarPath: null, logoPath: LOGO });
  });

  it("lists, profile and institution detail include the image paths", async () => {
    const st = await people.listStatements(D);
    const off = (await people.listOfficials(D, st)).find((o) => o.slug === WITHOUT);
    expect(off).toMatchObject({ avatarPath: null, logoPath: LOGO });
    expect((await people.listInstitutions(D, st)).find((i) => i.abbr === INST)?.logoPath).toBe(LOGO);
    const o = await people.getOfficial(D, WITH);
    expect(o).toMatchObject({ avatarPath: PHOTO, logoPath: LOGO });
    expect(o?.statements[0]).toMatchObject({ avatarPath: PHOTO, logoPath: LOGO });
    const inst = await people.getInstitution(D, INST);
    expect(inst).toMatchObject({ logoPath: LOGO, logoSourceUrl: "https://commons.wikimedia.org/wiki/File:Z.svg" });
    expect(inst?.officials.find((x) => x.slug === WITH)?.avatarPath).toBe(PHOTO);
  });
});
