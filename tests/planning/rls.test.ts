import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/001_schema.sql", "utf8") + readFileSync("supabase/migrations/002_kayit_guvenligi.sql", "utf8");

const tablolar = [
  "gemiler",
  "ekipler",
  "personel",
  "gunluk_kayitlar",
  "izinler",
  "cezalar",
  "atamalar",
  "nobetler",
  "ayarlar",
  "resmi_tatiller",
  "denetim_kayitlari",
  "profiller",
  "plan_durum",
  "excel_onizleme",
];

describe("RLS şeması", () => {
  it("bütün tablolarda RLS açıktır", () => {
    for (const tablo of tablolar) {
      expect(sql).toContain(`alter table ${tablo} enable row level security`);
    }
  });

  it("anonim okuma politikası yoktur", () => {
    expect(sql).not.toMatch(/to anon/i);
    expect(sql).toContain("izleyici");
    expect(sql).toContain("planlayici");
  });
});
