export type GemiTipi = "DOLMUŞ" | "DENİZ TAKSİ";
export type Unvan = "Kaptan" | "Gemici";
export type Kadro = "sabit" | "izinci";
export type DonguTipi = "dongulu" | "sekiz_bes";
export type Vardiya = "SABAH" | "GECE";
export type Rol = "planlayici" | "izleyici";

export type DonguEtiket =
  | "1.GÜNDÜZ"
  | "2.GÜNDÜZ"
  | "1.GECE"
  | "2.GECE"
  | "VARDİYA ÇIKIŞI"
  | "HAFTA İZNİ"
  | "8-5";

export interface Gemi {
  id: string;
  ad: string;
  tip: GemiTipi;
  tekSabitEkip: boolean;
}

export interface Ekip {
  id: string;
  gemiId: string;
  grupNo: number;
  kaptanId: string | null;
  gemiciId: string | null;
  /** Bu tarihte grup 1. gündüzdedir. Boşsa faz bilinmiyor. */
  fazBaslangic: string | null;
}

export interface Personel {
  id: string;
  ad: string;
  unvan: Unvan;
  /** Dosyada ünvan yoksa ve çizelgeden çıkarılamadıysa atama yapılmaz. */
  unvanBelirsiz?: boolean;
  /** Özel durumu olan kişi öneri ve Kumkapı listesine otomatik alınmaz. */
  ozelDurum?: boolean;
  kadro: Kadro;
  donguTipi: DonguTipi | null;
  donguBaslangic: string | null;
  baslangicMesaisi: DonguEtiket | null;
  baslangicMesaiSaat: number;
}

export interface GunlukKayit {
  id: string;
  personelId: string;
  tarih: string;
  metin: string;
}

export interface Izin {
  id: string;
  personelId: string;
  baslangic: string;
  bitis: string;
  tur: string;
  yazilanGunler: string[];
  yerineGunler: string[];
}

export interface Ceza {
  id: string;
  personelId: string;
  baslangic: string;
  bitis: string | null;
  aciklama: string;
}

export interface Atama {
  id: string;
  tarih: string;
  gemiId: string;
  vardiya: Vardiya;
  gorev: Unvan;
  gidenId: string;
  kiminYerineId: string | null;
  neden: string;
  elle: boolean;
}

export interface Nobet {
  id: string;
  tarih: string;
  yer: "KUMKAPI" | "TERSANE" | "SABAH";
  personelId: string;
  elle: boolean;
}

export interface Ayarlar {
  gemiGorevSaat: number;
  nobetSaat: number;
  kumkapiAksam: number;
  tersaneAksam: number;
}

export interface Tatil {
  id: string;
  tarih: string;
  ad: string;
}

export interface PlanVerisi {
  gemiler: Gemi[];
  ekipler: Ekip[];
  personel: Personel[];
  gunlukKayitlar: GunlukKayit[];
  izinler: Izin[];
  cezalar: Ceza[];
  atamalar: Atama[];
  nobetler: Nobet[];
  ayarlar: Ayarlar;
  tatiller: Tatil[];
  /** Supabase kaydında eşzamanlı yazmayı yakalamak için. Demo kipinde yok. */
  surum?: number;
}

export const VARSAYILAN_AYARLAR: Ayarlar = {
  gemiGorevSaat: 3,
  nobetSaat: 3,
  kumkapiAksam: 4,
  tersaneAksam: 0,
};

export type IzinSecimi =
  | "yalniz_1_gunduz"
  | "yalniz_2_gunduz"
  | "gunduz_1_ve_2"
  | "gunduz1_gece2"
  | "yalniz_1_gece"
  | "gece_1_ve_2"
  | "yalniz_2_gece"
  | "aralik";
