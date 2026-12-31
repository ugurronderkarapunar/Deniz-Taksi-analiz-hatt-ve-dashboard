import { gunDurumu } from "./cycle";
import { cezaliMi, izinliMi } from "./leave";
import { foldName, trUpper } from "./text";
import type { Atama, Gemi, Personel, PlanVerisi, Unvan, Vardiya } from "./types";

export function notEngelleri(metin: string, gemiler: Gemi[] = []): { sekiz: boolean; nobet: boolean; gemi: boolean } {
  const text = trUpper(metin);
  const anahtar = foldName(text).replace(/\s+/g, "");
  return {
    sekiz: /8\s*[-/]\s*[568]/.test(text),
    nobet: text.includes("NÖBET") || text.includes("NOBET"),
    gemi: gemiler.some((gemi) => anahtar.includes(foldName(gemi.ad).replace(/\s+/g, ""))),
  };
}

export function notEngeli(metin: string, gemiler: Gemi[] = []): "sekiz" | "nobet" | "gemi" | null {
  const engel = notEngelleri(metin, gemiler);
  if (engel.sekiz) return "sekiz";
  if (engel.gemi) return "gemi";
  if (engel.nobet) return "nobet";
  return null;
}

export interface Uygunluk {
  uygun: boolean;
  neden: string | null;
  bilinmiyor: boolean;
}

export function uygunluk(
  kisi: Personel,
  tarih: string,
  vardiya: Vardiya,
  gorev: Unvan,
  veri: Pick<PlanVerisi, "gunlukKayitlar" | "izinler" | "cezalar" | "atamalar" | "nobetler"> & { gemiler?: Gemi[] },
  opts?: { elle?: boolean; haricAtamaId?: string },
): Uygunluk {
  if (kisi.kadro !== "izinci") return { uygun: false, neden: "Yalnız izinci atanır", bilinmiyor: false };
  if (kisi.ozelDurum) return { uygun: false, neden: "Özel durum", bilinmiyor: false };
  if (kisi.unvanBelirsiz) return { uygun: false, neden: "Ünvan seçilmedi", bilinmiyor: true };
  if (kisi.unvan !== gorev) return { uygun: false, neden: "Ünvan uyuşmuyor", bilinmiyor: false };
  if (izinliMi(veri.izinler, kisi.id, tarih)) return { uygun: false, neden: "İzinli", bilinmiyor: false };
  if (cezaliMi(veri.cezalar, kisi.id, tarih)) return { uygun: false, neden: "Cezalı", bilinmiyor: false };

  const durum = gunDurumu(kisi, tarih, veri.gunlukKayitlar);
  if (durum.etiket === "İZİN") return { uygun: false, neden: "İzinli", bilinmiyor: false };
  if (durum.etiket === "CEZA") return { uygun: false, neden: "Cezalı", bilinmiyor: false };
  if (durum.etiket === "VARDİYA ÇIKIŞI") return { uygun: false, neden: "Vardiya çıkışında", bilinmiyor: false };
  if (durum.etiket === "HAFTA İZNİ") return { uygun: false, neden: "Hafta izninde", bilinmiyor: false };

  const kayit = veri.gunlukKayitlar.find((k) => k.personelId === kisi.id && k.tarih === tarih);
  if (kayit) {
    const engel = notEngelleri(kayit.metin, veri.gemiler ?? []);
    if (engel.sekiz) return { uygun: false, neden: "O gün 8-5 görevde", bilinmiyor: false };
    if (engel.gemi) return { uygun: false, neden: "O gün gemide yazılı", bilinmiyor: false };
    if (engel.nobet && vardiya === "GECE") return { uygun: false, neden: "O akşam nöbette", bilinmiyor: false };
  }

  const baska = veri.atamalar.some(
    (a) => a.gidenId === kisi.id && a.tarih === tarih && a.id !== opts?.haricAtamaId,
  );
  if (baska) return { uygun: false, neden: "O gün başka gemiye yazılmış", bilinmiyor: false };

  if (vardiya === "GECE") {
    const nobette = veri.nobetler.some((n) => n.personelId === kisi.id && n.tarih === tarih && n.yer !== "SABAH");
    if (nobette) return { uygun: false, neden: "O akşam nöbette", bilinmiyor: false };
  }

  if (durum.bilinmiyor) {
    if (opts?.elle) return { uygun: true, neden: null, bilinmiyor: true };
    return { uygun: false, neden: "Döngüsü bilinmiyor", bilinmiyor: true };
  }

  if (durum.vardiya !== vardiya) {
    return { uygun: false, neden: "Döngüsü bu vardiyaya uymuyor", bilinmiyor: false };
  }
  return { uygun: true, neden: null, bilinmiyor: false };
}

export function atamaIhlali(atama: Atama, veri: PlanVerisi): string | null {
  const kisi = veri.personel.find((p) => p.id === atama.gidenId);
  if (!kisi) return "Kişi bulunamadı";
  const sonuc = uygunluk(kisi, atama.tarih, atama.vardiya, atama.gorev, veri, {
    elle: atama.elle,
    haricAtamaId: atama.id,
  });
  return sonuc.uygun ? null : sonuc.neden;
}
