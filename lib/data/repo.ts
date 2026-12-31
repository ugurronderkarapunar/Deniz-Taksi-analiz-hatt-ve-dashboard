import { demoAktif, demoDenetim, demoGeriAl, demoKaydet, demoVeri } from "./demo-store";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { Oturum } from "@/lib/auth/session";
import type { ExcelOzet } from "@/lib/planning/excel";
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

type Supabase = NonNullable<Awaited<ReturnType<typeof createSupabaseServer>>>;

async function unvanSutunuVar(supabase: Supabase) {
  const { error } = await supabase.from("personel").select("unvan_belirsiz").limit(1);
  if (error) throw new Error("Veritabanı güncellemesi eksik. supabase/migrations/003_unvan_belirsiz.sql dosyasını çalıştırın.");
}

async function tumSatirlar(supabase: Supabase, tablo: string) {
  const boyut = 1000;
  const satirlar: Record<string, unknown>[] = [];
  for (let bas = 0; ; bas += boyut) {
    const { data, error } = await supabase.from(tablo).select("*").order("id").range(bas, bas + boyut - 1);
    if (error) throw new Error(error.message);
    satirlar.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < boyut) break;
  }
  return satirlar;
}

export async function planYukle(deneme = 0): Promise<PlanVerisi> {
  if (demoAktif()) return demoVeri();
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");
  await unvanSutunuVar(supabase);

  const once = await supabase.from("plan_durum").select("surum").eq("id", 1).maybeSingle();
  if (once.error) throw new Error(once.error.message);

  const [gemiler, ekipler, personel, gunluk, izinler, cezalar, atamalar, nobetler, tatiller] = await Promise.all([
    tumSatirlar(supabase, "gemiler"),
    tumSatirlar(supabase, "ekipler"),
    tumSatirlar(supabase, "personel"),
    tumSatirlar(supabase, "gunluk_kayitlar"),
    tumSatirlar(supabase, "izinler"),
    tumSatirlar(supabase, "cezalar"),
    tumSatirlar(supabase, "atamalar"),
    tumSatirlar(supabase, "nobetler"),
    tumSatirlar(supabase, "resmi_tatiller"),
  ]);
  const ayar = await supabase.from("ayarlar").select("*").eq("id", 1).maybeSingle();
  if (ayar.error) throw new Error(ayar.error.message);
  const durum = await supabase.from("plan_durum").select("surum").eq("id", 1).maybeSingle();
  if (durum.error) throw new Error(durum.error.message);
  if (Number(once.data?.surum ?? 0) !== Number(durum.data?.surum ?? 0)) {
    if (deneme >= 3) throw new Error("Plan okunurken değişti. Sayfayı yenileyin.");
    return planYukle(deneme + 1);
  }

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
    surum: Number(durum.data?.surum ?? 0),
    gemiler: gemiler.map((g): Gemi => ({
      id: String(g.id),
      ad: String(g.ad),
      tip: g.tip as Gemi["tip"],
      tekSabitEkip: Boolean(g.tek_sabit_ekip),
    })),
    ekipler: ekipler.map((e): Ekip => ({
      id: String(e.id),
      gemiId: String(e.gemi_id),
      grupNo: Number(e.grup_no),
      kaptanId: e.kaptan_id ? String(e.kaptan_id) : null,
      gemiciId: e.gemici_id ? String(e.gemici_id) : null,
      fazBaslangic: e.faz_baslangic ? tarih(e.faz_baslangic) : null,
    })),
    personel: personel.map((p): Personel => ({
      id: String(p.id),
      ad: String(p.ad),
      unvan: p.unvan as Unvan,
      unvanBelirsiz: Boolean(p.unvan_belirsiz),
      kadro: p.kadro as Personel["kadro"],
      donguTipi: (p.dongu_tipi as DonguTipi | null) ?? null,
      donguBaslangic: p.dongu_baslangic ? tarih(p.dongu_baslangic) : null,
      baslangicMesaisi: (p.baslangic_mesaisi as DonguEtiket | null) ?? null,
      baslangicMesaiSaat: Number(p.baslangic_mesai_saat ?? 0),
    })),
    gunlukKayitlar: gunluk.map((k): GunlukKayit => ({
      id: String(k.id),
      personelId: String(k.personel_id),
      tarih: tarih(k.tarih),
      metin: String(k.metin),
    })),
    izinler: izinler.map((i): Izin => ({
      id: String(i.id),
      personelId: String(i.personel_id),
      baslangic: tarih(i.baslangic),
      bitis: tarih(i.bitis),
      tur: String(i.tur),
      yazilanGunler: ((i.yazilan_gunler as unknown[]) ?? []).map(tarih),
      yerineGunler: ((i.yerine_gunler as unknown[]) ?? []).map(tarih),
    })),
    cezalar: cezalar.map((c): Ceza => ({
      id: String(c.id),
      personelId: String(c.personel_id),
      baslangic: tarih(c.baslangic),
      bitis: c.bitis ? tarih(c.bitis) : null,
      aciklama: String(c.aciklama ?? ""),
    })),
    atamalar: atamalar.map((a): Atama => ({
      id: String(a.id),
      tarih: tarih(a.tarih),
      gemiId: String(a.gemi_id),
      vardiya: a.vardiya as Atama["vardiya"],
      gorev: a.gorev as Atama["gorev"],
      gidenId: String(a.giden_id),
      kiminYerineId: a.kimin_yerine_id ? String(a.kimin_yerine_id) : null,
      neden: String(a.neden ?? ""),
      elle: Boolean(a.elle),
    })),
    nobetler: nobetler.map((n): Nobet => ({
      id: String(n.id),
      tarih: tarih(n.tarih),
      yer: n.yer as Nobet["yer"],
      personelId: String(n.personel_id),
      elle: Boolean(n.elle),
    })),
    ayarlar,
    tatiller: tatiller.map((t): Tatil => ({ id: String(t.id), tarih: tarih(t.tarih), ad: String(t.ad) })),
  };
}

export async function planKaydet(oturum: Oturum, veri: PlanVerisi, islem: string, geriId?: string) {
  if (oturum.rol !== "planlayici") throw new Error("Bu işlem için planlayıcı yetkisi gerekir.");
  if (demoAktif()) {
    demoKaydet(veri, oturum.eposta, islem);
    return;
  }
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");
  await unvanSutunuVar(supabase);

  const onceki = await planYukle();
  const { error } = await supabase.rpc("plan_yaz", {
    p_veri: veri,
    p_beklenen: veri.surum ?? onceki.surum ?? 0,
    p_islem: islem,
    p_onceki: onceki,
    p_geri_id: geriId ?? null,
  });
  if (error) throw new Error(error.message);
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
  const anlik = data.anlik as PlanVerisi;
  const guncel = await planYukle();
  anlik.surum = guncel.surum;
  await planKaydet(oturum, anlik, `Geri alındı: ${data.aciklama}`, data.id);
  return true;
}

export async function denetimListesi() {
  if (demoAktif()) return demoDenetim();
  const supabase = await createSupabaseServer();
  if (!supabase) return [];
  const { data } = await supabase.from("denetim_kayitlari").select("id, eposta, islem, created_at").order("created_at", { ascending: false }).limit(40);
  return (data ?? []).map((d) => ({ id: d.id, eposta: d.eposta ?? "", islem: d.islem, zaman: d.created_at }));
}

const demoOnizleme = new Map<string, ExcelOzet>();

export async function onizlemeKaydet(oturum: Oturum, anahtar: string, ozet: ExcelOzet) {
  if (demoAktif()) {
    demoOnizleme.set(anahtar, ozet);
    return;
  }
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");
  const { error } = await supabase.from("excel_onizleme").insert({
    id: anahtar,
    kullanici_id: oturum.id,
    ozet,
  });
  if (error) throw new Error(error.message);
}

export async function onizlemeAl(oturum: Oturum, anahtar: string): Promise<ExcelOzet | null> {
  if (demoAktif()) return demoOnizleme.get(anahtar) ?? null;
  const supabase = await createSupabaseServer();
  if (!supabase) throw new Error("Supabase ayarlı değil");
  const { data, error } = await supabase.from("excel_onizleme").select("ozet").eq("id", anahtar).eq("kullanici_id", oturum.id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.ozet as ExcelOzet | undefined) ?? null;
}

export async function onizlemeSil(oturum: Oturum, anahtar: string) {
  if (demoAktif()) {
    demoOnizleme.delete(anahtar);
    return;
  }
  const supabase = await createSupabaseServer();
  if (!supabase) return;
  await supabase.from("excel_onizleme").delete().eq("id", anahtar).eq("kullanici_id", oturum.id);
}
