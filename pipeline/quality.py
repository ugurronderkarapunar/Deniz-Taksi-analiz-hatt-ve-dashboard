"""Veri kalitesi: profil çıkarma, standartlaştırma ve eksik değer işlemleri.

Kurallar bir sözlük olarak tutulur (JSON'a kaydedilebilir):

{
  "drop_duplicates": true,
  "standardize_text": true,
  "negative_to_nan": ["yolcu", "ucret", "iade"],
  "columns": {
     "gemi":  {"action": "const", "value": "Bilinmiyor"},
     "ucret": {"action": "zero"},
     "tarih": {"action": "drop"},
     ...
  }
}

Eksik değer işlemleri:
  keep     olduğu gibi bırakır
  drop     eksik değeri olan satırı siler
  zero     0 ile doldurur (sayısal)
  const    verilen sabit değerle doldurur
  median   medyanla doldurur (sayısal)
  mode     en sık değerle doldurur (metin)
"""
from __future__ import annotations

import copy

import numpy as np
import pandas as pd

from .schema import norm

TEXT_FIELDS = ["kalkis", "varis", "gemi", "yolculuk_tipi", "iptal_nedeni", "durum", "sefer_id"]
NUMERIC_FIELDS = ["ucret", "iade", "yolcu", "garantor"]
DATE_FIELDS = ["tarih"]

ACTIONS_BY_KIND = {
    "text": ["keep", "drop", "const", "mode"],
    "numeric": ["keep", "drop", "zero", "const", "median"],
    "date": ["keep", "drop"],
}

ACTION_LABELS = {
    "keep": "Olduğu gibi bırak", "drop": "Satırı sil", "zero": "0 ile doldur",
    "const": "Sabit değerle doldur", "median": "Medyanla doldur", "mode": "En sık değerle doldur",
}

DEFAULT_RULES = {
    "drop_duplicates": True,
    "standardize_text": True,
    "negative_to_nan": ["yolcu"],
    "columns": {
        "sefer_id": {"action": "drop"},
        "durum": {"action": "drop"},
        "ucret": {"action": "zero"},
        "tarih": {"action": "drop"},
        "kalkis": {"action": "const", "value": "Bilinmiyor"},
        "varis": {"action": "const", "value": "Bilinmiyor"},
        "gemi": {"action": "const", "value": "Bilinmiyor"},
        "iade": {"action": "zero"},
        "yolcu": {"action": "const", "value": 1},
        "garantor": {"action": "zero"},
        "iptal_nedeni": {"action": "keep"},
        "yolculuk_tipi": {"action": "const", "value": "Bilinmiyor"},
    },
}


def kind_of(field: str) -> str:
    if field in DATE_FIELDS:
        return "date"
    if field in NUMERIC_FIELDS:
        return "numeric"
    return "text"


def default_rules() -> dict:
    return copy.deepcopy(DEFAULT_RULES)


def profile(df: pd.DataFrame) -> pd.DataFrame:
    """Her kolon için eksik değer, benzersiz değer ve negatif değer sayısını döndürür."""
    rows = []
    n = len(df)
    for col in df.columns:
        s = df[col]
        if isinstance(s, pd.DataFrame):  # tekrar eden kolon adı: ilkini al
            s = s.iloc[:, 0]
        missing = int(s.isna().sum())
        neg = int((pd.to_numeric(s, errors="coerce") < 0).sum()) if kind_of(col) == "numeric" else 0
        top = s.dropna().astype(str).value_counts().head(3)
        rows.append({
            "Alan": col,
            "Tür": kind_of(col),
            "Eksik": missing,
            "Eksik %": (missing / n * 100) if n else 0.0,
            "Benzersiz": int(s.nunique(dropna=True)),
            "Negatif": neg,
            "En sık değerler": ", ".join(f"{k} ({v})" for k, v in top.items()),
        })
    return pd.DataFrame(rows)


def duplicate_count(df: pd.DataFrame) -> int:
    return int(df.duplicated().sum())


def standardize_text(s: pd.Series) -> pd.Series:
    """Aynı metnin farklı yazımlarını (boşluk, büyük/küçük harf, Türkçe karakter) tek biçime getirir.

    Her grup için en sık kullanılan biçim korunur.
    """
    trimmed = s.map(lambda v: v if pd.isna(v) else " ".join(str(v).split())).astype(object)
    keys = trimmed.map(lambda v: None if pd.isna(v) else norm(v))
    canon: dict = {}
    frame = pd.DataFrame({"k": keys, "v": trimmed}).dropna(subset=["k"])
    for key, grp in frame.groupby("k")["v"]:
        canon[key] = grp.value_counts().index[0]
    return trimmed.map(lambda v: v if pd.isna(v) else canon.get(norm(v), v))


def apply_rules(df: pd.DataFrame, rules: dict) -> tuple[pd.DataFrame, list[str]]:
    """Kuralları sırayla uygular. Döner: (temiz tablo, işlem günlüğü)."""
    log: list[str] = []
    out = df.copy()
    start = len(out)

    if rules.get("drop_duplicates", True):
        before = len(out)
        out = out.drop_duplicates()
        log.append(f"Tam tekrar satırlar silindi: {before - len(out):,}")

    for col in rules.get("negative_to_nan", []):
        if col in out.columns:
            num = pd.to_numeric(out[col], errors="coerce")
            bad = int((num < 0).sum())
            out[col] = num.where(num >= 0)
            if bad:
                log.append(f"{col}: negatif {bad:,} değer boş kabul edildi")

    for col, cfg in rules.get("columns", {}).items():
        if col not in out.columns:
            continue
        action = cfg.get("action", "keep")
        missing = int(out[col].isna().sum())
        if action == "drop" and missing:
            out = out[out[col].notna()]
            log.append(f"{col}: eksik {missing:,} satır silindi")
        elif action == "zero" and missing:
            out[col] = pd.to_numeric(out[col], errors="coerce").fillna(0)
            log.append(f"{col}: eksik {missing:,} değer 0 ile dolduruldu")
        elif action == "const" and missing:
            out[col] = out[col].fillna(cfg.get("value"))
            log.append(f"{col}: eksik {missing:,} değer '{cfg.get('value')}' ile dolduruldu")
        elif action == "median" and missing:
            med = pd.to_numeric(out[col], errors="coerce").median()
            out[col] = pd.to_numeric(out[col], errors="coerce").fillna(med)
            log.append(f"{col}: eksik {missing:,} değer medyan ({med:g}) ile dolduruldu")
        elif action == "mode" and missing and not out[col].dropna().empty:
            mode = out[col].mode().iloc[0]
            out[col] = out[col].fillna(mode)
            log.append(f"{col}: eksik {missing:,} değer en sık değer ('{mode}') ile dolduruldu")

    if rules.get("standardize_text", True):
        for col in TEXT_FIELDS:
            if col in out.columns and col != "sefer_id":
                out[col] = standardize_text(out[col])
        log.append("Metin alanları standartlaştırıldı (boşluk, büyük/küçük harf)")

    log.append(f"Satır sayısı: {start:,} → {len(out):,}")
    return out.reset_index(drop=True), log


def validate_rules(rules: dict) -> list[str]:
    """Bir alan için izin verilmeyen işlemleri uyarı olarak döndürür."""
    warnings = []
    for col, cfg in rules.get("columns", {}).items():
        allowed = ACTIONS_BY_KIND[kind_of(col)]
        if cfg.get("action", "keep") not in allowed:
            warnings.append(f"{col}: bu alan için '{cfg.get('action')}' işlemi uygulanamaz")
    return warnings
