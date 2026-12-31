import { IzinForm } from "@/components/izin-form";
import { Shell } from "@/components/shell";
import { zorunluOturum } from "@/lib/auth/guard";
import { planYukle } from "@/lib/data/repo";

export default async function IzinlerPage() {
  const oturum = await zorunluOturum();
  const veri = await planYukle();
  return (
    <Shell oturum={oturum}>
      <h1 className="mb-3 text-xl font-semibold">İzinler</h1>
      <IzinForm personel={veri.personel} izinler={veri.izinler} yazabilir={oturum.rol === "planlayici"} />
    </Shell>
  );
}
