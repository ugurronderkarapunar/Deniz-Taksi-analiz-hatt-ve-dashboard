import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { donguNotlardan, gunDurumu, kayitEtiketi } from "@/lib/planning/cycle";
import { nobetVeSekizBes } from "@/lib/planning/duty";
import { uygunluk } from "@/lib/planning/eligibility";
import { exceldenPlan } from "@/lib/data/excel-aktar";
import { benzerAdlar, excelOku } from "@/lib/planning/excel";
import { hucreAdiEslesir } from "@/lib/planning/text";
import { kisi, temelVeri } from "./fixture";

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

  it("çizelgede vardiya yazısını kişi adı saymaz ve kaptan satırından ünvan çıkarır", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083, 46084],
        ["İzinci Kaptan", "HALİÇ 1", "1.GÜNDÜZ", "2.GÜNDÜZ"],
      ]),
      "ANA İZİNCİLER",
    );
    const sabit: string[][] = Array.from({ length: 4 }, () => Array(4).fill(""));
    sabit[0][0] = "HALİÇ 1";
    sabit[1][0] = "1.GRUP";
    sabit[1][1] = "KAPTAN";
    sabit[1][2] = "GEMİCİ";
    sabit[2][1] = "Sabit Kaptan";
    sabit[2][2] = "Sabit Gemici";
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sabit), "ANA SABİTLER DOLMUS");
    const cizelge: (string | number)[][] = Array.from({ length: 6 }, () => Array(4).fill(""));
    cizelge[0][0] = "HALİÇ 1";
    cizelge[1][1] = 46083;
    cizelge[1][2] = 46084;
    cizelge[1][3] = 46085;
    cizelge[2][0] = "GÜN";
    cizelge[2][1] = "GUNDUZ";
    cizelge[2][2] = "GUNDUZ";
    cizelge[2][3] = "GUNDUZ";
    cizelge[3][0] = "KPT";
    cizelge[3][1] = "İzinci Kaptan / Sabit Kaptan";
    cizelge[3][2] = "İzinci Kaptan";
    cizelge[4][0] = "GEMİCİ";
    cizelge[4][1] = "Sabit Gemici";
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cizelge), "DOLMUŞ");
    const ozet = excelOku(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    expect(ozet.fazlar.some((f) => f.adlar.includes("SABAH"))).toBe(false);
    expect(ozet.fazlar.some((f) => f.gorev === "Kaptan" && f.adlar[0]?.includes("/"))).toBe(true);
    expect(ozet.izinciler[0]?.unvan).toBe("Kaptan");
  });

  it("anlaşılmayan günlük notu döngüye geri düşürmez", () => {
    const kisiKayit = kisi("p1", "Deneme", "Gemici", "izinci", "1.GÜNDÜZ");
    const durum = gunDurumu(kisiKayit, "2026-03-02", [{ id: "k", personelId: "p1", tarih: "2026-03-02", metin: "24" }]);
    expect(durum.bilinmiyor).toBe(true);
  });

  it("uyumlu günlük notlardan döngü başlangıcı çıkarır", () => {
    expect(
      donguNotlardan([
        { tarih: "2026-03-02", metin: "1.GÜNDÜZ" },
        { tarih: "2026-03-03", metin: "2.GÜNDÜZ KUMKAPI" },
      ]),
    ).toEqual({ baslangic: "2026-03-02", etiket: "1.GÜNDÜZ" });
  });

  it("8-5 notları ve hafta izni kişiyi döngülü yapmaz", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083, 46084, 46085, 46086, 46087],
        ["Deneme Sekiz", "", "8-5", "8-5", "8-5", "8-5", "HAFTA İZNİ"],
      ]),
      "ANA İZİNCİLER",
    );
    const aktar = exceldenPlan(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    const kisi = aktar.veri.personel.find((p) => p.ad === "Deneme Sekiz");
    expect(kisi?.donguTipi).toBe("sekiz_bes");
    expect(kisi?.baslangicMesaisi).toBe("HAFTA İZNİ");
  });

  it("SABAH notu olan kişiyi 8-5 düzenine çevirmez", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083, 46084, 46085, 46086, 46087, 46088],
        ["Deneme Sabah", "", "SABAH", "8-5", "8-5", "8-5", "8-5", "HAFTA İZNİ"],
      ]),
      "ANA İZİNCİLER",
    );
    const aktar = exceldenPlan(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    const kisi = aktar.veri.personel.find((p) => p.ad === "Deneme Sabah");
    expect(kisi?.donguTipi).not.toBe("sekiz_bes");
  });

  it("numarasız gece notu olan kişiyi 8-5 düzenine çevirmez", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083, 46084, 46085, 46086, 46087, 46088],
        ["Deneme Gece", "", "GECE HALİÇ 1", "8-5", "8-5", "8-5", "8-5", "HAFTA İZNİ"],
      ]),
      "ANA İZİNCİLER",
    );
    const aktar = exceldenPlan(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    const kisi = aktar.veri.personel.find((p) => p.ad === "Deneme Gece");
    expect(kisi?.donguTipi).not.toBe("sekiz_bes");
  });

  it("gece izni notu 8-5 çalışanını gemi döngüsüne çevirmez", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083, 46084, 46085, 46086, 46087, 46088],
        ["Deneme İzin", "", "GECE İZNİ", "8-5", "8-5", "8-5", "8-5", "HAFTA İZNİ"],
      ]),
      "ANA İZİNCİLER",
    );
    const aktar = exceldenPlan(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    expect(aktar.veri.personel.find((p) => p.ad === "Deneme İzin")?.donguTipi).toBe("sekiz_bes");
  });

  it("vardiya çıkışı notu olan kişiyi 8-5 düzenine çevirmez", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083, 46084, 46085, 46086, 46087, 46088],
        ["Deneme Çıkış", "", "VARDİYA ÇIKIŞI", "8-5", "8-5", "8-5", "8-5", "HAFTA İZNİ"],
      ]),
      "ANA İZİNCİLER",
    );
    const aktar = exceldenPlan(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    expect(aktar.veri.personel.find((p) => p.ad === "Deneme Çıkış")?.donguTipi).not.toBe("sekiz_bes");
  });

  it("aynı ad sabit kadroda geçiyorsa izinci kaydı sabite çevrilir", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Ad Soyad", "Not", 46083],
        ["Ortak Kaptan", "", "1.GÜNDÜZ"],
      ]),
      "ANA İZİNCİLER",
    );
    const sabit: string[][] = Array.from({ length: 4 }, () => Array(4).fill(""));
    sabit[0][0] = "HALİÇ 1";
    sabit[1][0] = "1.GRUP";
    sabit[1][1] = "KAPTAN";
    sabit[1][2] = "GEMİCİ";
    sabit[2][1] = "Ortak Kaptan";
    sabit[2][2] = "Sabit Gemici";
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sabit), "ANA SABİTLER DOLMUS");
    const aktar = exceldenPlan(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
    const kisi = aktar.veri.personel.find((p) => p.ad === "Ortak Kaptan");
    expect(kisi?.kadro).toBe("sabit");
    expect(aktar.veri.gemiler[0]?.tekSabitEkip).toBe(true);
  });

  it("hafta izni notunu genel izin saymaz", () => {
    expect(kayitEtiketi("HAFTA İZNİ")).toBe("HAFTA İZNİ");
  });

  it("gemide yazılı gececiyi akşam nöbetine koymaz", () => {
    const veri = temelVeri();
    const gececi = veri.personel.find((p) => p.kadro === "izinci" && p.baslangicMesaisi === "1.GECE");
    if (!gececi) throw new Error("gececi yok");
    const tarih = gececi.donguBaslangic ?? "2026-03-02";
    veri.gunlukKayitlar.push({ id: "n2", personelId: gececi.id, tarih, metin: "1.GECE HALİÇ 1" });
    const plan = nobetVeSekizBes(veri, tarih);
    expect(plan.nobetler.some((n) => n.personelId === gececi.id)).toBe(false);
  });

  it("nöbet ve gemi birlikte yazılan sabah notu kişiyi gemiye yazdırmaz", () => {
    const veri = temelVeri();
    const izinci = veri.personel.find((p) => p.kadro === "izinci" && p.unvan === "Kaptan" && p.baslangicMesaisi === "1.GÜNDÜZ");
    if (!izinci) throw new Error("izinci yok");
    veri.gunlukKayitlar.push({ id: "n3", personelId: izinci.id, tarih: "2026-03-02", metin: "1.GÜNDÜZ NÖBET HALİÇ 1" });
    const sonuc = uygunluk(izinci, "2026-03-02", "SABAH", "Kaptan", veri);
    expect(sonuc.uygun).toBe(false);
    expect(sonuc.neden).toBe("O gün gemide yazılı");
  });

  it("8-5 notu olan izinciyi gemiye yazmaz", () => {
    const veri = temelVeri();
    const izinci = veri.personel.find((p) => p.kadro === "izinci" && p.unvan === "Kaptan");
    if (!izinci) throw new Error("izinci yok");
    veri.gunlukKayitlar.push({ id: "n1", personelId: izinci.id, tarih: "2026-03-02", metin: "1.GÜNDÜZ KUMKAPI 8-5" });
    const sonuc = uygunluk(izinci, "2026-03-02", "SABAH", "Kaptan", veri);
    expect(sonuc.uygun).toBe(false);
    expect(sonuc.neden).toBe("O gün 8-5 görevde");
  });

  it("benzer adları eşleştirmek üzere listeler", () => {
    const eslesme = benzerAdlar(["Ayse Deniz"], ["Ayşe Deniz"]);
    expect(eslesme[0]?.adaylar).toContain("Ayşe Deniz");
  });
});
