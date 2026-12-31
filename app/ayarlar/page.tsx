import { ayarKaydet, gemiTekEkip, tatilEkle } from "@/app/actions";
import { ExcelYukle } from "@/components/excel-yukle";
import { Button } from "@/components/ui/button";
import { Shell } from "@/components/shell";
import { zorunluOturum } from "@/lib/auth/guard";
import { denetimListesi, planYukle } from "@/lib/data/repo";

export default async function AyarlarPage() {
  const oturum = await zorunluOturum();
  const veri = await planYukle();
  const denetim = await denetimListesi();
  const yazabilir = oturum.rol === "planlayici";

  return (
    <Shell oturum={oturum}>
      <h1 className="text-xl font-semibold">Ayarlar, tatiller, Excel</h1>
      <form action={ayarKaydet} className="mt-3 grid gap-2 rounded-xl border bg-white p-3 md:grid-cols-2">
        <label className="text-sm">Gemi görevi saati<input name="gemiGorevSaat" type="number" defaultValue={veri.ayarlar.gemiGorevSaat} disabled={!yazabilir} className="mt-1 h-10 w-full rounded border px-2" /></label>
        <label className="text-sm">Nöbet saati<input name="nobetSaat" type="number" defaultValue={veri.ayarlar.nobetSaat} disabled={!yazabilir} className="mt-1 h-10 w-full rounded border px-2" /></label>
        <label className="text-sm">Kumkapı akşam kişi<input name="kumkapiAksam" type="number" defaultValue={veri.ayarlar.kumkapiAksam} disabled={!yazabilir} className="mt-1 h-10 w-full rounded border px-2" /></label>
        <label className="text-sm">Tersane akşam kişi<input name="tersaneAksam" type="number" defaultValue={veri.ayarlar.tersaneAksam} disabled={!yazabilir} className="mt-1 h-10 w-full rounded border px-2" /></label>
        {yazabilir && <Button type="submit">Ayarları kaydet</Button>}
      </form>

      <section className="mt-4 rounded-xl border bg-white p-3">
        <h2 className="font-medium">Tek sabit ekip</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {veri.gemiler.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-2">
              <span>{g.ad} · {g.tekSabitEkip ? "tek ekip, gece izinci" : "3 grup"}</span>
              {yazabilir && (
                <form action={gemiTekEkip.bind(null, g.id, !g.tekSabitEkip)}>
                  <Button size="sm" variant="outline" type="submit">Değiştir</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-xl border bg-white p-3">
        <h2 className="font-medium">Resmi tatiller</h2>
        {yazabilir && (
          <form action={tatilEkle} className="mt-2 flex flex-wrap gap-2">
            <input type="date" name="tarih" required className="h-10 rounded border px-2" />
            <input name="ad" placeholder="Tatil adı" required className="h-10 rounded border px-2" />
            <Button type="submit">Ekle</Button>
          </form>
        )}
        <ul className="mt-2 text-sm">
          {veri.tatiller.map((t) => <li key={t.id}>{t.tarih} · {t.ad}</li>)}
        </ul>
      </section>

      <div className="mt-4">
        <ExcelYukle yazabilir={yazabilir} />
      </div>

      <section className="mt-4 rounded-xl border bg-white p-3">
        <h2 className="font-medium">Denetim kaydı</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {denetim.map((d) => <li key={d.id}>{d.zaman} · {d.eposta} · {d.islem}</li>)}
          {denetim.length === 0 && <li>Henüz kayıt yok.</li>}
        </ul>
      </section>
    </Shell>
  );
}
