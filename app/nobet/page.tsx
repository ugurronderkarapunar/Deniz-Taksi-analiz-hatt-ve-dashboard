import { acilNobetEkle, nobetleriKur } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Shell } from "@/components/shell";
import { zorunluOturum } from "@/lib/auth/guard";
import { planYukle } from "@/lib/data/repo";
import { nobetVeSekizBes } from "@/lib/planning/duty";

export default async function NobetPage({ searchParams }: { searchParams: Promise<{ tarih?: string }> }) {
  const oturum = await zorunluOturum();
  const { tarih = "2026-03-02" } = await searchParams;
  const veri = await planYukle();
  const plan = nobetVeSekizBes(veri, tarih);
  const sabahNobet = veri.nobetler.filter((n) => n.tarih === tarih && n.yer === "SABAH");
  const kayitliAksam = veri.nobetler.filter((n) => n.tarih === tarih && n.yer !== "SABAH");
  const aksamNobet = kayitliAksam.length ? kayitliAksam : plan.nobetler.filter((n) => n.yer !== "SABAH");
  const gosterilenNobet = [...sabahNobet, ...aksamNobet];
  const yazabilir = oturum.rol === "planlayici";
  const ad = (id: string) => veri.personel.find((p) => p.id === id)?.ad ?? id;

  return (
    <Shell oturum={oturum}>
      <h1 className="text-xl font-semibold">Nöbet ve 8-5</h1>
      <p className="mt-1 text-sm text-slate-600">Sabah nöbeti yoktur. Acil durumda elle eklenir. Sabahları yalnız 8-5 çalışılır.</p>
      <form className="mt-3 flex gap-2">
        <input type="date" name="tarih" defaultValue={tarih} className="h-10 rounded border px-2" />
        <Button type="submit" variant="outline">Göster</Button>
      </form>
      {yazabilir && (
        <form action={nobetleriKur.bind(null, tarih)} className="mt-3">
          <Button type="submit">Akşam nöbetini kur</Button>
        </form>
      )}
      <section className="mt-4 rounded-xl border bg-white p-3">
        <h2 className="font-medium">Akşam nöbeti</h2>
        <p className="text-xs text-slate-500">Kumkapı hedefi {veri.ayarlar.kumkapiAksam} kişi. Gemiye yazılmamış uygun gececi yetmezse liste kısa kalır.</p>
        <ul className="mt-2 text-sm">
          {gosterilenNobet.map((n) => (
            <li key={n.id}>{n.yer} · {ad(n.personelId)}{n.elle ? " · elle" : ""}</li>
          ))}
          {gosterilenNobet.length === 0 && <li>Henüz nöbet yok.</li>}
        </ul>
      </section>
      <section className="mt-4 rounded-xl border bg-white p-3">
        <h2 className="font-medium">Kumkapı 8-5</h2>
        <ul className="mt-2 text-sm">
          {plan.sekizBes.map((s) => <li key={s.personelId}>{s.ad} — {s.neden}</li>)}
        </ul>
      </section>
      <section className="mt-4 rounded-xl border bg-white p-3">
        <h2 className="font-medium">İdari izin yazılacaklar</h2>
        <ul className="mt-2 text-sm">
          {plan.idariIzin.map((s) => <li key={s.personelId}>{s.ad}</li>)}
          {plan.idariIzin.length === 0 && <li>Bu gün resmi tatil değil veya liste boş.</li>}
        </ul>
      </section>
      {yazabilir && (
        <form
          className="mt-4 flex flex-wrap gap-2"
          action={async (fd) => {
            "use server";
            await acilNobetEkle(tarih, String(fd.get("personelId")));
          }}
        >
          <select name="personelId" className="h-10 rounded border px-2">
            {veri.personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
          </select>
          <Button type="submit" variant="outline">Acil sabah nöbeti ekle</Button>
        </form>
      )}
    </Shell>
  );
}
