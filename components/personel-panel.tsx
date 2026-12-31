"use client";

import { useState } from "react";
import { cezaEkle, cezaSil, gunlukKayitEkle, unvanGuncelle } from "@/app/actions";
import { Button } from "@/components/ui/button";
import type { Ceza, Ekip, Gemi, Personel } from "@/lib/planning/types";

export function PersonelPanel({
  personel,
  ekipler,
  gemiler,
  cezalar,
  yazabilir,
}: {
  personel: Personel[];
  ekipler: Ekip[];
  gemiler: Gemi[];
  cezalar: Ceza[];
  yazabilir: boolean;
}) {
  const ad = (id: string | null) => personel.find((p) => p.id === id)?.ad ?? "—";
  const gemiAd = (id: string) => gemiler.find((g) => g.id === id)?.ad ?? id;
  const [unvanHatasi, setUnvanHatasi] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {unvanHatasi && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{unvanHatasi}</p>}
      <section className="overflow-x-auto rounded-xl border bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="px-3 py-2">Ad</th>
              <th className="px-3 py-2">Ünvan</th>
              <th className="px-3 py-2">Kadro</th>
              <th className="px-3 py-2">Döngü</th>
            </tr>
          </thead>
          <tbody>
            {personel.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-3 py-2">{p.ad}</td>
                <td className="px-3 py-2">
                  {yazabilir && p.kadro === "izinci" ? (
                    <select
                      key={`${p.id}-${p.unvanBelirsiz ? "bos" : p.unvan}`}
                      className="h-9 rounded border px-2"
                      value={p.unvanBelirsiz ? "" : p.unvan}
                      onChange={(e) => {
                        const deger = e.target.value;
                        if (deger !== "Kaptan" && deger !== "Gemici") return;
                        setUnvanHatasi(null);
                        void unvanGuncelle(p.id, deger).catch((hata: unknown) => {
                          setUnvanHatasi(hata instanceof Error ? hata.message : "Ünvan kaydedilemedi");
                        });
                      }}
                    >
                      {p.unvanBelirsiz && <option value="">Ünvan seçin</option>}
                      <option value="Kaptan">Kaptan</option>
                      <option value="Gemici">Gemici</option>
                    </select>
                  ) : p.unvanBelirsiz ? "Ünvan seçilmedi" : p.unvan}
                </td>
                <td className="px-3 py-2">{p.kadro === "sabit" ? "Sabitçi" : "İzinci"}</td>
                <td className="px-3 py-2">{p.donguTipi === "sekiz_bes" ? "8-5" : p.donguTipi === "dongulu" ? "Döngülü" : "Bilinmiyor"} · {p.baslangicMesaisi ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="rounded-xl border bg-white p-3">
        <h2 className="font-medium">Ekipler</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {ekipler.map((e) => (
            <li key={e.id}>{gemiAd(e.gemiId)} · grup {e.grupNo} · {ad(e.kaptanId)} / {ad(e.gemiciId)}</li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl border bg-white p-3">
        <h2 className="font-medium">Cezalar</h2>
        {yazabilir && (
          <form
            className="mt-2 grid gap-2 md:grid-cols-4"
            action={async (fd) => {
              await cezaEkle({
                personelId: String(fd.get("personelId")),
                baslangic: String(fd.get("baslangic")),
                bitis: String(fd.get("bitis") || "") || null,
                aciklama: String(fd.get("aciklama") || ""),
              });
            }}
          >
            <select name="personelId" className="h-10 rounded border px-2">
              {personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
            </select>
            <input type="date" name="baslangic" required className="h-10 rounded border px-2" />
            <input type="date" name="bitis" className="h-10 rounded border px-2" />
            <input name="aciklama" placeholder="Açıklama" className="h-10 rounded border px-2" />
            <Button type="submit">Ceza ekle</Button>
          </form>
        )}
        <ul className="mt-2 space-y-1 text-sm">
          {cezalar.map((c) => (
            <li key={c.id} className="flex justify-between gap-2">
              <span>{ad(c.personelId)} · {c.baslangic} – {c.bitis ?? "süresiz"}</span>
              {yazabilir && <Button size="sm" variant="outline" type="button" onClick={() => cezaSil(c.id)}>Sil</Button>}
            </li>
          ))}
        </ul>
      </section>
      {yazabilir && (
        <section className="rounded-xl border bg-white p-3">
          <h2 className="font-medium">Günlük kayıt</h2>
          <p className="text-xs text-slate-500">Elle yazılan kayıt, döngü hesabının önüne geçer.</p>
          <form
            className="mt-2 grid gap-2 md:grid-cols-4"
            action={async (fd) => {
              await gunlukKayitEkle(String(fd.get("personelId")), String(fd.get("tarih")), String(fd.get("metin")));
            }}
          >
            <select name="personelId" className="h-10 rounded border px-2">
              {personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
            </select>
            <input type="date" name="tarih" required className="h-10 rounded border px-2" />
            <input name="metin" placeholder="Örn. İZİN veya 1.GECE" className="h-10 rounded border px-2" />
            <Button type="submit">Kaydet</Button>
          </form>
        </section>
      )}
    </div>
  );
}
