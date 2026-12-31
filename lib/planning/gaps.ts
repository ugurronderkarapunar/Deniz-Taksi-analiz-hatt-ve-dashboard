import { grupFazi, gunDurumu, vardiyaOf } from "./cycle";
import { isSunday } from "./dates";
import { cezaliMi, yerineGerekliMi } from "./leave";
import type { Ekip, Gemi, Personel, PlanVerisi, Unvan, Vardiya } from "./types";

export interface Bosluk {
  tarih: string;
  gemiId: string;
  gemiAd: string;
  vardiya: Vardiya;
  gorev: Unvan;
  kiminYerineId: string | null;
  neden: string;
}

function kisiBul(personel: Personel[], id: string | null): Personel | undefined {
  if (!id) return undefined;
  return personel.find((p) => p.id === id);
}

function slotBosluk(
  veri: PlanVerisi,
  gemi: Gemi,
  tarih: string,
  vardiya: Vardiya,
  gorev: Unvan,
  kisiId: string | null,
  yapisalNeden: string | null,
): Bosluk | null {
  const kisi = kisiBul(veri.personel, kisiId);
  if (!kisi) {
    return {
      tarih,
      gemiId: gemi.id,
      gemiAd: gemi.ad,
      vardiya,
      gorev,
      kiminYerineId: null,
      neden: yapisalNeden ?? "Kadro boş",
    };
  }
  if (yerineGerekliMi(veri.izinler, kisi.id, tarih)) {
    return {
      tarih,
      gemiId: gemi.id,
      gemiAd: gemi.ad,
      vardiya,
      gorev,
      kiminYerineId: kisi.id,
      neden: "Sabit personel izinli",
    };
  }
  if (cezaliMi(veri.cezalar, kisi.id, tarih)) {
    return {
      tarih,
      gemiId: gemi.id,
      gemiAd: gemi.ad,
      vardiya,
      gorev,
      kiminYerineId: kisi.id,
      neden: "Sabit personel cezalı",
    };
  }
  const kayit = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
  if (kayit.kaynak === "kayit" && (kayit.etiket === "İZİN" || kayit.etiket === "CEZA")) {
    return {
      tarih,
      gemiId: gemi.id,
      gemiAd: gemi.ad,
      vardiya,
      gorev,
      kiminYerineId: kisi.id,
      neden: kayit.etiket === "İZİN" ? "Sabit personel izinli" : "Sabit personel cezalı",
    };
  }
  return null;
}

function gorevId(ekip: Ekip, gorev: Unvan): string | null {
  return gorev === "Kaptan" ? ekip.kaptanId : ekip.gemiciId;
}

export function gunBosluklari(veri: PlanVerisi, tarih: string): Bosluk[] {
  const bosluklar: Bosluk[] = [];
  for (const gemi of veri.gemiler) {
    const ekipler = veri.ekipler.filter((e) => e.gemiId === gemi.id).sort((a, b) => a.grupNo - b.grupNo);
    if (gemi.tekSabitEkip) {
      const ekip = ekipler.find((e) => e.grupNo === 1) ?? ekipler[0];
      const pazar = isSunday(tarih);
      for (const gorev of ["Kaptan", "Gemici"] as Unvan[]) {
        if (pazar) {
          bosluklar.push({
            tarih,
            gemiId: gemi.id,
            gemiAd: gemi.ad,
            vardiya: "SABAH",
            gorev,
            kiminYerineId: ekip ? gorevId(ekip, gorev) : null,
            neden: "Tek sabit ekip pazar izinli",
          });
        } else if (ekip) {
          const gap = slotBosluk(veri, gemi, tarih, "SABAH", gorev, gorevId(ekip, gorev), null);
          if (gap) bosluklar.push(gap);
        } else {
          bosluklar.push({
            tarih,
            gemiId: gemi.id,
            gemiAd: gemi.ad,
            vardiya: "SABAH",
            gorev,
            kiminYerineId: null,
            neden: "Kadro boş",
          });
        }
        bosluklar.push({
          tarih,
          gemiId: gemi.id,
          gemiAd: gemi.ad,
          vardiya: "GECE",
          gorev,
          kiminYerineId: null,
          neden: "Gece ekibi yok",
        });
      }
      continue;
    }

    for (const vardiya of ["SABAH", "GECE"] as Vardiya[]) {
      const ekip = ekipler.find((e) => vardiyaOf(grupFazi(e.fazBaslangic, tarih)) === vardiya);
      for (const gorev of ["Kaptan", "Gemici"] as Unvan[]) {
        if (!ekip) {
          bosluklar.push({
            tarih,
            gemiId: gemi.id,
            gemiAd: gemi.ad,
            vardiya,
            gorev,
            kiminYerineId: null,
            neden: "Bu vardiyada grup yok",
          });
          continue;
        }
        const gap = slotBosluk(veri, gemi, tarih, vardiya, gorev, gorevId(ekip, gorev), null);
        if (gap) bosluklar.push(gap);
      }
    }
  }
  return bosluklar;
}

export function sabitGorevli(
  veri: PlanVerisi,
  gemiId: string,
  tarih: string,
  vardiya: Vardiya,
  gorev: Unvan,
): Personel | null {
  const gemi = veri.gemiler.find((g) => g.id === gemiId);
  if (!gemi) return null;
  const ekipler = veri.ekipler.filter((e) => e.gemiId === gemiId).sort((a, b) => a.grupNo - b.grupNo);
  let ekip: Ekip | undefined;
  if (gemi.tekSabitEkip) {
    if (vardiya !== "SABAH" || isSunday(tarih)) return null;
    ekip = ekipler.find((e) => e.grupNo === 1) ?? ekipler[0];
  } else {
    ekip = ekipler.find((e) => vardiyaOf(grupFazi(e.fazBaslangic, tarih)) === vardiya);
  }
  if (!ekip) return null;
  const id = gorevId(ekip, gorev);
  const kisi = kisiBul(veri.personel, id);
  if (!kisi) return null;
  if (yerineGerekliMi(veri.izinler, kisi.id, tarih) || cezaliMi(veri.cezalar, kisi.id, tarih)) return null;
  const kayit = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
  if (kayit.kaynak === "kayit" && (kayit.etiket === "İZİN" || kayit.etiket === "CEZA")) return null;
  return kisi;
}
