import type { Ayarlar, Atama, Nobet, Personel } from "./types";

export function mesaiToplam(
  kisi: Personel,
  atamalar: Atama[],
  nobetler: Nobet[],
  ayarlar: Ayarlar,
  kadarTarih?: string,
): number {
  const gorev = atamalar.filter((a) => a.gidenId === kisi.id && (!kadarTarih || a.tarih <= kadarTarih)).length;
  const nobet = nobetler.filter((n) => n.personelId === kisi.id && (!kadarTarih || n.tarih <= kadarTarih)).length;
  return kisi.baslangicMesaiSaat + gorev * ayarlar.gemiGorevSaat + nobet * ayarlar.nobetSaat;
}

export function ayMesaisi(
  kisi: Personel,
  atamalar: Atama[],
  nobetler: Nobet[],
  ayarlar: Ayarlar,
  ay: string,
): number {
  const gorev = atamalar.filter((a) => a.gidenId === kisi.id && a.tarih.startsWith(ay)).length;
  const nobet = nobetler.filter((n) => n.personelId === kisi.id && n.tarih.startsWith(ay)).length;
  return gorev * ayarlar.gemiGorevSaat + nobet * ayarlar.nobetSaat;
}
