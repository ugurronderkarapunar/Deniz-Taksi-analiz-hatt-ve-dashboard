import { PersonelPanel } from "@/components/personel-panel";
import { Shell } from "@/components/shell";
import { zorunluOturum } from "@/lib/auth/guard";
import { planYukle } from "@/lib/data/repo";

export default async function PersonelPage() {
  const oturum = await zorunluOturum();
  const veri = await planYukle();
  return (
    <Shell oturum={oturum}>
      <h1 className="mb-3 text-xl font-semibold">Personel, ekipler, cezalar</h1>
      <PersonelPanel personel={veri.personel} ekipler={veri.ekipler} gemiler={veri.gemiler} cezalar={veri.cezalar} yazabilir={oturum.rol === "planlayici"} />
    </Shell>
  );
}
