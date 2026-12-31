import Link from "next/link";
import { Cizelge } from "@/components/cizelge";
import { Shell } from "@/components/shell";
import { zorunluOturum } from "@/lib/auth/guard";
import { planYukle } from "@/lib/data/repo";
import { addDays, mondayOf } from "@/lib/planning/dates";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ hafta?: string }> }) {
  const oturum = await zorunluOturum();
  const params = await searchParams;
  const hafta = mondayOf(params.hafta || "2026-03-02");
  const veri = await planYukle();
  return (
    <Shell oturum={oturum}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Haftalık çizelge</h1>
        <Link className="rounded border bg-white px-3 py-1 text-sm" href={`/?hafta=${addDays(hafta, -7)}`}>Önceki</Link>
        <Link className="rounded border bg-white px-3 py-1 text-sm" href={`/?hafta=${addDays(hafta, 7)}`}>Sonraki</Link>
      </div>
      <Cizelge veri={veri} hafta={hafta} yazabilir={oturum.rol === "planlayici"} />
    </Shell>
  );
}
