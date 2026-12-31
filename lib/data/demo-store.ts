import { ornekVeri } from "./seed";
import type { PlanVerisi, Rol } from "@/lib/planning/types";

export interface DemoKullanici {
  id: string;
  eposta: string;
  sifre: string;
  rol: Rol;
}

interface DemoDurum {
  veri: PlanVerisi;
  denetim: { id: string; eposta: string; islem: string; zaman: string }[];
  geri: { aciklama: string; veri: PlanVerisi }[];
}

const globalStore = globalThis as typeof globalThis & { __planlamaDemo?: DemoDurum };

export const DEMO_KULLANICILAR: DemoKullanici[] = [
  { id: "demo-plan", eposta: "planlayici@ornek.local", sifre: "Planlama123!", rol: "planlayici" },
  { id: "demo-izle", eposta: "izleyici@ornek.local", sifre: "Izleme123!", rol: "izleyici" },
];

export function demoAktif(): boolean {
  if (process.env.PLANLAMA_DEMO === "1") return true;
  // Supabase anahtarı yoksa uydurma örnek veri kullanılır. Canlı kayıt için anahtarlar gerekir.
  return !process.env.NEXT_PUBLIC_SUPABASE_URL;
}

function durum(): DemoDurum {
  if (!globalStore.__planlamaDemo) {
    globalStore.__planlamaDemo = { veri: ornekVeri(), denetim: [], geri: [] };
  }
  return globalStore.__planlamaDemo;
}

export function demoVeri(): PlanVerisi {
  return structuredClone(durum().veri);
}

export function demoKaydet(veri: PlanVerisi, eposta: string, islem: string) {
  const d = durum();
  d.geri.unshift({ aciklama: islem, veri: structuredClone(d.veri) });
  d.geri = d.geri.slice(0, 20);
  d.veri = structuredClone(veri);
  d.denetim.unshift({ id: crypto.randomUUID(), eposta, islem, zaman: new Date().toISOString() });
}

export function demoGeriAl(eposta: string): boolean {
  const d = durum();
  const onceki = d.geri.shift();
  if (!onceki) return false;
  d.veri = onceki.veri;
  d.denetim.unshift({ id: crypto.randomUUID(), eposta, islem: `Geri alındı: ${onceki.aciklama}`, zaman: new Date().toISOString() });
  return true;
}

export function demoDenetim() {
  return durum().denetim.slice(0, 50);
}

export function demoGiris(eposta: string, sifre: string): DemoKullanici | null {
  return DEMO_KULLANICILAR.find((k) => k.eposta === eposta && k.sifre === sifre) ?? null;
}
