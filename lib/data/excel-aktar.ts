import { donguNotlardan, gemiVardiyaNotu } from "@/lib/planning/cycle";
import { excelOku, type ExcelOzet } from "@/lib/planning/excel";
import { fazBaslangici } from "@/lib/planning/phase";
import { foldName, hucreAdiEslesir, normalizeName } from "@/lib/planning/text";
import type { PlanVerisi, Unvan } from "@/lib/planning/types";
import { VARSAYILAN_AYARLAR } from "@/lib/planning/types";

function kimlik(): string {
  return crypto.randomUUID();
}

function gemiAnahtar(ad: string): string {
  return foldName(ad).replace(/\s+/g, "");
}

function gunEkle(bas: string, bit: string): string[] {
  const gunler: string[] = [];
  let gun = bas;
  while (gun <= bit) {
    gunler.push(gun);
    const [y, m, d] = gun.split("-").map(Number);
    gun = new Date(Date.UTC(y, m - 1, d + 1, 12)).toISOString().slice(0, 10);
  }
  return gunler;
}

export function exceldenPlan(buffer: Buffer): { veri: PlanVerisi; uyarilar: string[] } {
  const ozet: ExcelOzet = excelOku(buffer);
  const veri: PlanVerisi = {
    gemiler: [],
    ekipler: [],
    personel: [],
    gunlukKayitlar: [],
    izinler: [],
    cezalar: [],
    atamalar: [],
    nobetler: [],
    ayarlar: { ...VARSAYILAN_AYARLAR },
    tatiller: [],
  };
  const adHaritasi = new Map<string, PlanVerisi["personel"][number]>();

  const kisiEkle = (ad: string, kadro: "sabit" | "izinci", unvan: Unvan | undefined) => {
    const mevcut = adHaritasi.get(normalizeName(ad));
    if (mevcut) {
      if (kadro === "sabit") mevcut.kadro = "sabit";
      if (unvan && (mevcut.unvanBelirsiz || kadro === "sabit")) {
        mevcut.unvan = unvan;
        mevcut.unvanBelirsiz = false;
      }
      return mevcut;
    }
    const yeni = {
      id: kimlik(),
      ad,
      unvan: unvan ?? "Gemici",
      unvanBelirsiz: !unvan,
      kadro,
      donguTipi: "dongulu" as const,
      donguBaslangic: null,
      baslangicMesaisi: null,
      baslangicMesaiSaat: 0,
    };
    veri.personel.push(yeni);
    adHaritasi.set(normalizeName(ad), yeni);
    return yeni;
  };

  for (const gemi of ozet.gemiler) {
    if (!veri.gemiler.some((g) => gemiAnahtar(g.ad) === gemiAnahtar(gemi.ad))) {
      veri.gemiler.push({ id: kimlik(), ad: gemi.ad, tip: gemi.tip, tekSabitEkip: false });
    }
  }
  for (const kisi of ozet.izinciler) kisiEkle(kisi.ad, "izinci", kisi.unvan);
  for (const kisi of ozet.sabitler) {
    const p = kisiEkle(kisi.ad, "sabit", kisi.unvan);
    const gemi = veri.gemiler.find((g) => gemiAnahtar(g.ad) === gemiAnahtar(kisi.gemiAd ?? ""));
    if (!gemi || !kisi.grupNo) continue;
    let ekip = veri.ekipler.find((e) => e.gemiId === gemi.id && e.grupNo === kisi.grupNo);
    if (!ekip) {
      ekip = { id: kimlik(), gemiId: gemi.id, grupNo: kisi.grupNo, kaptanId: null, gemiciId: null, fazBaslangic: null };
      veri.ekipler.push(ekip);
    }
    if (p.unvan === "Kaptan") ekip.kaptanId = p.id;
    else ekip.gemiciId = p.id;
  }
  for (const dongu of ozet.donguler) {
    const p = adHaritasi.get(normalizeName(dongu.ad));
    if (!p) continue;
    p.donguTipi = dongu.vardiya === "8-5" ? "sekiz_bes" : "dongulu";
    p.donguBaslangic = dongu.baslangic;
    p.baslangicMesaisi = dongu.vardiya;
    p.unvan = dongu.unvan;
    p.unvanBelirsiz = false;
  }
  for (const izin of ozet.izinler) {
    const p = adHaritasi.get(normalizeName(izin.ad)) ?? kisiEkle(izin.ad, "izinci", undefined);
    const gunler = gunEkle(izin.baslangic, izin.bitis);
    veri.izinler.push({
      id: kimlik(),
      personelId: p.id,
      baslangic: izin.baslangic,
      bitis: izin.bitis,
      tur: "aralik",
      yazilanGunler: gunler,
      yerineGunler: gunler,
    });
  }
  for (const kayit of ozet.gunlukler) {
    const p = kisiEkle(kayit.ad, "izinci", undefined);
    veri.gunlukKayitlar.push({ id: kimlik(), personelId: p.id, tarih: kayit.tarih, metin: kayit.metin });
  }
  for (const ceza of ozet.cezalar) {
    const p = kisiEkle(ceza.ad, "izinci", undefined);
    veri.cezalar.push({ id: kimlik(), personelId: p.id, baslangic: ceza.baslangic, bitis: ceza.bitis, aciklama: "Excel" });
  }
  for (const kisi of veri.personel) {
    if (kisi.baslangicMesaisi) continue;
    const kayitlar = veri.gunlukKayitlar.filter((k) => k.personelId === kisi.id);
    const sekizBes = kayitlar.filter((k) => /8\s*[-/]\s*[568]/.test(k.metin.toLocaleUpperCase("tr-TR")));
    const dongulu = kayitlar.filter((k) => gemiVardiyaNotu(k.metin));
    const hafta = kayitlar
      .filter((k) => /HAFTA İZN|HAFTA IZN/.test(k.metin.toLocaleUpperCase("tr-TR")))
      .map((k) => k.tarih)
      .sort();
    if (sekizBes.length >= 4 && dongulu.length === 0 && hafta[0]) {
      kisi.donguTipi = "sekiz_bes";
      kisi.baslangicMesaisi = "HAFTA İZNİ";
      kisi.donguBaslangic = hafta[0];
      continue;
    }
    const dongu = donguNotlardan(kayitlar);
    if (!dongu) continue;
    kisi.donguTipi = "dongulu";
    kisi.donguBaslangic = dongu.baslangic;
    kisi.baslangicMesaisi = dongu.etiket;
  }

  const tumAdlar = veri.personel.map((p) => p.ad);
  const gorulen = new Map<string, { tarih: string; vardiya: "SABAH" | "GECE" }[]>();
  for (const faz of ozet.fazlar) {
    const gemi = veri.gemiler.find((g) => gemiAnahtar(g.ad) === gemiAnahtar(faz.gemiAd));
    if (!gemi) continue;
    for (const ekip of veri.ekipler.filter((e) => e.gemiId === gemi.id)) {
      const uyeler = [ekip.kaptanId, ekip.gemiciId]
        .map((id) => veri.personel.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      const eslesir = faz.adlar.some((hucre) =>
        uyeler.some((uye) => hucreAdiEslesir(hucre, uye.ad, tumAdlar) || gemiAnahtar(hucre) === gemiAnahtar(uye.ad)),
      );
      if (!eslesir) continue;
      const liste = gorulen.get(ekip.id) ?? [];
      liste.push({ tarih: faz.tarih, vardiya: faz.vardiya });
      gorulen.set(ekip.id, liste);
    }
  }
  for (const [ekipId, liste] of gorulen) {
    const ekip = veri.ekipler.find((e) => e.id === ekipId);
    if (!ekip) continue;
    const faz = fazBaslangici(liste);
    if (faz) ekip.fazBaslangic = faz;
  }
  for (const gemi of veri.gemiler) {
    const gruplar = new Set(veri.ekipler.filter((e) => e.gemiId === gemi.id).map((e) => e.grupNo));
    gemi.tekSabitEkip = gruplar.size === 1;
  }

  return { veri, uyarilar: ozet.uyarilar };
}
