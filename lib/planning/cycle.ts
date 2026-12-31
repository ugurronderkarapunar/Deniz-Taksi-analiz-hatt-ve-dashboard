import { diffDays } from "./dates";
import { trUpper } from "./text";
import type { DonguEtiket, DonguTipi, GunlukKayit, Personel, Vardiya } from "./types";

export const DONGU_6: DonguEtiket[] = [
  "1.GÜNDÜZ",
  "2.GÜNDÜZ",
  "1.GECE",
  "2.GECE",
  "VARDİYA ÇIKIŞI",
  "HAFTA İZNİ",
];

const ETIKETLER: DonguEtiket[] = [...DONGU_6, "8-5"];

export function parseEtiket(raw: string | null | undefined): DonguEtiket | null {
  if (!raw) return null;
  const text = trUpper(raw).replace(/\s+/g, " ");
  const compact = text.replace(/\s/g, "");
  if (compact.includes("1.GÜNDÜZ") || compact.includes("1.GUNDUZ") || compact === "1GÜNDÜZ") return "1.GÜNDÜZ";
  if (compact.includes("2.GÜNDÜZ") || compact.includes("2.GUNDUZ")) return "2.GÜNDÜZ";
  if (compact.includes("1.GECE") || compact === "1GECE") return "1.GECE";
  if (compact.includes("2.GECE") || compact === "2GECE") return "2.GECE";
  if (text.includes("VARDİYA ÇIKIŞ") || text.includes("VARDIYA CIKIS") || text === "ÇIKIŞ" || text === "CIKIS") {
    return "VARDİYA ÇIKIŞI";
  }
  if (text.includes("HAFTA İZN") || text.includes("HAFTA IZN") || text.includes("HAFTA TATİL") || text.includes("HAFTA TATIL")) {
    return "HAFTA İZNİ";
  }
  if (text.includes("8-5") || text.includes("8/5") || text === "MESAİ" || text === "MESAI") return "8-5";
  if (text === "GÜNDÜZ" || text === "GUNDUZ" || text === "SABAH") return "1.GÜNDÜZ";
  if (text === "GECE") return "1.GECE";
  return ETIKETLER.includes(text as DonguEtiket) ? (text as DonguEtiket) : null;
}

export function vardiyaOf(etiket: DonguEtiket | null): Vardiya | null {
  if (!etiket) return null;
  if (etiket === "1.GÜNDÜZ" || etiket === "2.GÜNDÜZ") return "SABAH";
  if (etiket === "1.GECE" || etiket === "2.GECE") return "GECE";
  return null;
}

export function donguGunu(
  tip: DonguTipi | null,
  baslangic: string | null,
  etiket: DonguEtiket | null,
  tarih: string,
): DonguEtiket | null {
  if (!tip || !baslangic || !etiket) return null;
  if (tarih < baslangic) return null;
  const offset = diffDays(baslangic, tarih);
  if (tip === "dongulu") {
    const start = DONGU_6.indexOf(etiket);
    if (start < 0) return null;
    return DONGU_6[(start + offset) % 6];
  }
  // 8-5: 6 gün çalışma, 7. gün hafta izni. Başlangıç etiketi HAFTA İZNİ ise o gün izin.
  const izinGunu = etiket === "HAFTA İZNİ" ? 0 : 6;
  const pos = (offset + (etiket === "HAFTA İZNİ" ? 0 : 0)) % 7;
  if (etiket === "HAFTA İZNİ") return pos === 0 ? "HAFTA İZNİ" : "8-5";
  return (offset % 7) === izinGunu ? "HAFTA İZNİ" : "8-5";
}

export function kayitEtiketi(metin: string): DonguEtiket | "İZİN" | "CEZA" | null {
  const text = trUpper(metin);
  if (!text) return null;
  if (text.includes("HAFTA İZN") || text.includes("HAFTA IZN")) return "HAFTA İZNİ";
  if (text.includes("CEZA")) return "CEZA";
  if (text.includes("İZİN") || text.includes("IZIN") || text.includes("İZNİ") || text.includes("IZNI") || text.includes("RAPOR") || text.includes("MAZERET")) return "İZİN";
  return parseEtiket(metin);
}

export interface GunDurumu {
  etiket: DonguEtiket | "İZİN" | "CEZA" | null;
  kaynak: "kayit" | "dongu" | "yok";
  vardiya: Vardiya | null;
  bilinmiyor: boolean;
}

export function gunDurumu(
  kisi: Personel,
  tarih: string,
  kayitlar: GunlukKayit[],
): GunDurumu {
  const kayit = kayitlar.find((k) => k.personelId === kisi.id && k.tarih === tarih);
  if (kayit) {
    const parsed = kayitEtiketi(kayit.metin);
    if (parsed === "İZİN" || parsed === "CEZA") {
      return { etiket: parsed, kaynak: "kayit", vardiya: null, bilinmiyor: false };
    }
    if (parsed) {
      return { etiket: parsed, kaynak: "kayit", vardiya: vardiyaOf(parsed), bilinmiyor: false };
    }
    return { etiket: null, kaynak: "kayit", vardiya: null, bilinmiyor: true };
  }
  const etiket = donguGunu(kisi.donguTipi, kisi.donguBaslangic, kisi.baslangicMesaisi, tarih);
  if (!etiket) return { etiket: null, kaynak: "yok", vardiya: null, bilinmiyor: true };
  return { etiket, kaynak: "dongu", vardiya: vardiyaOf(etiket), bilinmiyor: false };
}

export function grupFazi(fazBaslangic: string | null, tarih: string): DonguEtiket | null {
  return donguGunu("dongulu", fazBaslangic, "1.GÜNDÜZ", tarih);
}

/** 8-5 görevi olmayan ve gemi vardiyası anlatan not. Numarasız SABAH, GECE ve 2 GÜNDÜZ de sayılır. */
export function gemiVardiyaNotu(metin: string): boolean {
  const text = trUpper(metin);
  if (!text || /8\s*[-/]\s*[568]/.test(text)) return false;
  const etiket = kayitEtiketi(metin);
  if (etiket === "İZİN" || etiket === "CEZA" || etiket === "HAFTA İZNİ") return false;
  if (etiket === "VARDİYA ÇIKIŞI") return true;
  return /(^|[^A-ZÇĞİÖŞÜ0-9])(SABAH|GECE|GÜNDÜZ|GUNDUZ|ÇIKIŞI?|CIKISI?)([^A-ZÇĞİÖŞÜ0-9]|$)/.test(text)
    || /[12]\s*\.?\s*(GÜNDÜZ|GUNDUZ|GECE)/.test(text);
}

/** Günlük notlar aynı 6 günlük döngüye uyuyorsa başlangıcı döner. Çelişirse boş bırakır. */
export function donguNotlardan(kayitlar: { tarih: string; metin: string }[]): { baslangic: string; etiket: DonguEtiket } | null {
  const etiketler = kayitlar
    .map((kayit) => ({ tarih: kayit.tarih, etiket: kayitEtiketi(kayit.metin) }))
    .filter((kayit): kayit is { tarih: string; etiket: DonguEtiket } => kayit.etiket !== null && kayit.etiket !== "İZİN" && kayit.etiket !== "CEZA" && DONGU_6.includes(kayit.etiket))
    .sort((a, b) => a.tarih.localeCompare(b.tarih));
  if (!etiketler.length) return null;
  const ilk = etiketler[0];
  const bas = DONGU_6.indexOf(ilk.etiket);
  for (const kayit of etiketler) {
    const beklenen = DONGU_6[(bas + diffDays(ilk.tarih, kayit.tarih)) % 6];
    if (beklenen !== kayit.etiket) return null;
  }
  return { baslangic: ilk.tarih, etiket: ilk.etiket };
}
