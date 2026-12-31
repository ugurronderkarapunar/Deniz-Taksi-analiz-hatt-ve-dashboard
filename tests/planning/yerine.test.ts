import { describe, expect, it } from "vitest";
import { haftaYerine, yanPlan, yerineAciklama } from "@/lib/planning/yerine";
import { temelVeri, GUN } from "./fixture";

describe("yerine bakma", () => {
  it("izinli sabit personel için aynı ünvandan en fazla 3 kişi önerir", () => {
    const veri = temelVeri();
    const sabit = veri.personel.find((p) => p.kadro === "sabit" && p.unvan === "Kaptan");
    if (!sabit) throw new Error("sabit yok");
    veri.izinler.push({
      id: "i1",
      personelId: sabit.id,
      baslangic: GUN,
      bitis: GUN,
      tur: "aralik",
      yazilanGunler: [GUN],
      yerineGunler: [GUN],
    });
    const satir = haftaYerine(veri, [GUN]).find((s) => s.yerineId === sabit.id);
    expect(satir?.oneriler.length).toBeGreaterThan(0);
    expect(satir?.oneriler.length).toBeLessThanOrEqual(3);
    expect(satir?.oneriler.every((o) => veri.personel.find((p) => p.id === o.id)?.unvan === "Kaptan")).toBe(true);
  });

  it("seçilen kişiyi aynı gün başka boşluğa önermez ve nedeni yazar", () => {
    const veri = temelVeri();
    const kaptanlar = veri.personel.filter((p) => p.kadro === "sabit" && p.unvan === "Kaptan").slice(0, 2);
    for (const sabit of kaptanlar) {
      veri.izinler.push({
        id: `i-${sabit.id}`,
        personelId: sabit.id,
        baslangic: GUN,
        bitis: GUN,
        tur: "aralik",
        yazilanGunler: [GUN],
        yerineGunler: [GUN],
      });
    }
    const ilk = haftaYerine(veri, [GUN]).find((s) => s.yerineId === kaptanlar[0]?.id);
    const secilen = ilk?.oneriler[0];
    if (!ilk || !secilen || !kaptanlar[0]) throw new Error("öneri yok");
    veri.atamalar.push({
      id: "a1",
      tarih: GUN,
      gemiId: ilk.gemiId,
      vardiya: ilk.vardiya,
      gorev: ilk.gorev,
      gidenId: secilen.id,
      kiminYerineId: kaptanlar[0].id,
      neden: ilk.neden,
      elle: true,
    });
    const ikinci = haftaYerine(veri, [GUN]).find((s) => s.yerineId === kaptanlar[1]?.id && !s.secilenId);
    expect(ikinci?.oneriler.some((o) => o.id === secilen.id)).toBe(false);
    expect(yerineAciklama(veri, veri.atamalar[0]!)).toContain("yerine gönderildi");
    expect(yerineAciklama(veri, veri.atamalar[0]!)).toContain(kaptanlar[0].ad);
  });

  it("özel durumlu kişiyi önermez", () => {
    const veri = temelVeri();
    const sabit = veri.personel.find((p) => p.kadro === "sabit" && p.unvan === "Gemici");
    const izinci = veri.personel.find((p) => p.kadro === "izinci" && p.unvan === "Gemici");
    if (!sabit || !izinci) throw new Error("kişi yok");
    izinci.ozelDurum = true;
    veri.izinler.push({
      id: "i2",
      personelId: sabit.id,
      baslangic: GUN,
      bitis: GUN,
      tur: "aralik",
      yazilanGunler: [GUN],
      yerineGunler: [GUN],
    });
    const satir = haftaYerine(veri, [GUN]).find((s) => s.yerineId === sabit.id);
    expect(satir?.oneriler.some((o) => o.id === izinci.id)).toBe(false);
    expect(yanPlan(veri, GUN).ozel.some((o) => o.id === izinci.id)).toBe(true);
  });

  it("cezalı gececiyi akşam nöbetine yazmaz", () => {
    const veri = temelVeri();
    const gececi = veri.personel.find((p) => p.kadro === "izinci" && p.baslangicMesaisi === "1.GECE");
    if (!gececi) throw new Error("gececi yok");
    veri.cezalar.push({ id: "c1", personelId: gececi.id, baslangic: GUN, bitis: GUN, aciklama: "deneme" });
    const plan = yanPlan(veri, GUN);
    expect(plan.nobet.some((n) => n.id === gececi.id)).toBe(false);
    expect(plan.sekizBes.some((n) => n.id === gececi.id)).toBe(true);
  });
});
