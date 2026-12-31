import { demoAktif, demoDenetim, demoGeriAl, demoKaydet, demoVeri } from "./demo-store";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { Oturum } from "@/lib/auth/session";
import type {
  Ayarlar,
  Atama,
  Ceza,
  DonguEtiket,
  DonguTipi,
  Ekip,
  Gemi,
  GunlukKayit,
  Izin,
  Nobet,
  Personel,
  PlanVerisi,
  Tatil,
  Unvan,
} from "@/lib/planning/types";
import { VARSAYILAN_AYARLAR } from "@/lib/planning/types";

function tarih(value: unknown): string {
  return String(value).slice(0, 10);
}

export async function planYukle(): Promise<PlanVerisi> {
  if (demoAktif()) return demoVeri();
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");

  const [gemiler, ekipler, personel, gunluk, izinler, cezalar, atamalar, nobetler, ayar, tatiller] = await Promise.all([
    supabase.from("gemiler").select("*"),
    supabase.from("ekipler").select("*"),
    supabase.from("personel").select("*"),
    supabase.from("gunluk_kayitlar").select("*"),
    supabase.from("izinler").select("*"),
    supabase.from("cezalar").select("*"),
    supabase.from("atamalar").select("*"),
    supabase.from("nobetler").select("*"),
    supabase.from("ayarlar").select("*").eq("id", 1).maybeSingle(),
    supabase.from("resmi_tatiller").select("*"),
  ]);

  const hata = [gemiler, ekipler, personel, gunluk, izinler, cezalar, atamalar, nobetler, tatiller].find((r) => r.error);
  if (hata?.error) throw new Error(hata.error.message);

  const ayarSatir = ayar.data;
  const ayarlar: Ayarlar = ayarSatir
    ? {
        gemiGorevSaat: Number(ayarSatir.gemi_gorev_saat),
        nobetSaat: Number(ayarSatir.nobet_saat),
        kumkapiAksam: Number(ayarSatir.kumkapi_aksam),
        tersaneAksam: Number(ayarSatir.tersane_aksam),
      }
    : { ...VARSAYILAN_AYARLAR };

  return {
    gemiler: (gemiler.data ?? []).map((g): Gemi => ({
      id: g.id,
      ad: g.ad,
      tip: g.tip,
      tekSabitEkip: Boolean(g.tek_sabit_ekip),
    })),
    ekipler: (ekipler.data ?? []).map((e): Ekip => ({
      id: e.id,
      gemiId: e.gemi_id,
      grupNo: e.grup_no,
      kaptanId: e.kaptan_id,
      gemiciId: e.gemici_id,
      fazBaslangic: e.faz_baslangic ? tarih(e.faz_baslangic) : null,
    })),
    personel: (personel.data ?? []).map((p): Personel => ({
      id: p.id,
      ad: p.ad,
      unvan: p.unvan as Unvan,
      kadro: p.kadro,
      donguTipi: (p.dongu_tipi as DonguTipi | null) ?? null,
      donguBaslangic: p.dongu_baslangic ? tarih(p.dongu_baslangic) : null,
      baslangicMesaisi: (p.baslangic_mesaisi as DonguEtiket | null) ?? null,
      baslangicMesaiSaat: Number(p.baslangic_mesai_saat ?? 0),
    })),
    gunlukKayitlar: (gunluk.data ?? []).map((k): GunlukKayit => ({
      id: k.id,
      personelId: k.personel_id,
      tarih: tarih(k.tarih),
      metin: k.metin,
    })),
    izinler: (izinler.data ?? []).map((i): Izin => ({
      id: i.id,
      personelId: i.personel_id,
      baslangic: tarih(i.baslangic),
      bitis: tarih(i.bitis),
      tur: i.tur,
      yazilanGunler: (i.yazilan_gunler ?? []).map(tarih),
      yerineGunler: (i.yerine_gunler ?? []).map(tarih),
    })),
    cezalar: (cezalar.data ?? []).map((c): Ceza => ({
      id: c.id,
      personelId: c.personel_id,
      baslangic: tarih(c.baslangic),
      bitis: c.bitis ? tarih(c.bitis) : null,
      aciklama: c.aciklama ?? "",
    })),
    atamalar: (atamalar.data ?? []).map((a): Atama => ({
      id: a.id,
      tarih: tarih(a.tarih),
      gemiId: a.gemi_id,
      vardiya: a.vardiya,
      gorev: a.gorev,
      gidenId: a.giden_id,
      kiminYerineId: a.kimin_yerine_id,
      neden: a.neden ?? "",
      elle: Boolean(a.elle),
    })),
    nobetler: (nobetler.data ?? []).map((n): Nobet => ({
      id: n.id,
      tarih: tarih(n.tarih),
      yer: n.yer,
      personelId: n.personel_id,
      elle: Boolean(n.elle),
    })),
    ayarlar,
    tatiller: (tatiller.data ?? []).map((t): Tatil => ({ id: t.id, tarih: tarih(t.tarih), ad: t.ad })),
  };
}

async function tabloyuYaz(supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServer>>>, tablo: string, rows: object[]) {
  if (!rows.length) return;
  const ekle = await supabase.from(tablo).insert(rows);
  if (ekle.error) throw new Error(ekle.error.message);
}

export async function planKaydet(oturum: Oturum, veri: PlanVerisi, islem: string) {
  if (oturum.rol !== "planlayici") throw new Error("Bu işlem için planlayıcı yetkisi gerekir.");
  if (demoAktif()) {
    demoKaydet(veri, oturum.eposta, islem);
    return;
  }
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");

  const onceki = await planYukle();
  await supabase.from("geri_alma").insert({
    kullanici_id: oturum.id,
    aciklama: islem,
    anlik: onceki,
  });

  for (const tablo of ["nobetler", "atamalar", "cezalar", "izinler", "gunluk_kayitlar", "ekipler", "personel", "gemiler", "resmi_tatiller"]) {
    const sil = await supabase.from(tablo).delete().neq("id", "00000000-0000-0000-0000-000000000000");
    if (sil.error) throw new Error(sil.error.message);
  }

  await tabloyuYaz(
    supabase,
    "gemiler",
    veri.gemiler.map((g) => ({ id: g.id, ad: g.ad, tip: g.tip, tek_sabit_ekip: g.tekSabitEkip })),
  );
  await tabloyuYaz(
    supabase,
    "personel",
    veri.personel.map((p) => ({
      id: p.id,
      ad: p.ad,
      unvan: p.unvan,
      kadro: p.kadro,
      dongu_tipi: p.donguTipi,
      dongu_baslangic: p.donguBaslangic,
      baslangic_mesaisi: p.baslangicMesaisi,
      baslangic_mesai_saat: p.baslangicMesaiSaat,
    })),
  );
  await tabloyuYaz(
    supabase,
    "ekipler",
    veri.ekipler.map((e) => ({
      id: e.id,
      gemi_id: e.gemiId,
      grup_no: e.grupNo,
      kaptan_id: e.kaptanId,
      gemici_id: e.gemiciId,
      faz_baslangic: e.fazBaslangic,
    })),
  );
  await tabloyuYaz(
    supabase,
    "gunluk_kayitlar",
    veri.gunlukKayitlar.map((k) => ({ id: k.id, personel_id: k.personelId, tarih: k.tarih, metin: k.metin })),
  );
  await tabloyuYaz(
    supabase,
    "izinler",
    veri.izinler.map((i) => ({
      id: i.id,
      personel_id: i.personelId,
      baslangic: i.baslangic,
      bitis: i.bitis,
      tur: i.tur,
      yazilan_gunler: i.yazilanGunler,
      yerine_gunler: i.yerineGunler,
    })),
  );
  await tabloyuYaz(
    supabase,
    "cezalar",
    veri.cezalar.map((c) => ({
      id: c.id,
      personel_id: c.personelId,
      baslangic: c.baslangic,
      bitis: c.bitis,
      aciklama: c.aciklama,
    })),
  );
  await tabloyuYaz(
    supabase,
    "atamalar",
    veri.atamalar.map((a) => ({
      id: a.id,
      tarih: a.tarih,
      gemi_id: a.gemiId,
      vardiya: a.vardiya,
      gorev: a.gorev,
      giden_id: a.gidenId,
      kimin_yerine_id: a.kiminYerineId,
      neden: a.neden,
      elle: a.elle,
    })),
  );
  await tabloyuYaz(
    supabase,
    "nobetler",
    veri.nobetler.map((n) => ({
      id: n.id,
      tarih: n.tarih,
      yer: n.yer,
      personel_id: n.personelId,
      elle: n.elle,
    })),
  );
  await tabloyuYaz(
    supabase,
    "resmi_tatiller",
    veri.tatiller.map((t) => ({ id: t.id, tarih: t.tarih, ad: t.ad })),
  );
  const ayar = await supabase.from("ayarlar").upsert({
    id: 1,
    gemi_gorev_saat: veri.ayarlar.gemiGorevSaat,
    nobet_saat: veri.ayarlar.nobetSaat,
    kumkapi_aksam: veri.ayarlar.kumkapiAksam,
    tersane_aksam: veri.ayarlar.tersaneAksam,
  });
  if (ayar.error) throw new Error(ayar.error.message);

  await supabase.from("denetim_kayitlari").insert({
    kullanici_id: oturum.id,
    eposta: oturum.eposta,
    islem,
    tablo: "plan",
    onceki,
    sonraki: veri,
  });
}

export async function planGeriAl(oturum: Oturum): Promise<boolean> {
  if (oturum.rol !== "planlayici") throw new Error("Bu işlem için planlayıcı yetkisi gerekir.");
  if (demoAktif()) return demoGeriAl(oturum.eposta);
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");
  const { data } = await supabase
    .from("geri_alma")
    .select("*")
    .eq("kullanici_id", oturum.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return false;
  await planKaydet(oturum, data.anlik as PlanVerisi, `Geri alındı: ${data.aciklama}`);
  await supabase.from("geri_alma").delete().eq("id", data.id);
  return true;
}

export async function denetimListesi() {
  if (demoAktif()) return demoDenetim();
  const supabase = await createSupabaseServer();
  if (!supabase) return [];
  const { data } = await supabase.from("denetim_kayitlari").select("id, eposta, islem, created_at").order("created_at", { ascending: false }).limit(40);
  return (data ?? []).map((d) => ({ id: d.id, eposta: d.eposta ?? "", islem: d.islem, zaman: d.created_at }));
}
