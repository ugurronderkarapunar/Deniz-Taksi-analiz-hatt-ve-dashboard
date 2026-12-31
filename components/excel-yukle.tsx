"use client";

import { useState } from "react";
import { excelOnayla, excelOnizle } from "@/app/actions";
import { Button } from "@/components/ui/button";

export function ExcelYukle({ yazabilir }: { yazabilir: boolean }) {
  const [satirlar, setSatirlar] = useState<string[]>([]);
  const [anahtar, setAnahtar] = useState<string | null>(null);
  const [eslesmeler, setEslesmeler] = useState<{ excelAd: string; adaylar: string[] }[]>([]);
  const [secim, setSecim] = useState<Record<string, string>>({});
  const [hata, setHata] = useState<string | null>(null);

  if (!yazabilir) return <p className="text-sm text-slate-600">İzleyici Excel yükleyemez.</p>;

  return (
    <div className="space-y-3 rounded-xl border bg-white p-3">
      <h2 className="font-medium">Excel yükleme</h2>
      <p className="text-sm text-slate-600">Önce değişiklik özeti gösterilir. Onaylamadan kayıt yazılmaz.</p>
      <form
        className="flex flex-wrap gap-2"
        action={async (fd) => {
          setHata(null);
          try {
            const sonuc = await excelOnizle(fd);
            setSatirlar(sonuc.satirlar);
            setAnahtar(sonuc.anahtar);
            setEslesmeler(sonuc.eslesmeler);
          } catch (e) {
            setHata(e instanceof Error ? e.message : "Dosya okunamadı");
          }
        }}
      >
        <input type="file" name="dosya" accept=".xlsx,.xls" required />
        <Button type="submit" variant="outline">Özeti göster</Button>
      </form>
      {satirlar.length > 0 && (
        <ul className="list-disc pl-5 text-sm">
          {satirlar.map((s) => <li key={s}>{s}</li>)}
        </ul>
      )}
      {eslesmeler.map((e) => (
        <label key={e.excelAd} className="block text-sm">
          {e.excelAd} benzer ad
          <select
            className="ml-2 h-9 rounded border px-2"
            value={secim[e.excelAd] ?? ""}
            onChange={(ev) => setSecim({ ...secim, [e.excelAd]: ev.target.value })}
          >
            <option value="">Yeni kişi olarak ekle</option>
            {e.adaylar.map((ad) => <option key={ad} value={ad}>{ad}</option>)}
          </select>
        </label>
      ))}
      {anahtar && (
        <Button
          type="button"
          onClick={async () => {
            setHata(null);
            try {
              await excelOnayla(anahtar, secim);
            } catch (e) {
              setHata(e instanceof Error ? e.message : "Yükleme tamamlanamadı");
            }
          }}
        >
          Onayla ve yükle
        </Button>
      )}
      {hata && <p className="text-sm text-red-700">{hata}</p>}
    </div>
  );
}
