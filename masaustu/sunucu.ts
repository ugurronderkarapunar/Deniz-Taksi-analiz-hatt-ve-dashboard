import { exec } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exceldenPlan } from "../lib/data/excel-aktar";
import { ornekVeri } from "../lib/data/seed";
import { gunBosluklari } from "../lib/planning/gaps";
import { haftaYanPlan, haftaYerine, yerineAciklama } from "../lib/planning/yerine";
import { izinPlani } from "../lib/planning/leave";
import { uygunluk } from "../lib/planning/eligibility";
import { mondayOf, weekDays } from "../lib/planning/dates";
import type { IzinSecimi, PlanVerisi } from "../lib/planning/types";

const kok = dirname(fileURLToPath(import.meta.url));
const veriYolu = process.env.PLAN_DOSYA || join(kok, "veri", "plan.json");
const port = Number(process.env.MASAUSTU_PORT || 4173);

let ornekBellek: PlanVerisi | null = null;
let yazmaSirasi = Promise.resolve();

function ornekMi(): boolean {
  return !existsSync(veriYolu);
}

function yukle(): PlanVerisi {
  if (ornekMi()) {
    if (!ornekBellek) ornekBellek = ornekVeri();
    return structuredClone(ornekBellek);
  }
  return JSON.parse(readFileSync(veriYolu, "utf8")) as PlanVerisi;
}

function kaydet(veri: PlanVerisi) {
  if (ornekMi()) {
    ornekBellek = structuredClone(veri);
    return;
  }
  mkdirSync(dirname(veriYolu), { recursive: true });
  writeFileSync(veriYolu, JSON.stringify(veri, null, 2));
}

function sirayla<T>(is: () => Promise<T> | T): Promise<T> {
  const calis = yazmaSirasi.then(is, is);
  yazmaSirasi = calis.then(() => undefined, () => undefined);
  return calis;
}

function atamalariTemizle(veri: PlanVerisi, personelId: string) {
  veri.atamalar = veri.atamalar.filter((atama) => {
    if (atama.gidenId !== personelId) return true;
    const kisi = veri.personel.find((p) => p.id === personelId);
    if (!kisi || kisi.ozelDurum || kisi.unvan !== atama.gorev) return false;
    return true;
  });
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
      const bugun = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
      const hafta = mondayOf(url.searchParams.get("hafta") || bugun);
      const gunler = weekDays(hafta);
      json(res, 200, {
        hafta,
        gunler,
        ornek: ornekMi(),
        personel: veri.personel.map((p) => ({ id: p.id, ad: p.ad, unvan: p.unvan, kadro: p.kadro, ozelDurum: Boolean(p.ozelDurum), unvanBelirsiz: Boolean(p.unvanBelirsiz) })),
        gemiler: veri.gemiler.map((g) => ({ id: g.id, ad: g.ad, tekSabitEkip: g.tekSabitEkip })),
        yerine: haftaYerine(veri, gunler),
        yan: haftaYanPlan(veri, gunler),
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/excel") {
      const buffer = await govdeOku(req);
      const aktar = exceldenPlan(buffer);
      await sirayla(() => {
        mkdirSync(dirname(veriYolu), { recursive: true });
        writeFileSync(veriYolu, JSON.stringify(aktar.veri, null, 2));
        ornekBellek = null;
      });
      json(res, 200, { uyarilar: aktar.uyarilar, kisi: aktar.veri.personel.length, gemi: aktar.veri.gemiler.length });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/izin") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { personelId: string; secim: IzinSecimi; baslangic: string; bitis?: string };
      await sirayla(() => {
        const veri = yukle();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(body.baslangic)) throw new Error("İzin başlangıç tarihini seçin.");
        if (body.bitis && !/^\d{4}-\d{2}-\d{2}$/.test(body.bitis)) throw new Error("İzin bitiş tarihi geçersiz.");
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
      });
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
      const aciklama = await sirayla(() => {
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
        return yerineAciklama(veri, atama);
      });
      json(res, 200, { aciklama });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/kaldir") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { tarih: string; gemiId: string; vardiya: string; gorev: string };
      await sirayla(() => {
        const veri = yukle();
        veri.atamalar = veri.atamalar.filter((a) => !(a.tarih === body.tarih && a.gemiId === body.gemiId && a.vardiya === body.vardiya && a.gorev === body.gorev));
        kaydet(veri);
      });
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/ozel") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { personelId: string; ozelDurum: boolean };
      await sirayla(() => {
        const veri = yukle();
        const kisi = veri.personel.find((p) => p.id === body.personelId);
        if (!kisi) throw new Error("Kişi bulunamadı");
        kisi.ozelDurum = body.ozelDurum;
        atamalariTemizle(veri, kisi.id);
        kaydet(veri);
      });
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/tek-ekip") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { gemiId: string; tekSabitEkip: boolean };
      await sirayla(() => {
        const veri = yukle();
        const gemi = veri.gemiler.find((g) => g.id === body.gemiId);
        if (!gemi) throw new Error("Gemi bulunamadı");
        gemi.tekSabitEkip = body.tekSabitEkip;
        const tarihler = [...new Set(veri.atamalar.filter((a) => a.gemiId === gemi.id).map((a) => a.tarih))];
        for (const tarih of tarihler) {
          const bosluklar = gunBosluklari(veri, tarih).filter((b) => b.gemiId === gemi.id);
          veri.atamalar = veri.atamalar.filter((a) => {
            if (a.gemiId !== gemi.id || a.tarih !== tarih) return true;
            return bosluklar.some((b) => b.vardiya === a.vardiya && b.gorev === a.gorev && b.kiminYerineId === a.kiminYerineId);
          });
        }
        kaydet(veri);
      });
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/unvan") {
      const body = JSON.parse((await govdeOku(req)).toString("utf8")) as { personelId: string; unvan: "Kaptan" | "Gemici" };
      await sirayla(() => {
        const veri = yukle();
        const kisi = veri.personel.find((p) => p.id === body.personelId);
        if (!kisi || kisi.kadro !== "izinci") throw new Error("İzinci bulunamadı");
        kisi.unvan = body.unvan;
        kisi.unvanBelirsiz = false;
        atamalariTemizle(veri, kisi.id);
        kaydet(veri);
      });
      json(res, 200, { ok: true });
      return;
    }
    json(res, 404, { hata: "Yok" });
  } catch (hata) {
    json(res, 400, { hata: hata instanceof Error ? hata.message : "İşlem yapılamadı" });
  }
});

sunucu.listen(port, "127.0.0.1", () => {
  const adres = `http://127.0.0.1:${port}`;
  console.log(`Masaüstü planlama ${adres}`);
  if (process.env.MASAUSTU_AC === "1") {
    const komut = process.platform === "win32" ? `start "" "${adres}"` : `xdg-open "${adres}"`;
    exec(komut);
  }
});
