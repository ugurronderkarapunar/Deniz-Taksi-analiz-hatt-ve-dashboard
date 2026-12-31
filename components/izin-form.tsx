"use client";

import { useState } from "react";
import { izinEkle, izinSil } from "@/app/actions";
import { Button } from "@/components/ui/button";
import type { Izin, IzinSecimi, Personel } from "@/lib/planning/types";

const SECENEKLER: { id: IzinSecimi; ad: string }[] = [
  { id: "yalniz_1_gunduz", ad: "Yalnız 1. gündüz" },
  { id: "yalniz_2_gunduz", ad: "Yalnız 2. gündüz" },
  { id: "gunduz_1_ve_2", ad: "1. ve 2. gündüz" },
  { id: "gunduz1_gece2", ad: "1. gündüzden 2. geceye" },
  { id: "yalniz_1_gece", ad: "Yalnız 1. gece" },
  { id: "gece_1_ve_2", ad: "1. ve 2. gece" },
  { id: "yalniz_2_gece", ad: "Yalnız 2. gece" },
  { id: "aralik", ad: "Tarih aralığı" },
];

export function IzinForm({ personel, izinler, yazabilir }: { personel: Personel[]; izinler: Izin[]; yazabilir: boolean }) {
  const [hata, setHata] = useState<string | null>(null);
  const ad = (id: string) => personel.find((p) => p.id === id)?.ad ?? id;

  return (
    <div className="space-y-4">
      {yazabilir && (
        <form
          className="grid gap-2 rounded-xl border bg-white p-3 md:grid-cols-2"
          action={async (fd) => {
            setHata(null);
            try {
              await izinEkle({
                personelId: String(fd.get("personelId")),
                secim: String(fd.get("secim")) as IzinSecimi,
                baslangic: String(fd.get("baslangic")),
                bitis: String(fd.get("bitis") || "") || null,
              });
            } catch (e) {
              setHata(e instanceof Error ? e.message : "İzin yazılamadı");
            }
          }}
        >
          <select name="personelId" className="h-10 rounded border px-2">
            {personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
          </select>
          <select name="secim" className="h-10 rounded border px-2">
            {SECENEKLER.map((s) => <option key={s.id} value={s.id}>{s.ad}</option>)}
          </select>
          <input type="date" name="baslangic" required className="h-10 rounded border px-2" />
          <input type="date" name="bitis" className="h-10 rounded border px-2" />
          <Button type="submit">İzin yaz</Button>
          {hata && <p className="text-sm text-red-700">{hata}</p>}
        </form>
      )}
      <ul className="space-y-2">
        {izinler.map((izin) => (
          <li key={izin.id} className="flex items-center justify-between rounded-lg border bg-white px-3 py-2 text-sm">
            <span>{ad(izin.personelId)} · {izin.baslangic} – {izin.bitis} · yerine {izin.yerineGunler.length} gün</span>
            {yazabilir && (
              <Button size="sm" variant="outline" type="button" onClick={() => izinSil(izin.id)}>Sil</Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
