import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exceldenPlan } from "../lib/data/excel-aktar";
import { ornekVeri } from "../lib/data/seed";
import { haftaYanPlan, haftaYerine, yerineAciklama } from "../lib/planning/yerine";
import { izinPlani } from "../lib/planning/leave";
import { uygunluk } from "../lib/planning/eligibility";
import { mondayOf, weekDays } from "../lib/planning/dates";
import type { IzinSecimi, PlanVerisi } from "../lib/planning/types";

const kok = dirname(fileURLToPath(import.meta.url));
const veriYolu = process.env.PLAN_DOSYA || join(kok, "veri", "plan.json");
const port = Number(process.env.MASAUSTU_PORT || 4173);

function yukle(): PlanVerisi {
  if (!existsSync(veriYolu)) return ornekVeri();
  return JSON.parse(readFileSync(veriYolu, "utf8")) as PlanVerisi;
}

function kaydet(veri: PlanVerisi) {
  mkdirSync(dirname(veriYolu), { recursive: true });
  writeFileSync(veriYolu, JSON.stringify(veri, null, 2));
}

function json(res: import("node:http").ServerResponse, kod: number, govde: unknown) {
  res.writeHead(kod, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(govde));
}

async function govdeOku(req: import("node:http").IncomingMessage): Promise<Buffer> {
  const parca: Buffer[] = [];
  for await (const p of req) parca.push(Buffer.isBuffer(p) ? p : Buffer.from(p));
  return Buffer.concat(parca);
}

const sunucu = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(readFileSync(join(kok, "ekran.html")));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/hafta") {
      const veri = yukle();
      const hafta = mondayOf(url.searchParams.get("hafta") || new Date().toISOString().slice(0, 10));
      const gunler = weekDays(hafta);
      json(res, 200, {
        hafta,
        gunler,
        ornek: !existsSync(veriYolu),
        personel: veri.personel.map((p) => ({ id: p.id, ad: p.ad, unvan: p.unvan, kadro: p.kadro, ozelDurum: Boolean(p.ozelDurum), unvanBelirsiz: Boolean(p.unvanBelirsiz) })),
        yerine: haftaYerine(veri, gunler),
        yan: haftaYanPlan(veri, gunler),
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/excel") {
      const buffer = await govdeOku(req);
      const aktar = exceldenPlan(buffer);
      kaydet(aktar.veri);
      json(res, 200, { uyarilar: aktar.uyarilar, kisi: aktar.veri.personel.length, gemi: aktar.veri.gemiler.length });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/izin") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { personelId: string; secim: IzinSecimi; baslangic: string; bitis?: string };
      const veri = yukle();
      const kisi = veri.personel.find((p) => p.id === body.personelId);
      if (!kisi) throw new Error("Kişi bulunamadı");
      const plan = izinPlani(kisi, body.secim, body.baslangic, body.bitis || null, veri.gunlukKayitlar);
      if (plan.hata) throw new Error(plan.hata);
      veri.izinler.push({
        id: crypto.randomUUID(),
        personelId: kisi.id,
        baslangic: plan.yazilanGunler[0] ?? body.baslangic,
        bitis: plan.yazilanGunler.at(-1) ?? body.baslangic,
        tur: body.secim,
        yazilanGunler: plan.yazilanGunler,
        yerineGunler: plan.yerineGunler,
      });
      kaydet(veri);
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/sec") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as {
        tarih: string;
        gemiId: string;
        vardiya: "SABAH" | "GECE";
        gorev: "Kaptan" | "Gemici";
        kisiId: string;
        yerineId: string | null;
        neden: string;
      };
      const veri = yukle();
      const kisi = veri.personel.find((p) => p.id === body.kisiId);
      if (!kisi) throw new Error("Kişi bulunamadı");
      const durum = uygunluk(kisi, body.tarih, body.vardiya, body.gorev, veri);
      if (!durum.uygun) throw new Error(durum.neden || "Bu kişi uygun değil");
      veri.atamalar = veri.atamalar.filter((a) => !(a.tarih === body.tarih && a.gemiId === body.gemiId && a.vardiya === body.vardiya && a.gorev === body.gorev));
      const atama = {
        id: crypto.randomUUID(),
        tarih: body.tarih,
        gemiId: body.gemiId,
        vardiya: body.vardiya,
        gorev: body.gorev,
        gidenId: kisi.id,
        kiminYerineId: body.yerineId,
        neden: body.neden,
        elle: true,
      };
      veri.atamalar.push(atama);
      kaydet(veri);
      json(res, 200, { aciklama: yerineAciklama(veri, atama) });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/kaldir") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { tarih: string; gemiId: string; vardiya: string; gorev: string };
      const veri = yukle();
      veri.atamalar = veri.atamalar.filter((a) => !(a.tarih === body.tarih && a.gemiId === body.gemiId && a.vardiya === body.vardiya && a.gorev === body.gorev));
      kaydet(veri);
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/ozel") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { personelId: string; ozelDurum: boolean };
      const veri = yukle();
      const kisi = veri.personel.find((p) => p.id === body.personelId);
      if (!kisi) throw new Error("Kişi bulunamadı");
      kisi.ozelDurum = body.ozelDurum;
      kaydet(veri);
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/unvan") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { personelId: string; unvan: "Kaptan" | "Gemici" };
      const veri = yukle();
      const kisi = veri.personel.find((p) => p.id === body.personelId);
      if (!kisi || kisi.kadro !== "izinci") throw new Error("İzinci bulunamadı");
      kisi.unvan = body.unvan;
      kisi.unvanBelirsiz = false;
      kaydet(veri);
      json(res, 200, { ok: true });
      return;
    }
    json(res, 404, { hata: "Yok" });
  } catch (hata) {
    json(res, 400, { hata: hata instanceof Error ? hata.message : "İşlem yapılamadı" });
  }
});

sunucu.listen(port, "127.0.0.1", () => {
  console.log(`Masaüstü planlama http://127.0.0.1:${port}`);
});
