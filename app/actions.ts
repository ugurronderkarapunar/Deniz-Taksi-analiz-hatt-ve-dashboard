"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { demoAktif, demoGiris } from "@/lib/data/demo-store";
import { denetimListesi, onizlemeAl, onizlemeKaydet, onizlemeSil, planGeriAl, planKaydet, planYukle } from "@/lib/data/repo";
import { demoOturumSil, demoOturumYaz, oturumAl } from "@/lib/auth/session";
import { createSupabaseServer } from "@/lib/supabase/server";
import { otomatikDoldur } from "@/lib/planning/assign";
import { weekDays } from "@/lib/planning/dates";
import { nobetVeSekizBes } from "@/lib/planning/duty";
import { atamaIhlali, uygunluk } from "@/lib/planning/eligibility";
import { donguNotlardan } from "@/lib/planning/cycle";
import { benzerAdlar, degisiklikOzeti, excelOku } from "@/lib/planning/excel";
import { izinPlani } from "@/lib/planning/leave";
import { gunBosluklari } from "@/lib/planning/gaps";
import { fazBaslangici } from "@/lib/planning/phase";
import { foldName, hucreAdiEslesir, normalizeName } from "@/lib/planning/text";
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
    if (!user) redirect("/giris?hata=E-posta%20veya%20%C5%9Fifre%20hatal%C4%B1.");
    await demoOturumYaz(user.eposta);
    redirect("/");
  }
  const supabase = await createSupabaseServer();
  if (!supabase) redirect("/giris?hata=Supabase%20ba%C4%9Flant%C4%B1s%C4%B1%20yok.");
  const { error } = await supabase.auth.signInWithPassword({ email: eposta, password: sifre });
  if (error) redirect("/giris?hata=E-posta%20veya%20%C5%9Fifre%20hatal%C4%B1.");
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

function gecersizAtamalariSil(veri: PlanVerisi) {
  veri.atamalar = veri.atamalar.filter((atama) => !atamaIhlali(atama, veri));
}

export async function unvanGuncelle(personelId: string, unvan: Unvan) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  const kisi = veri.personel.find((p) => p.id === personelId);
  if (!kisi) throw new Error("Kişi bulunamadı");
  if (kisi.kadro !== "izinci") throw new Error("Sabit personelin ünvanı kadro satırından gelir");
  kisi.unvan = unvan;
  kisi.unvanBelirsiz = false;
  gecersizAtamalariSil(veri);
  await planKaydet(oturum, veri, "Ünvan güncellendi");
  yenile();
}

export async function gunlukKayitEkle(personelId: string, tarih: string, metin: string) {
  const oturum = await yazmaOturumu();
  const veri = await planYukle();
  veri.gunlukKayitlar = veri.gunlukKayitlar.filter((k) => !(k.personelId === personelId && k.tarih === tarih));
  if (metin.trim()) {
    veri.gunlukKayitlar.push({ id: crypto.randomUUID(), personelId, tarih, metin: metin.trim() });
  }
  const halaGerekli = gunBosluklari(veri, tarih).some((b) => b.kiminYerineId === personelId);
  if (!halaGerekli) {
    veri.atamalar = veri.atamalar.filter((a) => !(a.tarih === tarih && a.kiminYerineId === personelId));
  }
  gecersizAtamalariSil(veri);
  await planKaydet(oturum, veri, "Günlük kayıt");
  yenile();
}

export async function excelOnizle(formData: FormData) {
  const oturum = await yazmaOturumu();
  const file = formData.get("dosya");
  if (!(file instanceof File)) throw new Error("Dosya seçin");
  const buffer = Buffer.from(await file.arrayBuffer());
  const ozet = excelOku(buffer);
  const veri = await planYukle();
  const adlar = [...ozet.izinciler, ...ozet.sabitler].map((k) => k.ad);
  const eslesmeler = benzerAdlar(adlar, veri.personel.map((p) => p.ad));
  const anahtar = crypto.randomUUID();
  await onizlemeKaydet(oturum, anahtar, ozet);
  return { anahtar, satirlar: degisiklikOzeti(ozet), eslesmeler };
}

function kimlik(): string {
  return crypto.randomUUID();
}

export async function excelOnayla(anahtar: string, esleme: Record<string, string>) {
  const oturum = await yazmaOturumu();
  const ozet = await onizlemeAl(oturum, anahtar);
  if (!ozet) throw new Error("Önizleme süresi doldu. Dosyayı yeniden yükleyin.");
  const paket = { ozet };
  const veri = await planYukle();
  const adHaritasi = new Map(veri.personel.map((p) => [normalizeName(p.ad), p]));

  const kisiBulVeyaEkle = (ad: string, kadro: "sabit" | "izinci", unvan: Unvan | undefined) => {
    const hedefAd = esleme[ad] || ad;
    const mevcut = adHaritasi.get(normalizeName(hedefAd));
    if (mevcut) {
      if (unvan && (mevcut.unvanBelirsiz || mevcut.kadro === "izinci")) {
        mevcut.unvan = unvan;
        mevcut.unvanBelirsiz = false;
      } else if (!unvan && mevcut.kadro === "izinci" && kadro === "izinci" && mevcut.unvanBelirsiz) {
        mevcut.unvanBelirsiz = true;
      }
      return mevcut;
    }
    const yeni = {
      id: kimlik(),
      ad: hedefAd,
      unvan: unvan ?? "Gemici",
      unvanBelirsiz: !unvan,
      kadro,
      donguTipi: "dongulu" as const,
      donguBaslangic: null,
      baslangicMesaisi: null,
      baslangicMesaiSaat: 0,
    };
    veri.personel.push(yeni);
    adHaritasi.set(normalizeName(yeni.ad), yeni);
    return yeni;
  };

  for (const gemi of paket.ozet.gemiler) {
    if (!veri.gemiler.some((g) => foldName(g.ad).replace(/\s+/g, "") === foldName(gemi.ad).replace(/\s+/g, ""))) {
      veri.gemiler.push({ id: kimlik(), ad: gemi.ad, tip: gemi.tip, tekSabitEkip: false });
    }
  }

  for (const kisi of paket.ozet.izinciler) kisiBulVeyaEkle(kisi.ad, "izinci", kisi.unvan);

  for (const kisi of paket.ozet.sabitler) {
    const p = kisiBulVeyaEkle(kisi.ad, "sabit", kisi.unvan);
    const gemi = veri.gemiler.find((g) => foldName(g.ad).replace(/\s+/g, "") === foldName(kisi.gemiAd ?? "").replace(/\s+/g, ""));
    if (!gemi || !kisi.grupNo) continue;
    let ekip = veri.ekipler.find((e) => e.gemiId === gemi.id && e.grupNo === kisi.grupNo);
    if (!ekip) {
      ekip = { id: kimlik(), gemiId: gemi.id, grupNo: kisi.grupNo, kaptanId: null, gemiciId: null, fazBaslangic: null };
      veri.ekipler.push(ekip);
    }
    if (p.unvan === "Kaptan") ekip.kaptanId = p.id;
    else ekip.gemiciId = p.id;
  }

  for (const dongu of paket.ozet.donguler ?? []) {
    const p = veri.personel.find((kisi) => normalizeName(kisi.ad) === normalizeName(esleme[dongu.ad] || dongu.ad));
    if (!p) continue;
    p.donguTipi = dongu.vardiya === "8-5" ? "sekiz_bes" : "dongulu";
    p.donguBaslangic = dongu.baslangic;
    p.baslangicMesaisi = dongu.vardiya;
    p.unvan = dongu.unvan;
    p.unvanBelirsiz = false;
  }

  for (const izin of paket.ozet.izinler ?? []) {
    const hedef = esleme[izin.ad] || izin.ad;
    const p = veri.personel.find((kisi) => normalizeName(kisi.ad) === normalizeName(hedef)) ?? kisiBulVeyaEkle(izin.ad, "izinci", undefined);
    const varMi = veri.izinler.some((i) => i.personelId === p.id && i.baslangic === izin.baslangic && i.bitis === izin.bitis);
    if (varMi) continue;
    const gunler: string[] = [];
    for (let gun = izin.baslangic; gun <= izin.bitis; gun = addDaysSafe(gun, 1)) gunler.push(gun);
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

  for (const kayit of paket.ozet.gunlukler) {
    const p = kisiBulVeyaEkle(kayit.ad, "izinci", undefined);
    veri.gunlukKayitlar = veri.gunlukKayitlar.filter((k) => !(k.personelId === p.id && k.tarih === kayit.tarih));
    veri.gunlukKayitlar.push({ id: kimlik(), personelId: p.id, tarih: kayit.tarih, metin: kayit.metin });
  }

  for (const ceza of paket.ozet.cezalar) {
    const p = kisiBulVeyaEkle(ceza.ad, "izinci", undefined);
    const varMi = veri.cezalar.some(
      (c) => c.personelId === p.id && c.baslangic === ceza.baslangic && c.bitis === ceza.bitis && c.aciklama === "Excel",
    );
    if (varMi) continue;
    veri.cezalar.push({
      id: kimlik(),
      personelId: p.id,
      baslangic: ceza.baslangic,
      bitis: ceza.bitis,
      aciklama: "Excel",
    });
  }

  for (const kisi of veri.personel) {
    if (kisi.baslangicMesaisi) continue;
    const kayitlar = veri.gunlukKayitlar.filter((k) => k.personelId === kisi.id);
    const dongu = donguNotlardan(kayitlar);
    if (dongu) {
      kisi.donguTipi = "dongulu";
      kisi.donguBaslangic = dongu.baslangic;
      kisi.baslangicMesaisi = dongu.etiket;
      continue;
    }
    const sekizBes = kayitlar.filter((k) => /8\s*[-/]\s*[568]/.test(k.metin.toLocaleUpperCase("tr-TR")));
    const dongulu = kayitlar.filter((k) => /GÜNDÜZ|GUNDUZ|GECE|ÇIKIŞ|CIKIS/.test(k.metin.toLocaleUpperCase("tr-TR")));
    const hafta = kayitlar
      .filter((k) => /HAFTA İZN|HAFTA IZN/.test(k.metin.toLocaleUpperCase("tr-TR")))
      .map((k) => k.tarih)
      .sort();
    if (sekizBes.length >= 4 && dongulu.length === 0 && hafta[0]) {
      kisi.donguTipi = "sekiz_bes";
      kisi.baslangicMesaisi = "HAFTA İZNİ";
      kisi.donguBaslangic = hafta[0];
    }
  }

  const excelAdlari = new Map<string, string[]>();
  for (const kisi of [...paket.ozet.izinciler, ...paket.ozet.sabitler]) {
    const hedef = normalizeName(esleme[kisi.ad] || kisi.ad);
    const liste = excelAdlari.get(hedef) ?? [];
    liste.push(kisi.ad);
    excelAdlari.set(hedef, liste);
  }

  const gorulen = new Map<string, { tarih: string; vardiya: "SABAH" | "GECE" }[]>();
  for (const faz of paket.ozet.fazlar) {
    const gemi = veri.gemiler.find((g) => foldName(g.ad).replace(/\s+/g, "") === foldName(faz.gemiAd).replace(/\s+/g, ""));
    if (!gemi) continue;
    for (const ekip of veri.ekipler.filter((e) => e.gemiId === gemi.id)) {
      const uyeler = [ekip.kaptanId, ekip.gemiciId]
        .map((id) => veri.personel.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      if (!uyeler.length) continue;
      const adaylar = uyeler.flatMap((uye) => [uye.ad, ...(excelAdlari.get(normalizeName(uye.ad)) ?? [])]);
      const tumAdlar = [
        ...veri.personel.map((p) => p.ad),
        ...paket.ozet.izinciler.map((k) => k.ad),
        ...paket.ozet.sabitler.map((k) => k.ad),
      ];
      const eslesir = faz.adlar.some((hucre) =>
        adaylar.some((ad) => hucreAdiEslesir(hucre, ad, tumAdlar) || foldName(hucre).replace(/\s+/g, "") === foldName(ad).replace(/\s+/g, "")),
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

  gecersizAtamalariSil(veri);
  await planKaydet(oturum, veri, "Excel yüklendi");
  await onizlemeSil(oturum, anahtar);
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
