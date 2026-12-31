import { addDays } from "@/lib/planning/dates";
import { DONGU_6 } from "@/lib/planning/cycle";
import type { DonguEtiket, Personel, PlanVerisi, Unvan } from "@/lib/planning/types";
import { VARSAYILAN_AYARLAR } from "@/lib/planning/types";

/** Yalnız uydurma adlar. Gerçek personel verisi yoktur. */
const BAS = "2026-03-02";

function p(
  id: string,
  ad: string,
  unvan: Unvan,
  kadro: "sabit" | "izinci",
  etiket: DonguEtiket,
  saat: number,
  bas = BAS,
): Personel {
  return {
    id,
    ad,
    unvan,
    kadro,
    donguTipi: "dongulu",
    donguBaslangic: bas,
    baslangicMesaisi: etiket,
    baslangicMesaiSaat: saat,
  };
}

export function ornekVeri(): PlanVerisi {
  const gemiler = [
    { id: "g-halic-1", ad: "HALİÇ 1", tip: "DOLMUŞ" as const, tekSabitEkip: false },
    { id: "g-balat", ad: "ÖRNEK BALAT", tip: "DENİZ TAKSİ" as const, tekSabitEkip: false },
    { id: "g-tek", ad: "ÖRNEK TEKNE", tip: "DENİZ TAKSİ" as const, tekSabitEkip: true },
  ];

  const personel: Personel[] = [];
  const ekipler = [];

  const sabitAdlar = [
    ["Deniz Aksoy", "Ece Yalın"],
    ["Kerem Uslu", "Selin Ardıç"],
    ["Baran Işık", "Melis Tan"],
    ["Ozan Erdem", "İpek Sönmez"],
    ["Caner Bilge", "Derya Koç"],
    ["Umut Sezer", "Nazlı Eren"],
    ["Hakan Durmaz", "Pınar Acar"],
  ];

  let s = 0;
  for (const gemi of gemiler.filter((g) => !g.tekSabitEkip)) {
    for (let grup = 1; grup <= 3; grup++) {
      const faz = addDays(BAS, -((grup - 1) * 2));
      const kaptan = sabitAdlar[s][0];
      const gemici = sabitAdlar[s][1];
      const kid = `s-k-${s}`;
      const gid = `s-g-${s}`;
      personel.push(p(kid, kaptan, "Kaptan", "sabit", "1.GÜNDÜZ", 0, faz));
      personel.push(p(gid, gemici, "Gemici", "sabit", "1.GÜNDÜZ", 0, faz));
      ekipler.push({
        id: `e-${gemi.id}-${grup}`,
        gemiId: gemi.id,
        grupNo: grup,
        kaptanId: kid,
        gemiciId: gid,
        fazBaslangic: faz,
      });
      s += 1;
    }
  }

  personel.push(p("s-k-tek", "Hakan Durmaz", "Kaptan", "sabit", "1.GÜNDÜZ", 0));
  personel.push(p("s-g-tek", "Pınar Acar", "Gemici", "sabit", "1.GÜNDÜZ", 0));
  ekipler.push({
    id: "e-tek",
    gemiId: "g-tek",
    grupNo: 1,
    kaptanId: "s-k-tek",
    gemiciId: "s-g-tek",
    fazBaslangic: BAS,
  });

  const izinciAd = [
    ["Ayça Nur", "Kaptan"],
    ["Berkay Sol", "Kaptan"],
    ["Cemre Ak", "Kaptan"],
    ["Doruk Efe", "Kaptan"],
    ["Elif Su", "Kaptan"],
    ["Furkan Ay", "Kaptan"],
    ["Gizem Bal", "Gemici"],
    ["Haluk İnce", "Gemici"],
    ["Irmak Öz", "Gemici"],
    ["Jale Kurt", "Gemici"],
    ["Kaan Demir", "Gemici"],
    ["Lale Şen", "Gemici"],
  ] as const;

  izinciAd.forEach(([ad, unvan], i) => {
    personel.push(p(`i-${i}`, ad, unvan, "izinci", DONGU_6[i % 6], i * 3));
  });

  personel.push({
    id: "m-1",
    ad: "Nilüfer Çetin",
    unvan: "Gemici",
    kadro: "izinci",
    donguTipi: "sekiz_bes",
    donguBaslangic: BAS,
    baslangicMesaisi: "8-5",
    baslangicMesaiSaat: 0,
  });

  return {
    gemiler,
    ekipler,
    personel,
    gunlukKayitlar: [],
    izinler: [],
    cezalar: [],
    atamalar: [],
    nobetler: [],
    ayarlar: { ...VARSAYILAN_AYARLAR },
    tatiller: [{ id: "t-1", tarih: "2026-04-23", ad: "Ulusal Egemenlik ve Çocuk Bayramı" }],
  };
}
