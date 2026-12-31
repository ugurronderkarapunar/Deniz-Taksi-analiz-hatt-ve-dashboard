import { oneriler } from "./assign";
import { gunDurumu } from "./cycle";
import { eachDay } from "./dates";
import { gunBosluklari, type Bosluk } from "./gaps";
import { cezaliMi, izinliMi } from "./leave";
import { notEngelleri } from "./eligibility";
import { mesaiToplam } from "./overtime";
import { normalizeName } from "./text";
import type { Atama, Personel, PlanVerisi, Vardiya } from "./types";

export interface YerineOneri {
  id: string;
  ad: string;
  mesai: number;
}

export interface YerineSatir {
  tarih: string;
  gemiId: string;
  gemiAd: string;
  vardiya: Vardiya;
  gorev: Bosluk["gorev"];
  yerineId: string | null;
  yerineAd: string;
  neden: string;
  secilenId: string | null;
  secilenAd: string | null;
  aciklama: string | null;
  oneriler: YerineOneri[];
}

export interface YanPlan {
  tarih: string;
  sekizBes: { id: string; ad: string; neden: string }[];
  nobet: { id: string; ad: string }[];
  ozel: { id: string; ad: string; durum: string }[];
  not: string | null;
}

function adOf(veri: PlanVerisi, id: string | null): string {
  if (!id) return "boş kadro";
  return veri.personel.find((p) => p.id === id)?.ad ?? "bilinmeyen";
}

export function yerineAciklama(veri: PlanVerisi, atama: Atama): string {
  const giden = adOf(veri, atama.gidenId);
  const yerine = adOf(veri, atama.kiminYerineId);
  const gemi = veri.gemiler.find((g) => g.id === atama.gemiId)?.ad ?? "gemi";
  const vardiya = atama.vardiya === "SABAH" ? "gündüz" : "gece";
  return `${giden}, ${atama.tarih} günü ${gemi} ${vardiya} ${atama.gorev} için ${yerine} yerine gönderildi. Neden: ${atama.neden}.`;
}

export function haftaYerine(veri: PlanVerisi, gunler: string[]): YerineSatir[] {
  const satirlar: YerineSatir[] = [];
  for (const tarih of gunler) {
    for (const bosluk of gunBosluklari(veri, tarih)) {
      if (!bosluk.kiminYerineId) continue;
      const mevcut = veri.atamalar.find(
        (a) => a.tarih === tarih && a.gemiId === bosluk.gemiId && a.vardiya === bosluk.vardiya && a.gorev === bosluk.gorev,
      );
      const adaylar = oneriler(veri, bosluk)
        .filter((o) => o.uygun)
        .slice(0, 3)
        .map((o) => ({ id: o.kisi.id, ad: o.kisi.ad, mesai: o.mesai }));
      satirlar.push({
        tarih,
        gemiId: bosluk.gemiId,
        gemiAd: bosluk.gemiAd,
        vardiya: bosluk.vardiya,
        gorev: bosluk.gorev,
        yerineId: bosluk.kiminYerineId,
        yerineAd: adOf(veri, bosluk.kiminYerineId),
        neden: bosluk.neden,
        secilenId: mevcut?.gidenId ?? null,
        secilenAd: mevcut ? adOf(veri, mevcut.gidenId) : null,
        aciklama: mevcut ? yerineAciklama(veri, mevcut) : null,
        oneriler: mevcut ? [] : adaylar,
      });
    }
  }
  return satirlar;
}

function geceIzniVar(veri: PlanVerisi, tarih: string): boolean {
  return gunBosluklari(veri, tarih).some((b) => b.vardiya === "GECE" && b.neden === "Sabit personel izinli");
}

export function yanPlan(veri: PlanVerisi, tarih: string): YanPlan {
  const atanan = new Set(veri.atamalar.filter((a) => a.tarih === tarih).map((a) => a.gidenId));
  const acik = haftaYerine(veri, [tarih]).filter((s) => !s.secilenId);
  const onerilen = new Set(acik.flatMap((s) => s.oneriler.map((o) => o.id)));
  const geceBosluk = acik.some((s) => s.vardiya === "GECE");
  const geceIzin = geceIzniVar(veri, tarih) && geceBosluk;
  const geceCeza = acik.some((s) => s.vardiya === "GECE" && s.neden === "Sabit personel cezalı");
  const sekizBes: YanPlan["sekizBes"] = [];
  const ozel: YanPlan["ozel"] = [];
  const geceAday: Personel[] = [];

  for (const kisi of veri.personel) {
    const durum = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
    if (kisi.ozelDurum) {
      ozel.push({ id: kisi.id, ad: kisi.ad, durum: durum.etiket ?? "bilinmiyor" });
      continue;
    }
    if (atanan.has(kisi.id) || onerilen.has(kisi.id) || izinliMi(veri.izinler, kisi.id, tarih)) continue;
    if (cezaliMi(veri.cezalar, kisi.id, tarih) || durum.etiket === "CEZA") {
      sekizBes.push({ id: kisi.id, ad: kisi.ad, neden: "Ceza süresi" });
      continue;
    }
    const kayit = veri.gunlukKayitlar.find((k) => k.personelId === kisi.id && k.tarih === tarih);
    const engel = kayit ? notEngelleri(kayit.metin, veri.gemiler) : null;
    if (engel?.sekiz) {
      sekizBes.push({ id: kisi.id, ad: kisi.ad, neden: "Günlük not 8-5" });
      continue;
    }
    if (engel?.gemi || engel?.nobet) continue;
    if (durum.etiket === "İZİN" || durum.etiket === "HAFTA İZNİ" || durum.etiket === "VARDİYA ÇIKIŞI") continue;
    if ((kisi.donguTipi === "sekiz_bes" || durum.etiket === "8-5") && durum.etiket === "8-5") {
      sekizBes.push({ id: kisi.id, ad: kisi.ad, neden: "Gündüz 8-5 düzeni" });
      continue;
    }
    if (kisi.kadro !== "izinci") continue;
    if (durum.etiket === "1.GÜNDÜZ" || durum.etiket === "2.GÜNDÜZ") {
      sekizBes.push({ id: kisi.id, ad: kisi.ad, neden: `${durum.etiket === "1.GÜNDÜZ" ? "1. gündüz" : "2. gündüz"}, Kumkapı 8-5` });
      continue;
    }
    if (durum.vardiya === "GECE") geceAday.push(kisi);
  }

  geceAday.sort((a, b) => {
    const fark = mesaiToplam(a, veri.atamalar, veri.nobetler, veri.ayarlar) - mesaiToplam(b, veri.atamalar, veri.nobetler, veri.ayarlar);
    if (fark !== 0) return fark;
    return normalizeName(a.ad).localeCompare(normalizeName(b.ad), "tr");
  });

  const nobet = geceBosluk ? [] : geceAday.slice(0, veri.ayarlar.kumkapiAksam).map((k) => ({ id: k.id, ad: k.ad }));
  const not = !geceBosluk
    ? null
    : geceIzin
      ? "Sabit gece kadrosunda izin var. Gece izincileri önce gemi boşluğuna önerilir; akşam nöbeti boşluk kapanınca yazılır."
      : geceCeza
        ? "Sabit gece kadrosunda ceza var. Gece izincileri önce gemi boşluğuna önerilir; akşam nöbeti boşluk kapanınca yazılır."
        : "Gece gemi boşluğu açık. Akşam nöbeti boşluk kapanınca yazılır.";

  return { tarih, sekizBes, nobet, ozel, not };
}

export function haftaYanPlan(veri: PlanVerisi, gunler: string[]): YanPlan[] {
  return gunler.map((gun) => yanPlan(veri, gun));
}

export function izinGunleri(baslangic: string, bitis: string): string[] {
  return eachDay(baslangic, bitis);
}
