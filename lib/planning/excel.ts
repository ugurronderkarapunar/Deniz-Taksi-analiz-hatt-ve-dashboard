import * as XLSX from "xlsx";
import { excelSerialToISO } from "./dates";
import { parseEtiket } from "./cycle";
import { foldName, hucreAdiEslesir, normalizeName, similarNames } from "./text";
import type { DonguEtiket, GemiTipi, Unvan } from "./types";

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

export interface ExcelIzin {
  ad: string;
  baslangic: string;
  bitis: string;
}

export interface ExcelDongu {
  ad: string;
  gemiAd: string;
  unvan: Unvan;
  baslangic: string;
  vardiya: DonguEtiket;
}

export interface ExcelFaz {
  gemiAd: string;
  tip: GemiTipi;
  tarih: string;
  vardiya: "SABAH" | "GECE";
  gorev: Unvan;
  adlar: string[];
}

export interface ExcelOzet {
  izinciler: ExcelKisi[];
  sabitler: ExcelKisi[];
  gunlukler: ExcelGunluk[];
  cezalar: ExcelCeza[];
  izinler: ExcelIzin[];
  donguler: ExcelDongu[];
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

function bounds(sheet: XLSX.WorkSheet): { rows: number; cols: number } {
  let maxR = 0;
  let maxC = 0;
  for (const addr of Object.keys(sheet)) {
    if (addr.startsWith("!")) continue;
    const value = sheet[addr];
    if (!value || value.v == null || String(value.v).trim() === "") continue;
    const pos = XLSX.utils.decode_cell(addr);
    if (pos.r > maxR) maxR = pos.r;
    if (pos.c > maxC) maxC = pos.c;
  }
  return { rows: maxR + 1, cols: maxC + 1 };
}

function yerTutucu(ad: string): boolean {
  const text = normalizeName(ad);
  return !text || text === "GEMİCİ BUL" || text === "GEMICI BUL" || text === "KAPTAN BUL" || text === "KAPTAN" || text === "GEMİCİ" || text === "GEMICI" || /^[123]\.\s*GRUP$/.test(text);
}

function vardiyaEtiketi(raw: string): DonguEtiket | null {
  return parseEtiket(raw);
}

function gemiAnahtar(ad: string): string {
  return foldName(ad).replace(/\s+/g, "");
}

function gemiEkle(gemiler: { ad: string; tip: GemiTipi }[], ad: string, tip: GemiTipi) {
  if (!gemiler.some((g) => gemiAnahtar(g.ad) === gemiAnahtar(ad))) gemiler.push({ ad, tip });
}

function sabitSayfaOku(
  sheet: XLSX.WorkSheet,
  tip: GemiTipi,
  gemiler: { ad: string; tip: GemiTipi }[],
  sabitler: ExcelKisi[],
) {
  const { rows, cols } = bounds(sheet);
  let grupSayfa = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (/^[123]\.\s*GRUP$/.test(normalizeName(cell(sheet, r, c)))) grupSayfa = true;
    }
  }

  if (grupSayfa) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const grupYazi = normalizeName(cell(sheet, r, c));
        const grup = grupYazi.match(/^([123])\.\s*GRUP$/);
        if (!grup) continue;
        let gemiAd = "";
        for (let yukari = r - 1; yukari >= 0; yukari--) {
          const aday = cell(sheet, yukari, c);
          if (!aday) continue;
          if (/GRUP|KAPTAN|GEMİCİ|GEMICI/.test(normalizeName(aday))) continue;
          gemiAd = aday;
          break;
        }
        if (!gemiAd) continue;
        gemiEkle(gemiler, gemiAd, tip);
        const kaptan = cell(sheet, r + 1, c + 1);
        const gemici = cell(sheet, r + 1, c + 2);
        const grupNo = Number(grup[1]);
        if (kaptan && !yerTutucu(kaptan)) sabitler.push({ ad: kaptan, kadro: "sabit", unvan: "Kaptan", gemiAd, grupNo });
        if (gemici && !yerTutucu(gemici)) sabitler.push({ ad: gemici, kadro: "sabit", unvan: "Gemici", gemiAd, grupNo });
      }
    }
    return;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ad = cell(sheet, r, c);
      if (!ad || ad.length < 2 || yerTutucu(ad)) continue;
      const kaptan1 = cell(sheet, r + 2, c + 1);
      const gemici1 = cell(sheet, r + 2, c + 2);
      if (!kaptan1 && !gemici1) continue;
      const ikinci = cell(sheet, r + 5, c + 1) || cell(sheet, r + 5, c + 2);
      if (!ikinci && !cell(sheet, r + 8, c + 1)) continue;
      gemiEkle(gemiler, ad, tip);
      for (const [grup, offset] of [[1, 2], [2, 5], [3, 8]] as const) {
        const kaptan = cell(sheet, r + offset, c + 1);
        const gemici = cell(sheet, r + offset, c + 2);
        if (kaptan && !yerTutucu(kaptan)) sabitler.push({ ad: kaptan, kadro: "sabit", unvan: "Kaptan", gemiAd: ad, grupNo: grup });
        if (gemici && !yerTutucu(gemici)) sabitler.push({ ad: gemici, kadro: "sabit", unvan: "Gemici", gemiAd: ad, grupNo: grup });
      }
    }
  }
}

export function excelOku(buffer: ArrayBuffer | Buffer): ExcelOzet {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const uyarilar: string[] = [];
  const izinciler: ExcelKisi[] = [];
  const sabitler: ExcelKisi[] = [];
  const gunlukler: ExcelGunluk[] = [];
  const cezalar: ExcelCeza[] = [];
  const izinler: ExcelIzin[] = [];
  const donguler: ExcelDongu[] = [];
  const fazlar: ExcelFaz[] = [];
  const gemiler: { ad: string; tip: GemiTipi }[] = [];

  const izinciSheet = sheetByName(wb, "ANA İZİNCİLER");
  if (!izinciSheet) uyarilar.push("ANA İZİNCİLER sayfası bulunamadı.");
  else {
    const { rows, cols } = bounds(izinciSheet);
    const tarihler: { col: number; tarih: string }[] = [];
    for (let c = 2; c < cols; c++) {
      const tarih = cellDate(izinciSheet, 0, c);
      if (tarih) tarihler.push({ col: c, tarih });
    }
    const unvanBaslik = normalizeName(cell(izinciSheet, 0, 1));
    const unvanSutunu = unvanBaslik.includes("UNVAN") || unvanBaslik.includes("ÜNVAN") || unvanBaslik.includes("GÖREV");
    for (let r = 1; r < rows; r++) {
      const ad = cell(izinciSheet, r, 0);
      if (!ad || yerTutucu(ad)) continue;
      const unvanYazi = unvanSutunu ? normalizeName(cell(izinciSheet, r, 1)) : "";
      const unvan = unvanYazi.includes("KAPTAN") ? "Kaptan" : unvanYazi.includes("GEMİCİ") || unvanYazi.includes("GEMICI") ? "Gemici" : undefined;
      izinciler.push({ ad, kadro: "izinci", unvan });
      for (const t of tarihler) {
        const metin = cell(izinciSheet, r, t.col);
        if (metin) gunlukler.push({ ad, tarih: t.tarih, metin });
      }
    }
  }

  const cezaSheet = sheetByName(wb, "CEZALI 8-5");
  if (!cezaSheet) uyarilar.push("CEZALI 8-5 sayfası bulunamadı.");
  else {
    const { rows } = bounds(cezaSheet);
    let tarihsiz = 0;
    for (let r = 1; r < rows; r++) {
      const ad = cell(cezaSheet, r, 0);
      if (!ad) continue;
      const baslangic = cellDate(cezaSheet, r, 1);
      if (!baslangic) {
        tarihsiz += 1;
        continue;
      }
      cezalar.push({ ad, baslangic, bitis: cellDate(cezaSheet, r, 2) });
    }
    if (tarihsiz) uyarilar.push(`${tarihsiz} ceza satırında başlangıç tarihi yok; bunlar yüklenmedi.`);
  }

  const izinSheet = sheetByName(wb, "İZİN ALANLAR");
  if (izinSheet) {
    const { rows } = bounds(izinSheet);
    for (let r = 1; r < rows; r++) {
      const ad = cell(izinSheet, r, 0);
      const baslangic = cellDate(izinSheet, r, 1);
      const bitis = cellDate(izinSheet, r, 2) ?? baslangic;
      if (!ad || !baslangic || !bitis) continue;
      izinler.push({ ad, baslangic, bitis });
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
    sabitSayfaOku(sheet, sayfa.tip, gemiler, sabitler);
  }
  if (okunanSabit.size === 0) uyarilar.push("Sabit personel sayfaları bulunamadı.");

  const donguSheet = sheetByName(wb, "SABİTLER");
  if (donguSheet) {
    const { rows } = bounds(donguSheet);
    let baslik = -1;
    for (let r = 0; r < rows; r++) {
      if (normalizeName(cell(donguSheet, r, 0)) === "GEMİ" || normalizeName(cell(donguSheet, r, 1)) === "KAPTAN") {
        baslik = r;
        break;
      }
    }
    if (baslik >= 0) {
      for (let r = baslik + 1; r < rows; r++) {
        const gemiAd = cell(donguSheet, r, 0);
        const kaptan = cell(donguSheet, r, 1);
        const baslangic = cellDate(donguSheet, r, 2);
        const vardiya = vardiyaEtiketi(cell(donguSheet, r, 3));
        const gemici = cell(donguSheet, r, 4);
        if (gemiAd && !gemiler.some((g) => gemiAnahtar(g.ad) === gemiAnahtar(gemiAd))) {
          const tip: GemiTipi = normalizeName(gemiAd).startsWith("HALİÇ") || normalizeName(gemiAd).startsWith("HALIC") ? "DOLMUŞ" : "DENİZ TAKSİ";
          gemiEkle(gemiler, gemiAd, tip);
        }
        if (kaptan && baslangic && vardiya && !yerTutucu(kaptan)) {
          donguler.push({ ad: kaptan, gemiAd, unvan: "Kaptan", baslangic, vardiya });
        }
        if (gemici && baslangic && vardiya && !yerTutucu(gemici)) {
          donguler.push({ ad: gemici, gemiAd, unvan: "Gemici", baslangic, vardiya });
        }
      }
    }
  }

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
    const { rows, cols } = bounds(sheet);
    let aktifGemi = "";
    let tarihler: { col: number; tarih: string }[] = [];
    let aktifVardiya: "SABAH" | "GECE" | null = null;
    let aktifGorev: Unvan = "Kaptan";
    for (let r = 0; r < rows; r++) {
      const a = cell(sheet, r, 0);
      const b = cell(sheet, r, 1);
      const gemi = gemiler.find((g) => gemiAnahtar(g.ad) === gemiAnahtar(a));
      if (gemi) {
        aktifGemi = gemi.ad;
        tarihler = [];
        aktifVardiya = null;
        continue;
      }
      const tarihSatiri: { col: number; tarih: string }[] = [];
      for (let c = 1; c < cols; c++) {
        const tarih = cellDate(sheet, r, c);
        if (tarih) tarihSatiri.push({ col: c, tarih });
      }
      if (tarihSatiri.length >= 3) {
        tarihler = tarihSatiri;
        continue;
      }
      const satirEtiket = normalizeName(a);
      const hucreEtiket = normalizeName(b);
      if (satirEtiket === "SABAH" || hucreEtiket === "SABAH" || satirEtiket === "GÜNDÜZ" || hucreEtiket === "GÜNDÜZ" || satirEtiket === "GUNDUZ" || hucreEtiket === "GUNDUZ") {
        aktifVardiya = "SABAH";
        continue;
      }
      if (satirEtiket === "GECE" || hucreEtiket === "GECE") {
        aktifVardiya = "GECE";
        continue;
      }
      if (satirEtiket === "KPT" || satirEtiket === "KAPTAN" || satirEtiket.includes("KAPTAN")) aktifGorev = "Kaptan";
      else if (satirEtiket.includes("GEMİCİ") || satirEtiket.includes("GEMICI")) aktifGorev = "Gemici";
      else continue;
      if (!aktifGemi || !aktifVardiya || !tarihler.length) continue;
      for (const t of tarihler) {
        const deger = cell(sheet, r, t.col);
        const degerEtiket = normalizeName(deger);
        if (!deger || yerTutucu(deger) || degerEtiket === "SABAH" || degerEtiket === "GECE") continue;
        fazlar.push({ gemiAd: aktifGemi, tip: sayfa.tip, tarih: t.tarih, vardiya: aktifVardiya, gorev: aktifGorev, adlar: [deger] });
      }
    }
  }

  const bilinenAdlar = [...izinciler, ...sabitler].map((kisi) => kisi.ad);
  const hucredeVar = (hucre: string, ad: string) => {
    if (hucreAdiEslesir(hucre, ad, bilinenAdlar)) return true;
    const anahtar = foldName(ad).replace(/\s+/g, "");
    return hucre.split(/[\/,&]/).some((parca) => foldName(parca).replace(/\s+/g, "") === anahtar);
  };
  let unvansiz = 0;
  for (const kisi of izinciler) {
    if (kisi.unvan) continue;
    let kaptan = 0;
    let gemici = 0;
    for (const faz of fazlar) {
      if (!faz.adlar.some((ad) => hucredeVar(ad, kisi.ad))) continue;
      if (faz.gorev === "Kaptan") kaptan += 1;
      else gemici += 1;
    }
    if (kaptan > gemici) kisi.unvan = "Kaptan";
    else if (gemici > kaptan) kisi.unvan = "Gemici";
    else unvansiz += 1;
  }
  if (unvansiz) uyarilar.push(`${unvansiz} izincinin ünvanı dosyada yok. Personel ekranından seçilmeden atanmazlar.`);

  return { izinciler, sabitler, gunlukler, cezalar, izinler, donguler, fazlar, gemiler, uyarilar };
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
    `${ozet.izinler.length} izin`,
    `${ozet.cezalar.length} ceza`,
    `${ozet.donguler.length} döngü kaydı`,
    `${ozet.fazlar.length} çizelge hücresi`,
    ...ozet.uyarilar,
  ];
}
