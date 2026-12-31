import Link from "next/link";
import { cikisYap, geriAl } from "@/app/actions";
import { Button } from "@/components/ui/button";
import type { Oturum } from "@/lib/auth/session";

const LINKLER = [
  ["/", "Haftalık çizelge"],
  ["/nobet", "Nöbet ve 8-5"],
  ["/izinler", "İzinler"],
  ["/kayit", "Kayıt ve mesai"],
  ["/personel", "Personel"],
  ["/ayarlar", "Ayarlar"],
] as const;

export function Shell({ oturum, children }: { oturum: Oturum; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-lg font-semibold text-teal-900">Gemi personel planlama</p>
            <p className="text-xs text-slate-500">
              {oturum.eposta} · {oturum.rol === "planlayici" ? "Planlayıcı" : "İzleyici"}
              {oturum.demo ? " · deneme verisi" : ""}
            </p>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            {oturum.rol === "planlayici" && (
              <form action={geriAl}>
                <Button type="submit" variant="outline" size="sm">Geri al</Button>
              </form>
            )}
            <form action={cikisYap}>
              <Button type="submit" variant="ghost" size="sm">Çıkış</Button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 pb-2">
          {LINKLER.map(([href, label]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-teal-50">
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-3 py-4">{children}</main>
    </div>
  );
}
