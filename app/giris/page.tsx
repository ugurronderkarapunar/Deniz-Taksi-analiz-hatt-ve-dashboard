import { girisYap } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { demoAktif } from "@/lib/data/demo-store";
import { oturumAl } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function GirisPage({ searchParams }: { searchParams: Promise<{ hata?: string }> }) {
  const oturum = await oturumAl();
  if (oturum) redirect("/");
  const demo = demoAktif();
  const { hata } = await searchParams;

  async function action(formData: FormData) {
    "use server";
    await girisYap(formData);
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold text-teal-950">Gemi personel planlama</h1>
      <p className="mt-2 text-sm text-slate-600">Devam etmek için giriş yapın. Herkese açık kayıt kapalıdır.</p>
      <form action={action} className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm">
          E-posta
          <input name="eposta" type="email" required className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3" />
        </label>
        <label className="block text-sm">
          Şifre
          <input name="sifre" type="password" required className="mt-1 h-11 w-full rounded-md border border-slate-300 px-3" />
        </label>
        <Button type="submit" className="w-full">Giriş yap</Button>
        {hata && <p className="text-sm text-red-700">{hata}</p>}
      </form>
      {demo && (
        <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-medium">Deneme girişi (gerçek veri yok)</p>
          <p>Planlayıcı: planlayici@ornek.local / Planlama123!</p>
          <p>İzleyici: izleyici@ornek.local / Izleme123!</p>
        </div>
      )}
    </div>
  );
}
