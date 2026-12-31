import { describe, expect, it } from "vitest";
import { otomatikDoldur } from "@/lib/planning/assign";
import { degistirebilir, veriGorebilir } from "@/lib/planning/access";
import { addDays, weekDays } from "@/lib/planning/dates";
import { gunBosluklari } from "@/lib/planning/gaps";
import { izinPlani } from "@/lib/planning/leave";
import { cizelgeDogrula } from "@/lib/planning/validate";
import { GUN, kisi, temelVeri } from "./fixture";

describe("izin yazma tablosu", () => {
  const kayit: [] = [];

  it("yalnız 1. gündüz", () => {
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "yalniz_1_gunduz", GUN, null, kayit);
    expect(plan.yazilanGunler).toEqual([GUN]);
    expect(plan.yerineGunler).toEqual([GUN]);
  });

  it("yalnız 2. gündüz", () => {
    const gun = addDays(GUN, 1);
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "yalniz_2_gunduz", gun, null, kayit);
    expect(plan.yazilanGunler).toEqual([gun]);
    expect(plan.yerineGunler).toEqual([gun]);
  });

  it("1. ve 2. gündüz", () => {
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "gunduz_1_ve_2", GUN, null, kayit);
    expect(plan.yazilanGunler).toEqual([GUN, addDays(GUN, 1)]);
    expect(plan.yerineGunler).toEqual([GUN, addDays(GUN, 1)]);
  });

  it("1. gündüzden 2. geceye", () => {
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "gunduz1_gece2", GUN, null, kayit);
    expect(plan.yazilanGunler).toHaveLength(6);
    expect(plan.yerineGunler).toHaveLength(4);
    expect(plan.yazilanGunler[5]).toBe(addDays(GUN, 5));
  });

  it("yalnız 1. gece", () => {
    const gun = addDays(GUN, 2);
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "yalniz_1_gece", gun, null, kayit);
    expect(plan.yazilanGunler).toEqual([gun, addDays(gun, 1), addDays(gun, 2)]);
    expect(plan.yerineGunler).toEqual([gun]);
  });

  it("1. ve 2. gece", () => {
    const gun = addDays(GUN, 2);
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "gece_1_ve_2", gun, null, kayit);
    expect(plan.yazilanGunler).toHaveLength(4);
    expect(plan.yerineGunler).toEqual([gun, addDays(gun, 1)]);
  });

  it("yalnız 2. gece", () => {
    const gun = addDays(GUN, 3);
    const plan = izinPlani(kisi("p", "Deneme", "Kaptan", "sabit", "1.GÜNDÜZ"), "yalniz_2_gece", gun, null, kayit);
    expect(plan.yazilanGunler).toEqual([addDays(gun, 1)]);
    expect(plan.yerineGunler).toEqual([gun]);
  });
});

describe("atama kabul kuralları", () => {
  it("ihlal yok, kimse aynı gün iki yerde değil, uygun izinci varken boşluk kalmaz", () => {
    const veri = temelVeri();
    const sabit = veri.personel.find((p) => p.id === "k-h1-1")!;
    veri.izinler.push({
      id: "iz1",
      personelId: sabit.id,
      baslangic: GUN,
      bitis: addDays(GUN, 1),
      tur: "kural",
      yazilanGunler: [GUN, addDays(GUN, 1)],
      yerineGunler: [GUN, addDays(GUN, 1)],
    });
    const gunler = weekDays(GUN);
    veri.atamalar = otomatikDoldur(veri, gunler);
    const sonuc = cizelgeDogrula(veri, gunler);
    expect(sonuc.hatalar).toEqual([]);
    const acik = gunBosluklari(veri, GUN).filter(
      (b) => !veri.atamalar.some((a) => a.tarih === GUN && a.gemiId === b.gemiId && a.vardiya === b.vardiya && a.gorev === b.gorev),
    );
    expect(acik).toEqual([]);
  });

  it("izinci yetmezse önce Haliç gemileri dolar", () => {
    const veri = temelVeri();
    veri.izinler.push({
      id: "iz-h",
      personelId: "k-h1-1",
      baslangic: GUN,
      bitis: GUN,
      tur: "kural",
      yazilanGunler: [GUN],
      yerineGunler: [GUN],
    });
    veri.izinler.push({
      id: "iz-b",
      personelId: "k-b1-1",
      baslangic: GUN,
      bitis: GUN,
      tur: "kural",
      yazilanGunler: [GUN],
      yerineGunler: [GUN],
    });
    veri.personel = veri.personel.filter((p) => p.kadro === "sabit" || p.id === "i-Kaptan-0");
    // tek gündüzcü kaptan izinci: Haliç boşluğu önce dolmalı
    const gunduz = veri.personel.find((p) => p.id === "i-Kaptan-0")!;
    gunduz.baslangicMesaisi = "1.GÜNDÜZ";
    gunduz.donguBaslangic = GUN;
    veri.atamalar = otomatikDoldur(veri, [GUN]);
    const halic = veri.atamalar.find((a) => a.gemiId === "h1" && a.gorev === "Kaptan" && a.vardiya === "SABAH");
    const balat = veri.atamalar.find((a) => a.gemiId === "b1" && a.gorev === "Kaptan" && a.vardiya === "SABAH");
    expect(halic?.gidenId).toBe("i-Kaptan-0");
    expect(balat).toBeUndefined();
  });

  it("uygun kaldığı sürece aynı kişinin yerine aynı izinci gider", () => {
    const veri = temelVeri();
    veri.izinler.push({
      id: "iz1",
      personelId: "k-h1-1",
      baslangic: GUN,
      bitis: addDays(GUN, 1),
      tur: "kural",
      yazilanGunler: [GUN, addDays(GUN, 1)],
      yerineGunler: [GUN, addDays(GUN, 1)],
    });
    veri.atamalar = otomatikDoldur(veri, [GUN, addDays(GUN, 1)]);
    const ilk = veri.atamalar.find((a) => a.tarih === GUN && a.kiminYerineId === "k-h1-1");
    const ikinci = veri.atamalar.find((a) => a.tarih === addDays(GUN, 1) && a.kiminYerineId === "k-h1-1");
    expect(ilk?.gidenId).toBeTruthy();
    expect(ikinci?.gidenId).toBe(ilk?.gidenId);
  });

  it("elle izin kaydı sabit personelde boşluk açar", () => {
    const veri = temelVeri();
    veri.gunlukKayitlar.push({ id: "k1", personelId: "k-h1-1", tarih: GUN, metin: "İZİN" });
    const bosluk = gunBosluklari(veri, GUN).find((b) => b.kiminYerineId === "k-h1-1");
    expect(bosluk?.neden).toBe("Sabit personel izinli");
  });

  it("ünvanı uymayan izinci kaptan boşluğuna yazılmaz", () => {
    const veri = temelVeri();
    veri.izinler.push({
      id: "iz1",
      personelId: "k-h1-1",
      baslangic: GUN,
      bitis: GUN,
      tur: "kural",
      yazilanGunler: [GUN],
      yerineGunler: [GUN],
    });
    veri.atamalar = otomatikDoldur(veri, [GUN]);
    const atama = veri.atamalar.find((a) => a.kiminYerineId === "k-h1-1");
    const giden = veri.personel.find((p) => p.id === atama?.gidenId);
    expect(giden?.unvan).toBe("Kaptan");
  });
});

describe("yetki", () => {
  it("giriş yapmayan veri göremez", () => {
    expect(veriGorebilir(false, null)).toBe(false);
    expect(veriGorebilir(false, "planlayici")).toBe(false);
  });

  it("izleyici hiçbir şeyi değiştiremez", () => {
    expect(veriGorebilir(true, "izleyici")).toBe(true);
    expect(degistirebilir(true, "izleyici")).toBe(false);
    expect(degistirebilir(true, "planlayici")).toBe(true);
    expect(degistirebilir(false, "planlayici")).toBe(false);
  });
});
