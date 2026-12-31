import * as XLSX from "xlsx";
import { excelSerialToISO } from "./dates";
import { foldName, normalizeName, similarNames } from "./text";
import type { GemiTipi, Unvan } from "./types";

export interface ExcelKisi {
  ad: string;
  unvan?: Unvan;
  kadro: "sabit" | "izinci";
  gemiAd?: string;
  grupNo?: number;
}

export interface ExcelGunluk {
  ad: string;
  tarih: string;
  metin: string;
}

export interface ExcelCeza {
  ad: string;
  baslangic: string;
  bitis: string | null;
}

export interface ExcelFaz {
  gemiAd: string;
  tip: GemiTipi;
  tarih: string;
  vardiya: "SABAH" | "GECE";
  adlar: string[];
}

export interface ExcelOzet {
  izinciler: ExcelKisi[];
  sabitler: ExcelKisi[];
  gunlukler: ExcelGunluk[];
  cezalar: ExcelCeza[];
  fazlar: ExcelFaz[];
  gemiler: { ad: string; tip: GemiTipi }[];
  uyarilar: string[];
}

export interface AdEslesme {
  excelAd: string;
  adaylar: string[];
}

function sheetByName(wb: XLSX.WorkBook, wanted: string): XLSX.WorkSheet | null {
  const hedef = wanted.trim().toLocaleUpperCase("tr-TR");
  const name = wb.SheetNames.find((n) => n.trim().toLocaleUpperCase("tr-TR") === hedef);
  return name ? wb.Sheets[name] : null;
}

function cell(sheet: XLSX.WorkSheet, r: number, c: number): string {
  const addr = XLSX.utils.encode_cell({ r, c });
  const value = sheet[addr];
  if (!value || value.v == null) return "";
  return String(value.v).trim();
}

function cellDate(sheet: XLSX.WorkSheet, r: number, c: number): string | null {
  const addr = XLSX.utils.encode_cell({ r, c });
  const value = sheet[addr];
  if (!value || value.v == null || value.v === "") return null;
  if (typeof value.v === "number") return excelSerialToISO(value.v);
  const text = String(value.v).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const tr = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (tr) return `${tr[3]}-${tr[2].padStart(2, "0")}-${tr[1].padStart(2, "0")}`;
  return null;
}

function range(sheet: XLSX.WorkSheet): { rows: number; cols: number } {
  const ref = sheet["!ref"];
  if (!ref) return { rows: 0, cols: 0 };
  const decoded = XLSX.utils.decode_range(ref);
  return { rows: decoded.e.r + 1, cols: decoded.e.c + 1 };
}

function unvanTahmin(ad: string, satirUnvan: string): Unvan | undefined {
  const text = `${ad} ${satirUnvan}`.toLocaleUpperCase("tr-TR");
  if (text.includes("KAPTAN")) return "Kaptan";
  if (text.includes("GEMİCİ") || text.includes("GEMICI")) return "Gemici";
  return undefined;
}

export function excelOku(buffer: ArrayBuffer | Buffer): ExcelOzet {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const uyarilar: string[] = [];
  const izinciler: ExcelKisi[] = [];
  const sabitler: ExcelKisi[] = [];
  const gunlukler: ExcelGunluk[] = [];
  const cezalar: ExcelCeza[] = [];
  const fazlar: ExcelFaz[] = [];
  const gemiler: { ad: string; tip: GemiTipi }[] = [];

  const izinciSheet = sheetByName(wb, "ANA İZİNCİLER");
  if (!izinciSheet) uyarilar.push("ANA İZİNCİLER sayfası bulunamadı.");
  else {
    const { rows, cols } = range(izinciSheet);
    const tarihler: { col: number; tarih: string }[] = [];
    for (let c = 2; c < cols; c++) {
      const tarih = cellDate(izinciSheet, 0, c);
      if (tarih) tarihler.push({ col: c, tarih });
    }
    for (let r = 1; r < rows; r++) {
      const ad = cell(izinciSheet, r, 0);
      if (!ad) continue;
      izinciler.push({ ad, kadro: "izinci", unvan: unvanTahmin(ad, cell(izinciSheet, r, 1)) });
      for (const t of tarihler) {
        const metin = cell(izinciSheet, r, t.col);
        if (metin) gunlukler.push({ ad, tarih: t.tarih, metin });
      }
    }
  }

  const cezaSheet = sheetByName(wb, "CEZALI 8-5");
  if (!cezaSheet) uyarilar.push("CEZALI 8-5 sayfası bulunamadı.");
  else {
    const { rows } = range(cezaSheet);
    for (let r = 1; r < rows; r++) {
      const ad = cell(cezaSheet, r, 0);
      const baslangic = cellDate(cezaSheet, r, 1);
      if (!ad || !baslangic) continue;
      cezalar.push({ ad, baslangic, bitis: cellDate(cezaSheet, r, 2) });
    }
  }

  const sabitSayfalar: { ad: string; tip: GemiTipi }[] = [
    { ad: "ANA SABİTLER DOLMUS", tip: "DOLMUŞ" },
    { ad: "ANA SABİTLER DOLMUŞ", tip: "DOLMUŞ" },
    { ad: "ANA SABİTLER TAKSİ", tip: "DENİZ TAKSİ" },
    { ad: "ANA SABİTLER TAKSI", tip: "DENİZ TAKSİ" },
  ];
  const okunanSabit = new Set<string>();
  for (const sayfa of sabitSayfalar) {
    const sheet = sheetByName(wb, sayfa.ad);
    if (!sheet || okunanSabit.has(sayfa.tip)) continue;
    okunanSabit.add(sayfa.tip);
    const { rows, cols } = range(sheet);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ad = cell(sheet, r, c);
        if (!ad || ad.length < 2) continue;
        const kaptan1 = cell(sheet, r + 2, c + 1);
        const gemici1 = cell(sheet, r + 2, c + 2);
        if (!kaptan1 && !gemici1) continue;
        const ikinci = cell(sheet, r + 5, c + 1) || cell(sheet, r + 5, c + 2);
        if (!ikinci && !cell(sheet, r + 8, c + 1)) continue;
        if (!gemiler.some((g) => normalizeName(g.ad) === normalizeName(ad))) {
          gemiler.push({ ad, tip: sayfa.tip });
        }
        for (const [grup, offset] of [[1, 2], [2, 5], [3, 8]] as const) {
          const kaptan = cell(sheet, r + offset, c + 1);
          const gemici = cell(sheet, r + offset, c + 2);
          if (kaptan) sabitler.push({ ad: kaptan, kadro: "sabit", unvan: "Kaptan", gemiAd: ad, grupNo: grup });
          if (gemici) sabitler.push({ ad: gemici, kadro: "sabit", unvan: "Gemici", gemiAd: ad, grupNo: grup });
        }
      }
    }
  }
  if (okunanSabit.size === 0) uyarilar.push("Sabit personel sayfaları bulunamadı.");

  const cizelgeler: { ad: string; tip: GemiTipi }[] = [
    { ad: "DOLMUŞ", tip: "DOLMUŞ" },
    { ad: "DOLMUS", tip: "DOLMUŞ" },
    { ad: "DENİZ TAKSİ", tip: "DENİZ TAKSİ" },
    { ad: "DENIZ TAKSI", tip: "DENİZ TAKSİ" },
  ];
  const okunanCizelge = new Set<string>();
  for (const sayfa of cizelgeler) {
    const sheet = sheetByName(wb, sayfa.ad);
    if (!sheet || okunanCizelge.has(sayfa.tip)) continue;
    okunanCizelge.add(sayfa.tip);
    const { rows, cols } = range(sheet);
    const tarihler: { col: number; tarih: string }[] = [];
    for (let r = 0; r < Math.min(rows, 5); r++) {
      for (let c = 0; c < cols; c++) {
        const tarih = cellDate(sheet, r, c);
        if (tarih) tarihler.push({ col: c, tarih });
      }
      if (tarihler.length) break;
    }
    let aktifGemi = "";
    let aktifVardiya: "SABAH" | "GECE" | null = null;
    for (let r = 0; r < rows; r++) {
      const etiket = `${cell(sheet, r, 0)} ${cell(sheet, r, 1)}`.trim();
      const ust = etiket.toLocaleUpperCase("tr-TR");
      const gemi = gemiler.find((g) => ust.includes(normalizeName(g.ad)));
      if (gemi) aktifGemi = gemi.ad;
      if (ust.includes("GECE")) aktifVardiya = "GECE";
      else if (ust.includes("SABAH") || ust.includes("GÜNDÜZ") || ust.includes("GUNDUZ")) aktifVardiya = "SABAH";
      if (!aktifGemi || !aktifVardiya || !tarihler.length) continue;
      for (const t of tarihler) {
        const deger = cell(sheet, r, t.col);
        if (!deger) continue;
        fazlar.push({ gemiAd: aktifGemi, tip: sayfa.tip, tarih: t.tarih, vardiya: aktifVardiya, adlar: [deger] });
      }
    }
  }

  return { izinciler, sabitler, gunlukler, cezalar, fazlar, gemiler, uyarilar };
}

export function benzerAdlar(excelAdlari: string[], kayitliAdlar: string[]): AdEslesme[] {
  const sonuc: AdEslesme[] = [];
  for (const excelAd of excelAdlari) {
    if (kayitliAdlar.some((ad) => normalizeName(ad) === normalizeName(excelAd))) continue;
    const adaylar = kayitliAdlar.filter((ad) => similarNames(excelAd, ad) || foldName(ad) === foldName(excelAd));
    if (adaylar.length) sonuc.push({ excelAd, adaylar });
  }
  return sonuc;
}

export function degisiklikOzeti(ozet: ExcelOzet): string[] {
  return [
    `${ozet.izinciler.length} izinci`,
    `${ozet.sabitler.length} sabit personel`,
    `${ozet.gemiler.length} gemi`,
    `${ozet.gunlukler.length} günlük kayıt`,
    `${ozet.cezalar.length} ceza`,
    `${ozet.fazlar.length} çizelge hücresi`,
    ...ozet.uyarilar,
  ];
}
