"""Ham sefer verisini rezervasyon (sefer) düzeyinde temiz veriye çevirir.

Kaynak dosyadaki kolon adları pipeline/schema.py ile iç adlara eşleştirilir.
Bir sefer birden fazla satırda geçebilir (ödeme ve iade hareketleri). Bu modül:
  * tam tekrar satırları çıkarır,
  * her sefer için tek satır üretir (ücret = en yüksek toplam, iade = satırların toplamı),
  * iptal durumu, iptal nedeni, hat, tarih ve kayıp alanlarını hesaplar,
  * yalnızca gerekli alanları kullanır; kişisel alanlar çıktıya girmez.
"""
from __future__ import annotations

import re

import numpy as np
import pandas as pd

from .schema import FIELD_LABELS, classify_status, detect_columns, missing_required

CLEAN_COLUMNS = [
    "sefer_id", "tarih", "yil", "ay", "yil_ay", "haftanin_gunu", "sefer_saati",
    "hat", "kalkis_iskelesi", "varis_iskelesi", "gemi", "durum", "iptal_mi", "iptal_nedeni",
    "yolculuk_tipi", "yolcu_sayisi", "garantor_mu", "ucret", "iade_tutari", "iade_turu",
    "net_gelir", "kayip_gelir", "iptal_tutari", "iade_ham_ustu",
]

WEEKDAYS = {0: "Pzt", 1: "Sal", 2: "Çar", 3: "Per", 4: "Cum", 5: "Cmt", 6: "Paz"}


class MappingError(ValueError):
    """Zorunlu alanlar eşleştirilemediğinde fırlatılır."""

    def __init__(self, missing: list[str], columns: list[str]):
        self.missing = missing
        self.columns = columns
        names = ", ".join(FIELD_LABELS.get(m, m) for m in missing)
        super().__init__(f"Şu alanlar eşleştirilemedi: {names}")


def read_raw(source) -> pd.DataFrame:
    """Excel dosyasını (yol veya dosya nesnesi) ilk sayfa olarak okur."""
    return pd.read_excel(source, sheet_name=0)


def resolve_mapping(raw: pd.DataFrame, mapping: dict[str, str] | None = None) -> dict[str, str]:
    """Verilen eşleştirmeyi otomatik eşleştirmeyle tamamlar ve zorunlu alanları denetler."""
    auto = detect_columns(raw.columns)
    m = {**auto, **(mapping or {})}
    m = {k: v for k, v in m.items() if v in raw.columns}
    missing = missing_required(m)
    if missing:
        raise MappingError(missing, list(raw.columns))
    return m


def _norm_text(s):
    if pd.isna(s):
        return np.nan
    return re.sub(r"\s+", " ", str(s)).strip()


def build_clean(raw: pd.DataFrame, mapping: dict[str, str] | None = None) -> pd.DataFrame:
    """Ham tabloyu sefer düzeyindeki temiz tabloya çevirir."""
    m = resolve_mapping(raw, mapping)
    df = raw.drop_duplicates().copy()

    # Yalnızca eşleşen kolonları al, iç adlara çevir
    df = df[list(m.values())].rename(columns={v: k for k, v in m.items()})
    if "gemi" not in df:
        df["gemi"] = "Bilinmiyor"
    if "iade" not in df:
        df["iade"] = 0.0
    if "yolcu" not in df:
        df["yolcu"] = 1
    if "garantor" not in df:
        df["garantor"] = 0
    if "iptal_nedeni" not in df:
        df["iptal_nedeni"] = np.nan
    if "yolculuk_tipi" not in df:
        df["yolculuk_tipi"] = "Bilinmiyor"

    df["iptal_nedeni"] = df["iptal_nedeni"].map(_norm_text)
    df["yolcu"] = pd.to_numeric(df["yolcu"], errors="coerce").where(lambda s: s > 0)
    df["iade"] = pd.to_numeric(df["iade"], errors="coerce").fillna(0)
    df["ucret"] = pd.to_numeric(df["ucret"], errors="coerce").fillna(0)
    df["sefer_id"] = df["sefer_id"].astype(str)
    df["tarih"] = pd.to_datetime(df["tarih"], errors="coerce")
    for col in ("kalkis", "varis", "gemi", "yolculuk_tipi"):
        df[col] = df[col].fillna("Bilinmiyor").astype(str)

    agg = {
        "gemi": "first", "kalkis": "first", "varis": "first", "durum": "first",
        "tarih": "first", "yolculuk_tipi": "first", "garantor": "max",
        "iptal_nedeni": "first", "ucret": "max", "yolcu": "max", "iade": "sum",
    }
    b = df.groupby("sefer_id", sort=False).agg(agg).reset_index()
    b = b.rename(columns={"iade": "iade_ham", "yolcu": "yolcu_sayisi", "tarih": "planlanan_kalkis",
                          "kalkis": "kalkis_iskelesi", "varis": "varis_iskelesi",
                          "garantor": "garantor_mu", "iptal_nedeni": "iptal_nedeni_ham",
                          "durum": "durum_ham"})

    b["iade_tutari"] = np.minimum(b["iade_ham"], b["ucret"]).round(2)
    b["iade_ham_ustu"] = (b["iade_ham"] > b["ucret"] + 1).astype(int)

    status = b["durum_ham"].map(classify_status)
    b["durum"] = status.map(lambda t: t[0])
    b["bilinmeyen_durum"] = status.map(lambda t: int(t[1]))
    b["iptal_mi"] = (b["durum"] != "Tamamlandı").astype(int)
    b["iptal_nedeni"] = np.where(b["iptal_mi"] == 1, b["iptal_nedeni_ham"].fillna("Belirtilmemiş"), "")
    b["iade_turu"] = np.select(
        [b["iptal_mi"] == 0, b["iade_tutari"] <= 0, b["iade_tutari"] >= b["ucret"] - 1],
        ["Yok", "İade yok", "Tam iade"], default="Parçalı iade",
    )
    b["yolculuk_tipi"] = b["yolculuk_tipi"].replace({"anonim": "Tekli"})
    b["garantor_mu"] = pd.to_numeric(b["garantor_mu"], errors="coerce").fillna(0).astype(int)
    b["yolcu_sayisi"] = b["yolcu_sayisi"].fillna(1).astype(int)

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

    b = b.rename(columns={"sefer_tarihi": "tarih"})
    out = b[CLEAN_COLUMNS + ["bilinmeyen_durum", "durum_ham"]]
    out = out.sort_values(["tarih", "sefer_saati"]).reset_index(drop=True)
    unknown = out.loc[out["bilinmeyen_durum"] == 1, "durum_ham"].dropna().astype(str).unique().tolist()
    out = out.drop(columns=["bilinmeyen_durum", "durum_ham"])
    out.attrs["bilinmeyen_durum_degerleri"] = sorted(unknown)
    out.attrs["mapping"] = m
    return out


def load_clean_csv(path: str) -> pd.DataFrame:
    """Daha önce üretilmiş temiz CSV'yi okur (tarih kolonu tarih tipine çevrilir)."""
    df = pd.read_csv(path, parse_dates=["tarih"])
    df["sefer_id"] = df["sefer_id"].astype(str)
    return df


def to_internal(raw: pd.DataFrame, mapping: dict[str, str] | None = None) -> pd.DataFrame:
    """Ham tabloyu yalnızca eşleşen kolonlarla ve iç adlarla döndürür (temizlik için)."""
    m = resolve_mapping(raw, mapping)
    # Aynı ham kolon birden fazla iç alana eşlenmiş ya da ham dosyada başlık tekrar
    # ediyorsa raw[ad] DataFrame döner ve profil/temizlik çöker. Her iç alanı
    # tek bir Series olarak, konumla alıyoruz.
    cols = {}
    for internal, src in m.items():
        positions = [i for i, c in enumerate(raw.columns) if c == src]
        cols[internal] = raw.iloc[:, positions[0]]
    return pd.DataFrame(cols, index=raw.index)


def identity_mapping(df: pd.DataFrame) -> dict[str, str]:
    """İç adlı bir tablo için birebir eşleştirme."""
    return {c: c for c in df.columns}
