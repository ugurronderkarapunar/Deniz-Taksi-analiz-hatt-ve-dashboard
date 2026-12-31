import { gunDurumu } from "./cycle";
import { notEngeli } from "./eligibility";
import { cezaliMi, izinliMi } from "./leave";
import { mesaiToplam } from "./overtime";
import { sabitGorevli } from "./gaps";
import { normalizeName } from "./text";
import type { Nobet, Personel, PlanVerisi } from "./types";

export interface SekizBesSatir {
  personelId: string;
  ad: string;
  yer: string;
  neden: string;
}

export interface NobetPlani {
  nobetler: Nobet[];
  sekizBes: SekizBesSatir[];
  idariIzin: SekizBesSatir[];
}

function notu(veri: PlanVerisi, tarih: string, kisiId: string): string | null {
  return veri.gunlukKayitlar.find((k) => k.personelId === kisiId && k.tarih === tarih)?.metin ?? null;
}

function mesgul(veri: PlanVerisi, tarih: string, kisiId: string): boolean {
  const metin = notu(veri, tarih, kisiId);
  if (metin && notEngeli(metin, veri.gemiler)) return true;
  if (veri.atamalar.some((a) => a.tarih === tarih && a.gidenId === kisiId)) return true;
  for (const gemi of veri.gemiler) {
    for (const vardiya of ["SABAH", "GECE"] as const) {
      for (const gorev of ["Kaptan", "Gemici"] as const) {
        const sabit = sabitGorevli(veri, gemi.id, tarih, vardiya, gorev);
        if (sabit?.id === kisiId) return true;
      }
    }
  }
  return false;
}

function gececi(veri: PlanVerisi, kisi: Personel, tarih: string): boolean {
  if (izinliMi(veri.izinler, kisi.id, tarih) || cezaliMi(veri.cezalar, kisi.id, tarih)) return false;
  const durum = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
  return durum.vardiya === "GECE";
}

function gunduzcu(veri: PlanVerisi, kisi: Personel, tarih: string): boolean {
  if (izinliMi(veri.izinler, kisi.id, tarih) || cezaliMi(veri.cezalar, kisi.id, tarih)) return false;
  const durum = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
  return durum.vardiya === "SABAH";
}

export function nobetVeSekizBes(veri: PlanVerisi, tarih: string): NobetPlani {
  const elleNobet = veri.nobetler.filter((n) => n.tarih === tarih && n.elle);
  const kullanilan = new Set(elleNobet.map((n) => n.personelId));

  const adaylar = veri.personel
    .filter((kisi) => gececi(veri, kisi, tarih) && !mesgul(veri, tarih, kisi.id) && !kullanilan.has(kisi.id))
    .sort((a, b) => {
      const fark = mesaiToplam(a, veri.atamalar, veri.nobetler, veri.ayarlar) - mesaiToplam(b, veri.atamalar, veri.nobetler, veri.ayarlar);
      if (fark !== 0) return fark;
      return normalizeName(a.ad).localeCompare(normalizeName(b.ad), "tr");
    });

  const otomatik: Nobet[] = [];
  const al = (yer: Nobet["yer"], adet: number) => {
    for (const kisi of adaylar) {
      if (otomatik.filter((n) => n.yer === yer).length >= adet) break;
      if (kullanilan.has(kisi.id)) continue;
      kullanilan.add(kisi.id);
      otomatik.push({
        id: crypto.randomUUID(),
        tarih,
        yer,
        personelId: kisi.id,
        elle: false,
      });
    }
  };
  al("KUMKAPI", veri.ayarlar.kumkapiAksam);
  al("TERSANE", veri.ayarlar.tersaneAksam);

  const sekizBes: SekizBesSatir[] = [];
  const idariIzin: SekizBesSatir[] = [];
  const tatil = veri.tatiller.some((t) => t.tarih === tarih);

  const ekle = (kisi: Personel, neden: string) => {
    if (sekizBes.some((s) => s.personelId === kisi.id) || idariIzin.some((s) => s.personelId === kisi.id)) return;
    const satir = { personelId: kisi.id, ad: kisi.ad, yer: "Kumkapı 8-5", neden };
    if (tatil) idariIzin.push({ ...satir, yer: "İdari izin yazılacak" });
    else sekizBes.push(satir);
  };

  for (const kisi of veri.personel) {
    if (cezaliMi(veri.cezalar, kisi.id, tarih)) {
      ekle(kisi, "Ceza süresi");
      continue;
    }
    const durum = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
    if (izinliMi(veri.izinler, kisi.id, tarih)) continue;
    const metin = notu(veri, tarih, kisi.id);
    if (metin && notEngeli(metin, veri.gemiler) === "sekiz") {
      ekle(kisi, "Günlük not");
      continue;
    }
    if (kisi.donguTipi === "sekiz_bes" && durum.etiket === "8-5") {
      ekle(kisi, "8-5 döngüsü");
      continue;
    }
    if (gunduzcu(veri, kisi, tarih) && !mesgul(veri, tarih, kisi.id) && !kullanilan.has(kisi.id)) {
      ekle(kisi, "Boşta gündüzcü");
    }
  }

  return { nobetler: [...elleNobet, ...otomatik], sekizBes, idariIzin };
}
