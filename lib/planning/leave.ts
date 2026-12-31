import { addDays, eachDay } from "./dates";
import { gunDurumu, vardiyaOf } from "./cycle";
import type { GunlukKayit, IzinSecimi, Personel } from "./types";

export interface IzinPlani {
  yazilanGunler: string[];
  yerineGunler: string[];
  hata: string | null;
}

const BEKLENEN: Record<Exclude<IzinSecimi, "aralik">, string> = {
  yalniz_1_gunduz: "1.GÜNDÜZ",
  yalniz_2_gunduz: "2.GÜNDÜZ",
  gunduz_1_ve_2: "1.GÜNDÜZ",
  gunduz1_gece2: "1.GÜNDÜZ",
  yalniz_1_gece: "1.GECE",
  gece_1_ve_2: "1.GECE",
  yalniz_2_gece: "2.GECE",
};

export function izinPlani(
  kisi: Personel,
  secim: IzinSecimi,
  baslangic: string,
  bitis: string | null,
  kayitlar: GunlukKayit[],
): IzinPlani {
  if (secim === "aralik") {
    const son = bitis ?? baslangic;
    if (son < baslangic) return { yazilanGunler: [], yerineGunler: [], hata: "Bitiş tarihi başlangıçtan önce olamaz." };
    const gunler = eachDay(baslangic, son);
    const yerine = gunler.filter((gun) => {
      const durum = gunDurumu(kisi, gun, kayitlar);
      return vardiyaOf(durum.etiket === "İZİN" || durum.etiket === "CEZA" ? null : durum.etiket) !== null;
    });
    return { yazilanGunler: gunler, yerineGunler: yerine, hata: null };
  }

  const durum = gunDurumu(kisi, baslangic, kayitlar);
  const beklenen = BEKLENEN[secim];
  if (durum.etiket !== beklenen) {
    return {
      yazilanGunler: [],
      yerineGunler: [],
      hata: `Seçilen gün kişinin döngüsünde ${beklenen} olmalı. Bu gün: ${durum.etiket ?? "bilinmiyor"}.`,
    };
  }

  switch (secim) {
    case "yalniz_1_gunduz":
    case "yalniz_2_gunduz":
      return { yazilanGunler: [baslangic], yerineGunler: [baslangic], hata: null };
    case "gunduz_1_ve_2":
      return {
        yazilanGunler: [baslangic, addDays(baslangic, 1)],
        yerineGunler: [baslangic, addDays(baslangic, 1)],
        hata: null,
      };
    case "gunduz1_gece2":
      return {
        yazilanGunler: eachDay(baslangic, addDays(baslangic, 5)),
        yerineGunler: eachDay(baslangic, addDays(baslangic, 3)),
        hata: null,
      };
    case "yalniz_1_gece":
      return {
        yazilanGunler: eachDay(baslangic, addDays(baslangic, 2)),
        yerineGunler: [baslangic],
        hata: null,
      };
    case "gece_1_ve_2":
      return {
        yazilanGunler: eachDay(baslangic, addDays(baslangic, 3)),
        yerineGunler: [baslangic, addDays(baslangic, 1)],
        hata: null,
      };
    case "yalniz_2_gece":
      return {
        yazilanGunler: [addDays(baslangic, 1)],
        yerineGunler: [baslangic],
        hata: null,
      };
  }
}

export function izinliMi(izinler: { personelId: string; yazilanGunler: string[]; yerineGunler: string[]; baslangic: string; bitis: string }[], personelId: string, tarih: string): boolean {
  return izinler.some((izin) => {
    if (izin.personelId !== personelId) return false;
    if (izin.yazilanGunler.includes(tarih) || izin.yerineGunler.includes(tarih)) return true;
    return tarih >= izin.baslangic && tarih <= izin.bitis;
  });
}

export function yerineGerekliMi(
  izinler: { personelId: string; yerineGunler: string[] }[],
  personelId: string,
  tarih: string,
): boolean {
  return izinler.some((izin) => izin.personelId === personelId && izin.yerineGunler.includes(tarih));
}

export function cezaliMi(
  cezalar: { personelId: string; baslangic: string; bitis: string | null }[],
  personelId: string,
  tarih: string,
): boolean {
  return cezalar.some((ceza) => {
    if (ceza.personelId !== personelId) return false;
    if (tarih < ceza.baslangic) return false;
    if (ceza.bitis && tarih > ceza.bitis) return false;
    return true;
  });
}
