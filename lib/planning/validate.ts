import { atamaIhlali, uygunluk } from "./eligibility";
import { gunBosluklari } from "./gaps";
import type { PlanVerisi } from "./types";

export interface Dogrulama {
  tamam: boolean;
  hatalar: string[];
}

export function cizelgeDogrula(veri: PlanVerisi, gunler: string[]): Dogrulama {
  const hatalar: string[] = [];
  for (const atama of veri.atamalar.filter((a) => gunler.includes(a.tarih))) {
    const ihlal = atamaIhlali(atama, veri);
    if (ihlal && !(atama.elle && ihlal === "Döngüsü bilinmiyor")) hatalar.push(`${atama.tarih}: ${ihlal}`);
    const kisi = veri.personel.find((p) => p.id === atama.gidenId);
    if (kisi && kisi.unvan !== atama.gorev) hatalar.push(`${atama.tarih}: ünvan ihlali`);
  }

  for (const tarih of gunler) {
    const gunAtama = veri.atamalar.filter((a) => a.tarih === tarih);
    const gorulen = new Set<string>();
    for (const atama of gunAtama) {
      if (gorulen.has(atama.gidenId)) hatalar.push(`${tarih}: aynı kişi iki yerde`);
      gorulen.add(atama.gidenId);
    }
    for (const nobet of veri.nobetler.filter((n) => n.tarih === tarih)) {
      if (gorulen.has(nobet.personelId)) hatalar.push(`${tarih}: nöbet ve gemi aynı gün`);
      gorulen.add(nobet.personelId);
    }
  }

  for (const tarih of gunler) {
    const acik = gunBosluklari(veri, tarih).filter(
      (b) => !veri.atamalar.some((a) => a.tarih === b.tarih && a.gemiId === b.gemiId && a.vardiya === b.vardiya && a.gorev === b.gorev),
    );
    for (const bosluk of acik) {
      const uygunVar = veri.personel.some((kisi) => {
        if (kisi.kadro !== "izinci" || kisi.unvan !== bosluk.gorev) return false;
        return uygunluk(kisi, tarih, bosluk.vardiya, bosluk.gorev, veri).uygun;
      });
      if (uygunVar) hatalar.push(`${tarih} ${bosluk.gemiAd} ${bosluk.vardiya} ${bosluk.gorev}: uygun izinci varken boşluk açık`);
    }
  }

  return { tamam: hatalar.length === 0, hatalar };
}
