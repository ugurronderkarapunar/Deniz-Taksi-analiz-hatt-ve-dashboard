"""Ham Deniz Taksi verisini rezervasyon (travelid) düzeyinde temiz veriye çevirir.

Ham dosyada bir sefer birden fazla satırda geçer (ödeme ve iade hareketleri).
Bu modül:
  * tam tekrar satırları çıkarır,
  * her travelid için tek satır üretir (ücret = en yüksek toplam, iade = satırların toplamı),
  * iptal durumu, iptal nedeni, hat, tarih ve kayıp alanlarını hesaplar,
  * kişisel alanları (ad, telefon, rezervasyon kodu vb.) çıktıya almaz.
"""
from __future__ import annotations

import re

import numpy as np
import pandas as pd

RAW_REQUIRED = [
    "travelid", "seferdurumu", "toplamucret", "iademiktarı", "yolcusayisi",
    "tahminikalkiszamani", "kalkisiskelesi", "varisiskelesi", "gemi",
    "garantormu", "iptalnedeni", "yolculuktipi",
]

CLEAN_COLUMNS = [
    "sefer_id", "tarih", "yil", "ay", "yil_ay", "haftanin_gunu", "sefer_saati",
    "hat", "kalkis_iskelesi", "varis_iskelesi", "gemi", "durum", "iptal_mi", "iptal_nedeni",
    "yolculuk_tipi", "yolcu_sayisi", "garantor_mu", "ucret", "iade_tutari", "iade_turu",
    "net_gelir", "kayip_gelir", "iptal_tutari", "iade_ham_ustu",
]

WEEKDAYS = {0: "Pzt", 1: "Sal", 2: "Çar", 3: "Per", 4: "Cum", 5: "Cmt", 6: "Paz"}


def read_raw(path: str) -> pd.DataFrame:
    """Ham Excel dosyasını okur (ilk sayfa). Tekrar kontrolü için tüm kolonlar okunur."""
    df = pd.read_excel(path, sheet_name=0)
    missing = [c for c in RAW_REQUIRED if c not in df.columns]
    if missing:
        raise ValueError(f"Ham dosyada eksik kolonlar: {missing}")
    return df


def _norm_text(s):
    if pd.isna(s):
        return np.nan
    return re.sub(r"\s+", " ", str(s)).strip()


def build_clean(raw: pd.DataFrame) -> pd.DataFrame:
    """Ham tabloyu rezervasyon düzeyindeki temiz tabloya çevirir."""
    df = raw.drop_duplicates().copy()
    df["iptalnedeni"] = df["iptalnedeni"].map(_norm_text)
    df["yolcusayisi"] = df["yolcusayisi"].where(df["yolcusayisi"] > 0)
    df["iademiktarı"] = df["iademiktarı"].fillna(0)
    df["travelid"] = df["travelid"].astype(str)
    df["tahminikalkiszamani"] = pd.to_datetime(df["tahminikalkiszamani"], errors="coerce")

    agg = {
        "gemi": "first", "kalkisiskelesi": "first", "varisiskelesi": "first",
        "seferdurumu": "first", "tahminikalkiszamani": "first", "yolculuktipi": "first",
        "garantormu": "max", "iptalnedeni": "first", "toplamucret": "max",
        "yolcusayisi": "max", "iademiktarı": "sum",
    }
    b = df.groupby("travelid", sort=False).agg(agg).reset_index()
    b = b.rename(columns={
        "toplamucret": "ucret", "iademiktarı": "iade_ham", "yolcusayisi": "yolcu_sayisi",
        "seferdurumu": "durum_ham", "tahminikalkiszamani": "planlanan_kalkis",
        "kalkisiskelesi": "kalkis_iskelesi", "varisiskelesi": "varis_iskelesi",
        "yolculuktipi": "yolculuk_tipi", "garantormu": "garantor_mu", "iptalnedeni": "iptal_nedeni_ham",
    })

    b["iade_tutari"] = np.minimum(b["iade_ham"], b["ucret"]).round(2)
    b["iade_ham_ustu"] = (b["iade_ham"] > b["ucret"] + 1).astype(int)

    b["durum"] = b["durum_ham"].map({"Tamamlandı": "Tamamlandı", "İptal edildi": "İptal", "İskele İptali": "İskele İptali"})
    b["durum"] = b["durum"].fillna("Tamamlandı")
    b["iptal_mi"] = (b["durum"] != "Tamamlandı").astype(int)
    b["iptal_nedeni"] = np.where(b["iptal_mi"] == 1, b["iptal_nedeni_ham"].fillna("Belirtilmemiş"), "")
    b["iade_turu"] = np.select(
        [b["iptal_mi"] == 0, b["iade_tutari"] <= 0, b["iade_tutari"] >= b["ucret"] - 1],
        ["Yok", "İade yok", "Tam iade"], default="Parçalı iade",
    )
    b["yolculuk_tipi"] = b["yolculuk_tipi"].replace({"anonim": "Tekli"})
    b["garantor_mu"] = b["garantor_mu"].fillna(0).astype(int)
    b["yolcu_sayisi"] = b["yolcu_sayisi"].fillna(1).astype(int)

    b["kalkis_iskelesi"] = b["kalkis_iskelesi"].fillna("Bilinmiyor")
    b["varis_iskelesi"] = b["varis_iskelesi"].fillna("Bilinmiyor")
    b["gemi"] = b["gemi"].fillna("Bilinmiyor")
    a = b["kalkis_iskelesi"].astype(str)
    c = b["varis_iskelesi"].astype(str)
    b["hat"] = np.where(a < c, a + " – " + c, c + " – " + a)

    b["sefer_tarihi"] = b["planlanan_kalkis"].dt.normalize()
    b["sefer_saati"] = b["planlanan_kalkis"].dt.hour
    b["yil"] = b["sefer_tarihi"].dt.year
    b["ay"] = b["sefer_tarihi"].dt.month
    b["yil_ay"] = b["sefer_tarihi"].dt.strftime("%Y-%m")
    b["haftanin_gunu"] = b["sefer_tarihi"].dt.dayofweek.map(WEEKDAYS)

    b["net_gelir"] = np.where(b["iptal_mi"] == 0, b["ucret"], b["ucret"] - b["iade_tutari"])
    b["kayip_gelir"] = np.where(b["iptal_mi"] == 1, b["iade_tutari"], 0.0)
    b["iptal_tutari"] = np.where(b["iptal_mi"] == 1, b["ucret"], 0.0)

    out = b.rename(columns={"travelid": "sefer_id", "sefer_tarihi": "tarih"})
    out = out[CLEAN_COLUMNS].sort_values(["tarih", "sefer_saati"]).reset_index(drop=True)
    return out


def load_clean_csv(path: str) -> pd.DataFrame:
    """Daha önce üretilmiş temiz CSV'yi okur (tarih kolonu tarih tipine çevrilir)."""
    df = pd.read_csv(path, parse_dates=["tarih"])
    df["sefer_id"] = df["sefer_id"].astype(str)
    return df
