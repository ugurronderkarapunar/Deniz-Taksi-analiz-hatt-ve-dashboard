import { addDays } from "@/lib/planning/dates";
import { DONGU_6 } from "@/lib/planning/cycle";
import type { DonguEtiket, Personel, PlanVerisi, Unvan } from "@/lib/planning/types";
import { VARSAYILAN_AYARLAR } from "@/lib/planning/types";

export const GUN = "2026-03-02"; // Pazartesi

export function kisi(
  id: string,
  ad: string,
  unvan: Unvan,
  kadro: "sabit" | "izinci",
  etiket: DonguEtiket | null,
  saat = 0,
): Personel {
  return {
    id,
    ad,
    unvan,
    kadro,
    donguTipi: etiket ? "dongulu" : null,
    donguBaslangic: etiket ? GUN : null,
    baslangicMesaisi: etiket,
    baslangicMesaiSaat: saat,
  };
}

/** Üç grup, fazları 2 gün kayık. GUN günü grup 1 sabah, grup 2 gece, grup 3 boşta. */
export function temelVeri(): PlanVerisi {
  const personel: Personel[] = [];
  const ekipler = [];
  const gemiler = [
    { id: "h1", ad: "HALİÇ 1", tip: "DOLMUŞ" as const, tekSabitEkip: false },
    { id: "b1", ad: "BALAT 1", tip: "DENİZ TAKSİ" as const, tekSabitEkip: false },
  ];

  let n = 0;
  for (const gemi of gemiler) {
    for (let grup = 1; grup <= 3; grup++) {
      const faz = addDays(GUN, -((grup - 1) * 2));
      const kId = `k-${gemi.id}-${grup}`;
      const gId = `g-${gemi.id}-${grup}`;
      personel.push(kisi(kId, `Kaptan ${gemi.ad} ${grup}`, "Kaptan", "sabit", DONGU_6[((grup - 1) * 2) % 6]));
      personel.push(kisi(gId, `Gemici ${gemi.ad} ${grup}`, "Gemici", "sabit", DONGU_6[((grup - 1) * 2) % 6]));
      // sabitlerin döngü başlangıcı faz ile aynı hizada
      personel[personel.length - 2].donguBaslangic = faz;
      personel[personel.length - 2].baslangicMesaisi = "1.GÜNDÜZ";
      personel[personel.length - 1].donguBaslangic = faz;
      personel[personel.length - 1].baslangicMesaisi = "1.GÜNDÜZ";
      ekipler.push({ id: `e-${gemi.id}-${grup}`, gemiId: gemi.id, grupNo: grup, kaptanId: kId, gemiciId: gId, fazBaslangic: faz });
      n += 1;
    }
  }

  const izinciler: Personel[] = [];
  for (const unvan of ["Kaptan", "Gemici"] as Unvan[]) {
    for (let i = 0; i < 6; i++) {
      izinciler.push(kisi(`i-${unvan}-${i}`, `${unvan} İzinci ${String.fromCharCode(65 + i)}`, unvan, "izinci", DONGU_6[i % 6], i));
    }
  }

  return {
    gemiler,
    ekipler,
    personel: [...personel, ...izinciler],
    gunlukKayitlar: [],
    izinler: [],
    cezalar: [],
    atamalar: [],
    nobetler: [],
    ayarlar: { ...VARSAYILAN_AYARLAR },
    tatiller: [],
  };
}
