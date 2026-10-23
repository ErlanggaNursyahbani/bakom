import { describe, expect, it } from "vitest";
import { GAZETTEER_KEYS, articleProvinces, provincesIn, stripDateline } from "./gazetteer";
import { PROVINCE_SHAPES } from "./shapes";

const keys = (s: Set<string>) => [...s].sort();

describe("gazetteer", () => {
  it("covers exactly the 34 provinces of the map geometry", () => {
    expect(PROVINCE_SHAPES).toHaveLength(34);
    expect([...GAZETTEER_KEYS].sort()).toEqual(PROVINCE_SHAPES.map((p) => p.key).sort());
  });

  it("matches province names, abbreviations, capitals and major cities", () => {
    expect(keys(provincesIn("Kabut asap di Pekanbaru, Kalteng dan Sumsel"))).toEqual(["kalimantan-tengah", "riau", "sumatera-selatan"]);
    expect(keys(provincesIn("Antrean BBM di Denpasar meluas ke Jatim"))).toEqual(["bali", "jawa-timur"]);
    expect(keys(provincesIn("Pembangunan IKN dipercepat"))).toEqual(["kalimantan-timur"]);
  });

  it("prefers the longest name so a province is not also counted as its namesake", () => {
    expect(keys(provincesIn("Gubernur Papua Barat Daya dan Kepulauan Riau"))).toEqual(["kepulauan-riau", "papua-barat"]);
    expect(keys(provincesIn("Gempa di Maluku Utara"))).toEqual(["maluku-utara"]);
    expect(keys(provincesIn("Merauke, Papua Selatan"))).toEqual(["papua"]);
  });

  it("is case-sensitive on whole words and skips everyday words and set phrases", () => {
    expect(provincesIn("nasib malang, harga batu bara, serang balik").size).toBe(0);
    expect(provincesIn("Israel Serang Iran; Polda Metro Buru Pelaku").size).toBe(0);
    expect(provincesIn("Kota Taiz Jadi Medan Perang; Bali United menang").size).toBe(0);
    expect(provincesIn("Bandungan dan Solokan").size).toBe(0);
    expect(keys(provincesIn("Banjir di Kota Serang"))).toEqual(["banten"]);
    expect(keys(provincesIn("BANJIR BANDUNG"))).toEqual(["jawa-barat"]);
  });
});

describe("stripDateline", () => {
  it("drops wire datelines at the start of a snippet", () => {
    expect(stripDateline("JPNN.com - JAKARTA - Harga emas turun.")).toBe("Harga emas turun.");
    expect(stripDateline("RRI.CO.ID, Jakarta – Kemenpora menanamkan nilai.")).toBe("Kemenpora menanamkan nilai.");
  });

  it("keeps a snippet whose first clause is a sentence or a capitalised name", () => {
    const s = "Warga Bandung kesal - antrean panjang";
    expect(stripDateline(s)).toBe(s);
    const g = "Gubernur Jawa Barat Dedi Mulyadi - banjir meluas";
    expect(stripDateline(g)).toBe(g);
    expect(stripDateline("Jakarta, CNN Indonesia -- Harga naik")).toBe("Harga naik");
  });

  it("does not count a dateline city but keeps places in the story", () => {
    expect(keys(articleProvinces("Harga emas turun", "JAKARTA - Harga emas Antam hari ini turun."))).toEqual([]);
    expect(keys(articleProvinces("Banjir", "JAKARTA - Banjir melanda Padang."))).toEqual(["sumatera-barat"]);
  });
});
