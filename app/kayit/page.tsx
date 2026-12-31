import { Shell } from "@/components/shell";
import { zorunluOturum } from "@/lib/auth/guard";
import { planYukle } from "@/lib/data/repo";
import { ayMesaisi, mesaiToplam } from "@/lib/planning/overtime";

export default async function KayitPage({ searchParams }: { searchParams: Promise<{ ay?: string }> }) {
  const oturum = await zorunluOturum();
  const { ay = "2026-03" } = await searchParams;
  const veri = await planYukle();
  return (
    <Shell oturum={oturum}>
      <h1 className="text-xl font-semibold">Kayıt ve mesai</h1>
      <p className="mt-1 text-sm text-slate-600">Toplam mesai ay başında sıfırlanmaz. Bu ay ayrı gösterilir.</p>
      <form className="mt-3">
        <input type="month" name="ay" defaultValue={ay} className="h-10 rounded border px-2" />
        <button className="ml-2 h-10 rounded border bg-white px-3 text-sm" type="submit">Göster</button>
      </form>
      <div className="mt-4 overflow-x-auto rounded-xl border bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="px-3 py-2">Ad</th>
              <th className="px-3 py-2">Bu ay</th>
              <th className="px-3 py-2">Devreden toplam</th>
            </tr>
          </thead>
          <tbody>
            {veri.personel.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-3 py-2">{p.ad}</td>
                <td className="px-3 py-2">{ayMesaisi(p, veri.atamalar, veri.nobetler, veri.ayarlar, ay)}</td>
                <td className="px-3 py-2">{mesaiToplam(p, veri.atamalar, veri.nobetler, veri.ayarlar)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
