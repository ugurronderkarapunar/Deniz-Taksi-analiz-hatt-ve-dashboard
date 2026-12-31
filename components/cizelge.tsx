"use client";

import { useMemo, useState } from "react";
import { elleAta, otomatikDoldurHafta } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { oneriler } from "@/lib/planning/assign";
import { formatTR, weekDays } from "@/lib/planning/dates";
import { gunBosluklari } from "@/lib/planning/gaps";
import { sabitGorevli } from "@/lib/planning/gaps";
import type { PlanVerisi, Unvan, Vardiya } from "@/lib/planning/types";

export function Cizelge({ veri, hafta, yazabilir }: { veri: PlanVerisi; hafta: string; yazabilir: boolean }) {
  const gunler = weekDays(hafta);
  const [secili, setSecili] = useState<string | null>(null);

  const bosluklar = useMemo(() => gunler.flatMap((g) => gunBosluklari(veri, g)), [veri, gunler]);

  function hucre(gemiId: string, tarih: string, vardiya: Vardiya, gorev: Unvan) {
    const atama = veri.atamalar.find((a) => a.gemiId === gemiId && a.tarih === tarih && a.vardiya === vardiya && a.gorev === gorev);
    const bosluk = bosluklar.find((b) => b.gemiId === gemiId && b.tarih === tarih && b.vardiya === vardiya && b.gorev === gorev);
    const sabit = sabitGorevli(veri, gemiId, tarih, vardiya, gorev);
    const key = `${gemiId}|${tarih}|${vardiya}|${gorev}`;
    if (atama) {
      const giden = veri.personel.find((p) => p.id === atama.gidenId);
      const yerine = veri.personel.find((p) => p.id === atama.kiminYerineId);
      return (
        <button type="button" onClick={() => setSecili(key)} className="w-full rounded bg-teal-50 px-1 py-1 text-left text-xs">
          <span className="font-medium">{giden?.ad}</span>
          {yerine && <span className="block text-slate-500">{yerine.ad} yerine</span>}
          {atama.elle && <span className="block text-teal-800">elle</span>}
        </button>
      );
    }
    if (bosluk) {
      return (
        <button type="button" onClick={() => setSecili(key)} className="w-full rounded bg-red-100 px-1 py-1 text-left text-xs text-red-800">
          Boşluk
          <span className="block">{bosluk.neden}</span>
        </button>
      );
    }
    return <div className="px-1 py-1 text-xs text-slate-700">{sabit?.ad ?? "—"}</div>;
  }

  const seciliBosluk = secili
    ? (() => {
        const [gemiId, tarih, vardiya, gorev] = secili.split("|");
        return bosluklar.find((b) => b.gemiId === gemiId && b.tarih === tarih && b.vardiya === vardiya && b.gorev === gorev);
      })()
    : null;

  const liste = seciliBosluk ? oneriler(veri, seciliBosluk) : [];

  function whatsapp(): string {
    const satirlar = [`Haftalık çizelge ${formatTR(hafta)}`];
    for (const gemi of veri.gemiler) {
      satirlar.push(`\n${gemi.ad}`);
      for (const tarih of gunler) {
        const parca = (["SABAH", "GECE"] as Vardiya[]).flatMap((v) =>
          (["Kaptan", "Gemici"] as Unvan[]).map((gorev) => {
            const atama = veri.atamalar.find((a) => a.gemiId === gemi.id && a.tarih === tarih && a.vardiya === v && a.gorev === gorev);
            const sabit = sabitGorevli(veri, gemi.id, tarih, v, gorev);
            const ad = veri.personel.find((p) => p.id === atama?.gidenId)?.ad ?? sabit?.ad ?? "BOŞ";
            return `${v} ${gorev}: ${ad}`;
          }),
        );
        satirlar.push(`${formatTR(tarih)} ${parca.join(" | ")}`);
      }
    }
    return satirlar.join("\n");
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        {yazabilir && (
          <Button type="button" onClick={() => otomatikDoldurHafta(hafta)}>Otomatik doldur</Button>
        )}
        <Button type="button" variant="outline" onClick={() => window.print()}>Yazdır</Button>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(whatsapp());
          }}
        >
          WhatsApp metnini kopyala
        </Button>
        <a className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm" href={`/api/indir?hafta=${hafta}&bicim=csv`}>CSV</a>
        <a className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm" href={`/api/indir?hafta=${hafta}&bicim=xlsx`}>Excel</a>
      </div>

      {veri.gemiler.map((gemi) => (
        <section key={gemi.id} className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <h2 className="border-b px-3 py-2 font-medium">{gemi.ad} <span className="text-xs text-slate-500">{gemi.tip}</span></h2>
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="px-2 py-2">Görev</th>
                {gunler.map((g) => <th key={g} className="px-2 py-2">{formatTR(g)}</th>)}
              </tr>
            </thead>
            <tbody>
              {(["SABAH", "GECE"] as Vardiya[]).flatMap((vardiya) =>
                (["Kaptan", "Gemici"] as Unvan[]).map((gorev) => (
                  <tr key={`${vardiya}-${gorev}`} className="border-t">
                    <td className="whitespace-nowrap px-2 py-1 text-xs">{vardiya} {gorev}</td>
                    {gunler.map((tarih) => (
                      <td key={tarih} className="min-w-28 px-1 py-1 align-top">{hucre(gemi.id, tarih, vardiya, gorev)}</td>
                    ))}
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </section>
      ))}

      {seciliBosluk && (
        <aside className="rounded-xl border border-slate-200 bg-white p-3">
          <h3 className="font-medium">Öneriler · {seciliBosluk.gemiAd} · {formatTR(seciliBosluk.tarih)} · {seciliBosluk.vardiya} {seciliBosluk.gorev}</h3>
          <ul className="mt-2 space-y-2">
            {liste.filter((o) => o.uygun).slice(0, 3).map((o) => (
              <li key={o.kisi.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{o.kisi.ad} · mesai {o.mesai}</span>
                {yazabilir && (
                  <Button
                    size="sm"
                    type="button"
                    onClick={() =>
                      elleAta({
                        tarih: seciliBosluk.tarih,
                        gemiId: seciliBosluk.gemiId,
                        vardiya: seciliBosluk.vardiya,
                        gorev: seciliBosluk.gorev,
                        gidenId: o.kisi.id,
                        kiminYerineId: seciliBosluk.kiminYerineId,
                        neden: seciliBosluk.neden,
                      })
                    }
                  >
                    Yaz
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <details className="mt-3 text-sm">
            <summary>Uygun olmayanlar</summary>
            <ul className="mt-2 space-y-1 text-slate-600">
              {liste.filter((o) => !o.uygun).map((o) => (
                <li key={o.kisi.id}>{o.kisi.ad} — {o.neden}</li>
              ))}
            </ul>
          </details>
        </aside>
      )}
    </div>
  );
}
