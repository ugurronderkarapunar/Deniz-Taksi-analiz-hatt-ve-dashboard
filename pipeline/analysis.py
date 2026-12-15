"""Temiz veriden tüm özet tabloları, iptal analizlerini ve basit tahmini hesaplar.

Dashboard (app.py) ve Excel çıktısı (excel_export.py) aynı fonksiyonları kullanır,
böylece iki çıktı her zaman aynı sayıları gösterir.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

WEEKDAY_ORDER = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]
HOURS = list(range(24))
FORECAST_BASE_YEAR = 2026        # son kısmi yıl (Ocak–Ekim)
FORECAST_PRIOR_YEAR = 2025       # büyüme karşılaştırması için önceki yıl
FORECAST_MONTHS_OBSERVED = 10    # Ocak–Ekim


# ---------------------------------------------------------------- özet

def summary(c: pd.DataFrame) -> dict:
    done = c.loc[c.iptal_mi == 0]
    canc = c.loc[c.iptal_mi == 1]
    sefer = len(c)
    tamam = len(done)
    iptal = len(canc)
    gelir = float(done.ucret.sum())
    iptal_tutari = float(canc.iptal_tutari.sum())
    kayip = float(canc.kayip_gelir.sum())
    tutulan = iptal_tutari - kayip
    return {
        "sefer": sefer, "tamam": tamam, "iptal": iptal,
        "oran": iptal / sefer if sefer else 0.0,
        "gelir": gelir, "iptal_tutari": iptal_tutari, "kayip": kayip,
        "tutulan": tutulan, "net_gelir": gelir + tutulan,
        "potansiyel": gelir + iptal_tutari,
        "yolcu_tamam": int(done.yolcu_sayisi.sum()),
        "yolcu_iptal": int(canc.yolcu_sayisi.sum()),
        "hat_sayisi": int(c.hat.nunique()),
        "gun_sayisi": int(c.tarih.nunique()),
        "bas": c.tarih.min().date().isoformat() if len(c) else "",
        "son": c.tarih.max().date().isoformat() if len(c) else "",
    }


def yearly_table(c: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for yr, g in c.groupby("yil"):
        s = summary(g)
        rows.append({
            "Yıl": int(yr), "Ay sayısı": int(g.yil_ay.nunique()),
            "Toplam sefer": s["sefer"], "Tamamlanan": s["tamam"], "İptal": s["iptal"],
            "İptal oranı": s["oran"], "Tamamlanan gelir (TL)": s["gelir"],
            "İptal tutarı (TL)": s["iptal_tutari"], "Kayıp (TL)": s["kayip"],
            "Net gelir (TL)": s["net_gelir"],
        })
    return pd.DataFrame(rows)


def monthly_table(c: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for ym, g in c.groupby("yil_ay"):
        rows.append({
            "Yıl-Ay": ym,
            "Tamamlanan": int((g.iptal_mi == 0).sum()),
            "İptal": int((g.iptal_mi == 1).sum()),
            "Tamamlanan gelir (TL)": float(g.loc[g.iptal_mi == 0, "ucret"].sum()),
            "İptal tutarı (TL)": float(g.iptal_tutari.sum()),
            "Kayıp (TL)": float(g.kayip_gelir.sum()),
        })
    return pd.DataFrame(rows)


def lines_table(c: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for hat, g in c.groupby("hat"):
        done = g.loc[g.iptal_mi == 0]
        rows.append({
            "Hat": hat, "Toplam sefer": len(g), "Tamamlanan": len(done),
            "İptal": int(g.iptal_mi.sum()), "İptal oranı": float(g.iptal_mi.mean()),
            "Tamamlanan gelir (TL)": float(done.ucret.sum()),
            "Kayıp (TL)": float(g.kayip_gelir.sum()),
        })
    return pd.DataFrame(rows).sort_values("Toplam sefer", ascending=False).reset_index(drop=True)


def reasons_table(c: pd.DataFrame) -> pd.DataFrame:
    canc = c[c.iptal_mi == 1]
    r = canc.groupby("iptal_nedeni").agg(
        **{"İptal": ("sefer_id", "size"), "Kayıp (TL)": ("kayip_gelir", "sum"),
           "İptal tutarı (TL)": ("iptal_tutari", "sum")}
    ).reset_index().rename(columns={"iptal_nedeni": "İptal nedeni"})
    total = r["Kayıp (TL)"].sum()
    r["Kayıp payı"] = r["Kayıp (TL)"] / total if total else 0.0
    return r.sort_values("Kayıp (TL)", ascending=False).reset_index(drop=True)


def reasons_by_year(c: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for yr, g in c.groupby("yil"):
        canc = g[g.iptal_mi == 1]
        tot = len(canc)
        bos = canc[canc.iptal_nedeni == "Belirtilmemiş"]
        def cnt(name):
            return int((canc.iptal_nedeni == name).sum())
        rows.append({
            "Yıl": int(yr), "İptal": tot, "Nedeni boş": len(bos),
            "Boş oranı": len(bos) / tot if tot else 0.0,
            "Hava": cnt("Hava Muhalefeti"), "Emniyet": cnt("Emniyet Tedbiri"),
            "Deniz trafiği": cnt("Deniz Trafiğinin Kapatılması"),
            "Boş nedenli kayıp (TL)": float(bos.kayip_gelir.sum()),
            "Toplam kayıp (TL)": float(canc.kayip_gelir.sum()),
        })
    return pd.DataFrame(rows)


def heat_matrix(c: pd.DataFrame):
    """7 × 24 matrisler: toplam sefer ve iptal sayısı (planlanan kalkış saatine göre)."""
    tot = c.groupby(["haftanin_gunu", "sefer_saati"]).size().unstack(fill_value=0)
    can = c[c.iptal_mi == 1].groupby(["haftanin_gunu", "sefer_saati"]).size().unstack(fill_value=0)
    tot = tot.reindex(index=WEEKDAY_ORDER, columns=HOURS, fill_value=0)
    can = can.reindex(index=WEEKDAY_ORDER, columns=HOURS, fill_value=0)
    return tot, can


def weekly_table(c: pd.DataFrame) -> pd.DataFrame:
    w = c.copy()
    w["hafta_baslangic"] = w.tarih - pd.to_timedelta(w.tarih.dt.weekday, unit="D")
    g = w.groupby("hafta_baslangic").agg(toplam=("sefer_id", "size"), iptal=("iptal_mi", "sum")).reset_index()
    g["iptal_orani"] = g.iptal / g.toplam
    return g


def weekday_table(c: pd.DataFrame) -> pd.DataFrame:
    g = c.groupby("haftanin_gunu").agg(sefer=("sefer_id", "size"), iptal_orani=("iptal_mi", "mean")).reset_index()
    g["o"] = g.haftanin_gunu.map({k: i for i, k in enumerate(WEEKDAY_ORDER)})
    return g.sort_values("o").drop(columns="o").reset_index(drop=True)


def vessels_table(c: pd.DataFrame) -> pd.DataFrame:
    g = c.groupby("gemi").agg(sefer=("sefer_id", "size"), iptal=("iptal_mi", "sum"),
                              kayip=("kayip_gelir", "sum"), oran=("iptal_mi", "mean")).reset_index()
    return g.sort_values("oran", ascending=False).reset_index(drop=True)


def day_cancel_table(c: pd.DataFrame) -> pd.DataFrame:
    canc = c[c.iptal_mi == 1]
    g = canc.groupby("tarih").agg(
        iptal=("sefer_id", "size"), kayip=("kayip_gelir", "sum"),
        hava=("iptal_nedeni", lambda s: int((s == "Hava Muhalefeti").sum())),
        emniyet=("iptal_nedeni", lambda s: int((s == "Emniyet Tedbiri").sum())),
        deniz_trafigi=("iptal_nedeni", lambda s: int((s == "Deniz Trafiğinin Kapatılması").sum())),
        iskele=("durum", lambda s: int((s == "İskele İptali").sum())),
        nedeni_bos=("iptal_nedeni", lambda s: int((s == "Belirtilmemiş").sum())),
    ).reset_index()
    return g.sort_values("iptal", ascending=False).reset_index(drop=True)


def weather_table(c: pd.DataFrame, notes: pd.DataFrame) -> pd.DataFrame:
    """Haber kaynaklı hava notlarını o günün gerçek iptal istatistikleriyle birleştirir.

    notes: columns tarih (YYYY-MM-DD), durum, metin
    """
    days = day_cancel_table(c).copy()
    days["tarih"] = days["tarih"].dt.strftime("%Y-%m-%d")
    out = notes.merge(days, on="tarih", how="left")
    out = out.fillna({"iptal": 0, "kayip": 0.0, "hava": 0, "emniyet": 0,
                      "deniz_trafigi": 0, "iskele": 0, "nedeni_bos": 0})
    return out.sort_values("iptal", ascending=False).reset_index(drop=True)


# ---------------------------------------------------------------- tahmin

def _sum_month(m: pd.DataFrame, y: int, mo_from: int, mo_to: int, col: str) -> float:
    keys = [f"{y}-{mo:02d}" for mo in range(mo_from, mo_to + 1)]
    return float(m.loc[m["Yıl-Ay"].isin(keys), col].sum())


def default_params(c: pd.DataFrame) -> dict:
    """Varsayılan tahmin parametreleri: 2026 Ocak–Ekim verisinden türetilir."""
    m = monthly_table(c)
    base = FORECAST_BASE_YEAR
    prev = FORECAST_PRIOR_YEAR
    n = FORECAST_MONTHS_OBSERVED
    t26 = _sum_month(m, base, 1, n, "Tamamlanan")
    t25 = _sum_month(m, prev, 1, n, "Tamamlanan")
    i26 = _sum_month(m, base, 1, n, "İptal")
    kayip26 = _sum_month(m, base, 1, n, "Kayıp (TL)")
    tutar26 = _sum_month(m, base, 1, n, "İptal tutarı (TL)")
    gelir26 = _sum_month(m, base, 1, n, "Tamamlanan gelir (TL)")
    return {
        "growth": t26 / t25 if t25 else 1.0,
        "cr": i26 / (i26 + t26) if (i26 + t26) else 0.0,
        "fare": 0.0,
        "ref": kayip26 / tutar26 if tutar26 else 0.0,
        "_base_fare": gelir26 / t26 if t26 else 0.0,
        "_avg_cancel_fare": tutar26 / i26 if i26 else 0.0,
    }


def scenario(defaults: dict, name: str) -> dict:
    """Temel, İyimser, Kötümser senaryo parametreleri."""
    if name == "iyi":
        return {**defaults, "growth": defaults["growth"] * 1.05,
                "cr": min(0.5, defaults["cr"] * 0.85), "fare": 0.05}
    if name == "kotu":
        return {**defaults, "growth": defaults["growth"] * 0.92,
                "cr": min(0.5, defaults["cr"] * 1.15), "fare": 0.0}
    return dict(defaults)


def forecast_system(c: pd.DataFrame, P: dict) -> pd.DataFrame:
    """Sistem geneli aylık tahmin: 2026-11 ile 2027-12 arası.

    Her ayın tahmini = bir yıl önceki aynı ayın değeri × büyüme çarpanı.
    2026-11 ve 2026-12 için baz 2025 değerleridir; 2027 için baz 2026 değerleridir
    (2026 Kasım–Aralık için tahmin, gerçek değer varsa gerçek kullanılır).
    """
    m = monthly_table(c).set_index("Yıl-Ay")
    actual = {k: m.loc[k] for k in m.index}
    fare_base = P.get("_base_fare", 0.0)
    avg_canc = P.get("_avg_cancel_fare", 0.0)
    future = [f"{FORECAST_BASE_YEAR}-{mo:02d}" for mo in (11, 12)] + [f"2027-{mo:02d}" for mo in range(1, 13)]
    F = {}

    def val(key, col):
        if key in actual:
            return float(actual[key][col])
        if key in F:
            return F[key][col]
        return 0.0

    for k in future:
        y, mo = int(k[:4]), k[5:]
        base = f"{y - 1}-{mo}"
        t = val(base, "Tamamlanan") * P["growth"]
        i = t * P["cr"] / (1 - P["cr"]) if P["cr"] < 1 else 0.0
        F[k] = {"Tamamlanan": t, "İptal": i, "Kayıp (TL)": i * avg_canc * P["ref"]}

    rows = []
    fare = fare_base * (1 + P["fare"])
    for k in future:
        f = F[k]
        rows.append({"Yıl-Ay": k, "Tür": "Tahmin", "Tamamlanan": f["Tamamlanan"], "İptal": f["İptal"],
                     "Tamamlanan gelir (TL)": f["Tamamlanan"] * fare, "Kayıp (TL)": f["Kayıp (TL)"]})
    return pd.DataFrame(rows)


def forecast_totals(c: pd.DataFrame, P: dict) -> dict:
    fc = forecast_system(c, P)
    fc27 = fc[fc["Yıl-Ay"].str.startswith("2027")]
    fc26 = fc[fc["Yıl-Ay"].str.startswith("2026")]
    m = monthly_table(c)
    t26_actual = _sum_month(m, FORECAST_BASE_YEAR, 1, FORECAST_MONTHS_OBSERVED, "Tamamlanan")
    t27 = float(fc27.Tamamlanan.sum())
    i27 = float(fc27["İptal"].sum())
    return {
        "t26_yil_sonu": t26_actual + float(fc26.Tamamlanan.sum()),
        "t27": t27, "i27": i27, "k27": float(fc27["Kayıp (TL)"].sum()),
        "gelir27": float(fc27["Tamamlanan gelir (TL)"].sum()),
        "growth": P["growth"], "fare": P["_base_fare"] * (1 + P["fare"]), "cr": P["cr"],
    }


def forecast_line(c: pd.DataFrame, hat: str, P: dict):
    """Tek hat için 2027 tahmini. Hat kendi 2026 Ocak–Ekim ve 2025 verisinden büyüme alır.

    Mevsimsellik düz varsayılır (Ocak–Ekim verisi 12 aya çevrilir). None döner, veri yoksa.
    """
    g = c[c.hat == hat]
    y26 = g[g.yil == FORECAST_BASE_YEAR]
    y25 = g[g.yil == FORECAST_PRIOR_YEAR]
    done26 = y26[y26.iptal_mi == 0]
    if done26.empty:
        return None
    t26 = len(done26)
    growth = ((t26 / FORECAST_MONTHS_OBSERVED) / (int((y25.iptal_mi == 0).sum()) / 12)
              if int((y25.iptal_mi == 0).sum()) else P["growth"])
    t = t26 / FORECAST_MONTHS_OBSERVED * 12 * growth
    i = t * P["cr"] / (1 - P["cr"]) if P["cr"] < 1 else 0.0
    fare = float(done26.ucret.sum()) / t26
    gelir = t * fare * (1 + P["fare"])
    canc26 = y26[y26.iptal_mi == 1]
    avg_c = float(canc26.iptal_tutari.sum()) / len(canc26) if len(canc26) else 0.0
    kayip = i * avg_c * P["ref"]
    return {"hat": hat, "growth": growth, "tamam": t, "iptal": i, "gelir": gelir,
            "kayip": kayip, "fare": fare}
