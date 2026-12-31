import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { oturumAl } from "@/lib/auth/session";
import { planYukle } from "@/lib/data/repo";
import { weekDays } from "@/lib/planning/dates";
import { sabitGorevli } from "@/lib/planning/gaps";

export async function GET(req: NextRequest) {
  const oturum = await oturumAl();
  if (!oturum) return NextResponse.json({ hata: "Giriş gerekli" }, { status: 401 });
  const hafta = req.nextUrl.searchParams.get("hafta") ?? "2026-03-02";
  const bicim = req.nextUrl.searchParams.get("bicim") ?? "csv";
  const veri = await planYukle();
  const gunler = weekDays(hafta);
  const rows: string[][] = [["Gemi", "Tarih", "Vardiya", "Görev", "Kişi", "Yerine"]];
  for (const gemi of veri.gemiler) {
    for (const tarih of gunler) {
      for (const vardiya of ["SABAH", "GECE"] as const) {
        for (const gorev of ["Kaptan", "Gemici"] as const) {
          const atama = veri.atamalar.find((a) => a.gemiId === gemi.id && a.tarih === tarih && a.vardiya === vardiya && a.gorev === gorev);
          const sabit = sabitGorevli(veri, gemi.id, tarih, vardiya, gorev);
          const kisi = veri.personel.find((p) => p.id === atama?.gidenId)?.ad ?? sabit?.ad ?? "";
          const yerine = veri.personel.find((p) => p.id === atama?.kiminYerineId)?.ad ?? "";
          rows.push([gemi.ad, tarih, vardiya, gorev, kisi, yerine]);
        }
      }
    }
  }
  if (bicim === "xlsx") {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Cizelge");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": "attachment; filename=cizelge.xlsx",
      },
    });
  }
  const csv = rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(",")).join("\n");
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=cizelge.csv" },
  });
}
