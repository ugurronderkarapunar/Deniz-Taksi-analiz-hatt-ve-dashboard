import { cookies } from "next/headers";
import { demoAktif, demoGiris } from "@/lib/data/demo-store";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { Rol } from "@/lib/planning/types";

export interface Oturum {
  id: string;
  eposta: string;
  rol: Rol;
  demo: boolean;
}

const DEMO_COOKIE = "planlama_demo_oturum";

export async function oturumAl(): Promise<Oturum | null> {
  if (demoAktif()) {
    const jar = await cookies();
    const raw = jar.get(DEMO_COOKIE)?.value;
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { eposta: string };
      const user = demoGiris(parsed.eposta, parsed.eposta.includes("izleyici") ? "Izleme123!" : "Planlama123!");
      if (!user) return null;
      return { id: user.id, eposta: user.eposta, rol: user.rol, demo: true };
    } catch {
      return null;
    }
  }

  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profil } = await supabase.from("profiller").select("rol, eposta").eq("id", data.user.id).maybeSingle();
  if (!profil || (profil.rol !== "planlayici" && profil.rol !== "izleyici")) return null;
  return { id: data.user.id, eposta: profil.eposta ?? data.user.email ?? "", rol: profil.rol, demo: false };
}

export async function demoOturumYaz(eposta: string) {
  const jar = await cookies();
  jar.set(DEMO_COOKIE, JSON.stringify({ eposta }), { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function demoOturumSil() {
  const jar = await cookies();
  jar.delete(DEMO_COOKIE);
}
