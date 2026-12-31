import { addDays } from "./dates";
import { uygunluk } from "./eligibility";
import { gunBosluklari, type Bosluk } from "./gaps";
import { mesaiToplam } from "./overtime";
import { isHalic, normalizeName } from "./text";
import type { Atama, Personel, PlanVerisi } from "./types";

export interface Oneri {
  kisi: Personel;
  mesai: number;
  uygun: boolean;
  neden: string | null;
}

function gemiSirasi(veri: PlanVerisi): Map<string, number> {
  const sirali = [...veri.gemiler].sort((a, b) => {
    const ah = isHalic(a.ad) ? 0 : 1;
    const bh = isHalic(b.ad) ? 0 : 1;
    if (ah !== bh) return ah - bh;
    return normalizeName(a.ad).localeCompare(normalizeName(b.ad), "tr");
  });
  return new Map(sirali.map((g, i) => [g.id, i]));
}

function ayniYer(a: Atama, bosluk: Bosluk): boolean {
  return a.tarih === bosluk.tarih && a.gemiId === bosluk.gemiId && a.vardiya === bosluk.vardiya && a.gorev === bosluk.gorev;
}

function oncekiAtama(atamalar: Atama[], bosluk: Bosluk): Atama | undefined {
  const dun = addDays(bosluk.tarih, -1);
  return atamalar.find((a) => {
    if (a.tarih !== dun || a.gemiId !== bosluk.gemiId || a.gorev !== bosluk.gorev) return false;
    if (bosluk.kiminYerineId) return a.kiminYerineId === bosluk.kiminYerineId;
    return a.kiminYerineId == null && a.vardiya === bosluk.vardiya;
  });
}

export function oneriler(veri: PlanVerisi, bosluk: Bosluk, atamalar: Atama[] = veri.atamalar): Oneri[] {
  const baglam = { ...veri, atamalar };
  return veri.personel
    .filter((p) => p.kadro === "izinci")
    .map((kisi) => {
      const durum = uygunluk(kisi, bosluk.tarih, bosluk.vardiya, bosluk.gorev, baglam);
      return {
        kisi,
        mesai: mesaiToplam(kisi, atamalar, veri.nobetler, veri.ayarlar),
        uygun: durum.uygun,
        neden: durum.neden,
      };
    })
    .sort((a, b) => {
      if (a.uygun !== b.uygun) return a.uygun ? -1 : 1;
      if (a.mesai !== b.mesai) return a.mesai - b.mesai;
      return normalizeName(a.kisi.ad).localeCompare(normalizeName(b.kisi.ad), "tr");
    });
}

function secAday(veri: PlanVerisi, bosluk: Bosluk, atamalar: Atama[]): Personel | null {
  const baglam = { ...veri, atamalar };
  const onceki = oncekiAtama(atamalar, bosluk);
  if (onceki) {
    const kisi = veri.personel.find((p) => p.id === onceki.gidenId);
    if (kisi && uygunluk(kisi, bosluk.tarih, bosluk.vardiya, bosluk.gorev, baglam).uygun) return kisi;
  }
  return oneriler(veri, bosluk, atamalar).find((o) => o.uygun)?.kisi ?? null;
}

let sayac = 0;
function yeniId(): string {
  sayac += 1;
  return `oto-${sayac}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Verilen günleri otomatik doldurur.
 * Elle atamalar değişmez. Bu günlerdeki otomatik atamalar yeniden hesaplanır.
 * Önceki günlerin kayıtlı atamaları devamlılık için kullanılır.
 */
export function otomatikDoldur(veri: PlanVerisi, gunler: string[]): Atama[] {
  const gunSet = new Set(gunler);
  const disarida = veri.atamalar.filter((a) => !gunSet.has(a.tarih));
  const elle = veri.atamalar.filter((a) => gunSet.has(a.tarih) && a.elle);
  const sonuc: Atama[] = [...disarida, ...elle];
  const sira = gemiSirasi(veri);

  for (const tarih of gunler) {
    const bosluklar = gunBosluklari(veri, tarih).sort((a, b) => (sira.get(a.gemiId) ?? 99) - (sira.get(b.gemiId) ?? 99));
    for (const bosluk of bosluklar) {
      if (sonuc.some((a) => ayniYer(a, bosluk))) continue;
      const aday = secAday(veri, bosluk, sonuc);
      if (!aday) continue;
      sonuc.push({
        id: yeniId(),
        tarih,
        gemiId: bosluk.gemiId,
        vardiya: bosluk.vardiya,
        gorev: bosluk.gorev,
        gidenId: aday.id,
        kiminYerineId: bosluk.kiminYerineId,
        neden: bosluk.neden,
        elle: false,
      });
    }
  }
  return sonuc;
}
