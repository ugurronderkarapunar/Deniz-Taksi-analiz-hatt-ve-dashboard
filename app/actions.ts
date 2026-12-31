"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { demoAktif, demoGiris } from "@/lib/data/demo-store";
import { denetimListesi, planGeriAl, planKaydet, planYukle } from "@/lib/data/repo";
import { demoOturumSil, demoOturumYaz, oturumAl } from "@/lib/auth/session";
import { createSupabaseServer } from "@/lib/supabase/server";
import { otomatikDoldur } from "@/lib/planning/assign";
import { weekDays } from "@/lib/planning/dates";
import { nobetVeSekizBes } from "@/lib/planning/duty";
import { uygunluk } from "@/lib/planning/eligibility";
import { benzerAdlar, degisiklikOzeti, excelOku, type ExcelOzet } from "@/lib/planning/excel";
import { izinPlani } from "@/lib/planning/leave";
import { normalizeName } from "@/lib/planning/text";
import type { IzinSecimi, PlanVerisi, Unvan, Vardiya } from "@/lib/planning/types";

async function yazmaOturumu() {
  const oturum = await oturumAl();
  if (!oturum) throw new Error("Giriş gerekli");
  if (oturum.rol !== "planlayici") throw new Error("İzleyici değişiklik yapamaz");
  return oturum;
}

function yenile() {
  revalidatePath("/", "layout");
}

export async function girisYap(formData: FormData) {
  const eposta = String(formData.get("eposta") ?? "").trim();
  const sifre = String(formData.get("sifre") ?? "");
  if (demoAktif()) {
    const user = demoGiris(eposta, sifre);
    if (!user) return { hata: "E-posta veya şifre hatalı." };
    await demoOturumYaz(user.eposta);
    redirect("/");
  }
  const supabase = await createSupabaseServer();
  if (!supabase) return { hata: "Supabase bağlantısı yok. Kurulum adımlarına bakın." };
  const { error } = await supabase.auth.signInWithPassword({ email: eposta, password: sifre });
  if (error) return { hata: "E-posta veya şifre hatalı." };
  redirect("/");
}

export async function cikisYap() {
  if (demoAktif()) await demoOturumSil();
  else {
    const supabase = await createSupabaseServer();
    await supabase?.auth.signOut();
  }
  redirect("/giris");
}

export async function geriAl() {
  const oturum = await yazmaOturumu();
  await planGeriAl(oturum);
  yenile();
}

export async function otomatikDoldurHafta(hafta: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.atamalar = otomatikDoldur(veri, weekDays(hafta));
  await planKaydet(oturum, veri, `Otomatik doldurma ${hafta}`);
  yenile();
}

export async function elleAta(input: {
  tarih: string;
  gemiId: string;
  vardiya: Vardiya;
  gorev: Unvan;
  gidenId: string;
  kiminYerineId: string | null;
  neden: string;
}) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const kisi = veri.personel.find((p) => p.id === input.gidenId);
  if (!kisi) throw new Error("Kişi bulunamadı");
  const durum = uygunluk(kisi, input.tarih, input.vardiya, input.gorev, veri, { elle: true });
  if (!durum.uygun) throw new Error(durum.neden ?? "Atama uygun değil");
  veri.atamalar = veri.atamalar.filter(
    (a) => !(a.tarih === input.tarih && a.gemiId === input.gemiId && a.vardiya === input.vardiya && a.gorev === input.gorev),
  );
  veri.atamalar.push({
    id: crypto.randomUUID(),
    tarih: input.tarih,
    gemiId: input.gemiId,
    vardiya: input.vardiya,
    gorev: input.gorev,
    gidenId: input.gidenId,
    kiminYerineId: input.kiminYerineId,
    neden: input.neden,
    elle: true,
  });
  await planKaydet(oturum, veri, `Elle atama ${input.tarih}`);
  yenile();
}

export async function izinEkle(input: { personelId: string; secim: IzinSecimi; baslangic: string; bitis: string | null }) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const kisi = veri.personel.find((p) => p.id === input.personelId);
  if (!kisi) throw new Error("Kişi bulunamadı");
  const plan = izinPlani(kisi, input.secim, input.baslangic, input.bitis, veri.gunlukKayitlar);
  if (plan.hata) throw new Error(plan.hata);
  veri.izinler.push({
    id: crypto.randomUUID(),
    personelId: kisi.id,
    baslangic: plan.yazilanGunler[0] ?? input.baslangic,
    bitis: plan.yazilanGunler[plan.yazilanGunler.length - 1] ?? input.baslangic,
    tur: input.secim,
    yazilanGunler: plan.yazilanGunler,
    yerineGunler: plan.yerineGunler,
  });
  await planKaydet(oturum, veri, `İzin eklendi: ${kisi.ad}`);
  yenile();
}

export async function izinSil(id: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const izin = veri.izinler.find((i) => i.id === id);
  if (!izin) return;
  veri.izinler = veri.izinler.filter((i) => i.id !== id);
  const gunler = new Set([...izin.yazilanGunler, ...izin.yerineGunler]);
  veri.atamalar = veri.atamalar.filter((a) => !(a.kiminYerineId === izin.personelId && gunler.has(a.tarih)));
  await planKaydet(oturum, veri, "İzin silindi");
  yenile();
}

export async function cezaEkle(input: { personelId: string; baslangic: string; bitis: string | null; aciklama: string }) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.cezalar.push({ id: crypto.randomUUID(), ...input });
  await planKaydet(oturum, veri, "Ceza eklendi");
  yenile();
}

export async function cezaSil(id: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const ceza = veri.cezalar.find((c) => c.id === id);
  if (!ceza) return;
  veri.cezalar = veri.cezalar.filter((c) => c.id !== id);
  veri.atamalar = veri.atamalar.filter((a) => {
    if (a.kiminYerineId !== ceza.personelId) return true;
    if (a.tarih < ceza.baslangic) return true;
    if (ceza.bitis && a.tarih > ceza.bitis) return true;
    return false;
  });
  await planKaydet(oturum, veri, "Ceza silindi");
  yenile();
}

export async function nobetleriKur(tarih: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const plan = nobetVeSekizBes(veri, tarih);
  veri.nobetler = [...veri.nobetler.filter((n) => n.tarih !== tarih || n.elle), ...plan.nobetler.filter((n) => !n.elle)];
  await planKaydet(oturum, veri, `Nöbet planı ${tarih}`);
  yenile();
}

export async function acilNobetEkle(tarih: string, personelId: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.nobetler.push({ id: crypto.randomUUID(), tarih, yer: "SABAH", personelId, elle: true });
  await planKaydet(oturum, veri, `Acil sabah nöbeti ${tarih}`);
  yenile();
}

export async function ayarKaydet(formData: FormData) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.ayarlar = {
    gemiGorevSaat: Number(formData.get("gemiGorevSaat") ?? 3),
    nobetSaat: Number(formData.get("nobetSaat") ?? 3),
    kumkapiAksam: Number(formData.get("kumkapiAksam") ?? 4),
    tersaneAksam: Number(formData.get("tersaneAksam") ?? 0),
  };
  await planKaydet(oturum, veri, "Ayarlar güncellendi");
  yenile();
}

export async function tatilEkle(formData: FormData) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const tarih = String(formData.get("tarih") ?? "");
  const ad = String(formData.get("ad") ?? "").trim();
  if (!tarih || !ad) throw new Error("Tatil tarihi ve adı gerekli");
  veri.tatiller.push({ id: crypto.randomUUID(), tarih, ad });
  await planKaydet(oturum, veri, `Tatil eklendi ${ad}`);
  yenile();
}

export async function gemiTekEkip(gemiId: string, tek: boolean) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.gemiler = veri.gemiler.map((g) => (g.id === gemiId ? { ...g, tekSabitEkip: tek } : g));
  await planKaydet(oturum, veri, "Gemi özel durumu güncellendi");
  yenile();
}

export async function gunlukKayitEkle(personelId: string, tarih: string, metin: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.gunlukKayitlar = veri.gunlukKayitlar.filter((k) => !(k.personelId === personelId && k.tarih === tarih));
  if (metin.trim()) {
    veri.gunlukKayitlar.push({ id: crypto.randomUUID(), personelId, tarih, metin: metin.trim() });
  }
  await planKaydet(oturum, veri, "Günlük kayıt");
  yenile();
}

const bekleyen = new Map<string, { ozet: ExcelOzet; eslesmeler: ReturnType<typeof benzerAdlar> }>();

export async function excelOnizle(formData: FormData) {
  await yazmaOturumu();
  const file = formData.get("dosya");
  if (!(file instanceof File)) throw new Error("Dosya seçin");
  const buffer = Buffer.from(await file.arrayBuffer());
  const ozet = excelOku(buffer);
  const veri = await planYukle();
  const adlar = [...ozet.izinciler, ...ozet.sabitler].map((k) => k.ad);
  const eslesmeler = benzerAdlar(adlar, veri.personel.map((p) => p.ad));
  const anahtar = crypto.randomUUID();
  bekleyen.set(anahtar, { ozet, eslesmeler });
  return { anahtar, satirlar: degisiklikOzeti(ozet), eslesmeler };
}

function uuidGibi(id: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(id);
}

function kimlik(): string {
  return crypto.randomUUID();
}

export async function excelOnayla(anahtar: string, esleme: Record<string, string>) {
  const oturum = await yazmaOturumu();
  const paket = bekleyen.get(anahtar);
  if (!paket) throw new Error("Önizleme süresi doldu. Dosyayı yeniden yükleyin.");
  const veri = await planYukle();
  const adHaritasi = new Map(veri.personel.map((p) => [normalizeName(p.ad), p]));

  const kisiBulVeyaEkle = (ad: string, kadro: "sabit" | "izinci", unvan: Unvan | undefined) => {
    const hedefAd = esleme[ad] || ad;
    const mevcut = adHaritasi.get(normalizeName(hedefAd));
    if (mevcut) return mevcut;
    const yeni = {
      id: kimlik(),
      ad: hedefAd,
      unvan: unvan ?? "Gemici",
      kadro,
      donguTipi: kadro === "izinci" ? ("dongulu" as const) : ("dongulu" as const),
      donguBaslangic: null,
      baslangicMesaisi: null,
      baslangicMesaiSaat: 0,
    };
    veri.personel.push(yeni);
    adHaritasi.set(normalizeName(yeni.ad), yeni);
    return yeni;
  };

  for (const gemi of paket.ozet.gemiler) {
    if (!veri.gemiler.some((g) => normalizeName(g.ad) === normalizeName(gemi.ad))) {
      veri.gemiler.push({ id: kimlik(), ad: gemi.ad, tip: gemi.tip, tekSabitEkip: false });
    }
  }

  for (const kisi of paket.ozet.izinciler) kisiBulVeyaEkle(kisi.ad, "izinci", kisi.unvan);

  for (const kisi of paket.ozet.sabitler) {
    const p = kisiBulVeyaEkle(kisi.ad, "sabit", kisi.unvan);
    const gemi = veri.gemiler.find((g) => normalizeName(g.ad) === normalizeName(kisi.gemiAd ?? ""));
    if (!gemi || !kisi.grupNo) continue;
    let ekip = veri.ekipler.find((e) => e.gemiId === gemi.id && e.grupNo === kisi.grupNo);
    if (!ekip) {
      ekip = { id: kimlik(), gemiId: gemi.id, grupNo: kisi.grupNo, kaptanId: null, gemiciId: null, fazBaslangic: null };
      veri.ekipler.push(ekip);
    }
    if (p.unvan === "Kaptan") ekip.kaptanId = p.id;
    else ekip.gemiciId = p.id;
  }

  for (const kayit of paket.ozet.gunlukler) {
    const p = kisiBulVeyaEkle(kayit.ad, "izinci", undefined);
    veri.gunlukKayitlar = veri.gunlukKayitlar.filter((k) => !(k.personelId === p.id && k.tarih === kayit.tarih));
    veri.gunlukKayitlar.push({ id: kimlik(), personelId: p.id, tarih: kayit.tarih, metin: kayit.metin });
  }

  for (const ceza of paket.ozet.cezalar) {
    const p = kisiBulVeyaEkle(ceza.ad, "izinci", undefined);
    veri.cezalar.push({
      id: kimlik(),
      personelId: p.id,
      baslangic: ceza.baslangic,
      bitis: ceza.bitis,
      aciklama: "Excel",
    });
  }

  // Çizelgeden faz: bir grubun kaptanı o gün sabah veya gece görünüyorsa fazı geri hesaplanır.
  for (const faz of paket.ozet.fazlar) {
    const gemi = veri.gemiler.find((g) => normalizeName(g.ad) === normalizeName(faz.gemiAd));
    if (!gemi) continue;
    for (const ekip of veri.ekipler.filter((e) => e.gemiId === gemi.id)) {
      const kaptan = veri.personel.find((p) => p.id === ekip.kaptanId);
      if (!kaptan) continue;
      if (!faz.adlar.some((ad) => normalizeName(ad).includes(normalizeName(kaptan.ad)))) continue;
      ekip.fazBaslangic = faz.vardiya === "SABAH" ? faz.tarih : addDaysSafe(faz.tarih, -2);
    }
  }

  // Demo kimlikleri uuid değilse supabase yazımı sorun çıkarır; demo için olduğu gibi kalır.
  void uuidGibi;
  await planKaydet(oturum, veri, "Excel yüklendi");
  bekleyen.delete(anahtar);
  yenile();
}

function addDaysSafe(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n, 12));
  return dt.toISOString().slice(0, 10);
}

export async function denetimGetir() {
  const oturum = await oturumAl();
  if (!oturum) return [];
  return denetimListesi();
}

export async function veriGetir(): Promise<PlanVerisi> {
  const oturum = await oturumAl();
  if (!oturum) throw new Error("Giriş gerekli");
  return planYukle();
}
