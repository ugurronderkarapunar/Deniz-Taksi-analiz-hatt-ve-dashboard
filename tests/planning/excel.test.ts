import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { benzerAdlar, excelOku } from "@/lib/planning/excel";
import { hucreAdiEslesir } from "@/lib/planning/text";

function kitap(): Buffer {
  const wb = XLSX.utils.book_new();
  const izinci = [
    ["Ad", "Ünvan", 46083, 46084],
    ["Ayşe Deniz", "Kaptan", "1.GÜNDÜZ", "İZİN"],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(izinci), " ANA İZİNCİLER ");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["Ad", "Başlangıç", "Bitiş"],
      ["Mert Kaya", "2026-03-02", ""],
    ]),
    "CEZALI 8-5",
  );
  const sabit: (string | number)[][] = Array.from({ length: 12 }, () => ["", "", ""]);
  sabit[0][0] = "HALİÇ 1";
  sabit[2][1] = "Kaptan Bir";
  sabit[2][2] = "Gemici Bir";
  sabit[5][1] = "Kaptan İki";
  sabit[5][2] = "Gemici İki";
  sabit[8][1] = "Kaptan Üç";
  sabit[8][2] = "Gemici Üç";
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sabit), "ANA SABİTLER DOLMUS");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

describe("excel", () => {
  it("sayfa adı boşluklarını yok sayar ve günlük kaydı okur", () => {
    const ozet = excelOku(kitap());
    expect(ozet.izinciler[0]?.ad).toBe("Ayşe Deniz");
    expect(ozet.gunlukler.some((g) => g.metin === "İZİN")).toBe(true);
    expect(ozet.cezalar[0]?.bitis).toBeNull();
    expect(ozet.gemiler.some((g) => g.ad === "HALİÇ 1")).toBe(true);
    expect(ozet.sabitler).toHaveLength(6);
  });

  it("gerçek yerleşimde grup satırından gemi ve kadro okur", () => {
    const wb = XLSX.utils.book_new();
    const sabit: string[][] = Array.from({ length: 8 }, () => Array(4).fill(""));
    sabit[0][0] = "HALİÇ 1";
    sabit[1][0] = "1.GRUP";
    sabit[1][1] = "KAPTAN";
    sabit[1][2] = "GEMİCİ";
    sabit[2][1] = "Kaptan Bir";
    sabit[2][2] = "Gemici Bir";
    sabit[3][0] = "2.GRUP";
    sabit[4][1] = "Kaptan İki";
    sabit[4][2] = "GEMİCİ BUL";
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sabit), "ANA SABİTLER DOLMUS");
    const ozet = excelOku(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    expect(ozet.gemiler.map((g) => g.ad)).toEqual(["HALİÇ 1"]);
    expect(ozet.sabitler.map((s) => s.ad).sort()).toEqual(["Gemici Bir", "Kaptan Bir", "Kaptan İki"]);
  });

  it("ikinci gün etiketini birinci güne indirmez ve BUL içeren adı silmez", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Gemi", "Kaptan", "Döngü Başlangıç Tarihi", "Başlangıç Tarihinde Vardiyası", "Gemicisi"],
        ["HALİÇ 1", "Bulut Deniz", "2026-03-02", "2. Gece", "Ece Yalın"],
      ]),
      "SABİTLER",
    );
    const ozet = excelOku(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    expect(ozet.donguler.find((d) => d.ad === "Bulut Deniz")?.vardiya).toBe("2.GECE");
  });

  it("kısa adı uzun adın içinde eşleştirmez", () => {
    expect(hucreAdiEslesir("Ali Kaya", "Ali", ["Ali", "Ali Kaya"])).toBe(false);
    expect(hucreAdiEslesir("Ali Kaya", "Ali Kaya", ["Ali", "Ali Kaya"])).toBe(true);
    expect(hucreAdiEslesir("Ali / Mehmet Can", "Ali", ["Ali", "Mehmet Can"])).toBe(true);
  });

  it("benzer adları eşleştirmek üzere listeler", () => {
    const eslesme = benzerAdlar(["Ayse Deniz"], ["Ayşe Deniz"]);
    expect(eslesme[0]?.adaylar).toContain("Ayşe Deniz");
  });
});
