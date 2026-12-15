"""Sütun eşleştirme: kaynak dosyadaki kolon adlarını iç alan adlarına bağlar.

Kolon adları her dosyada farklı olabilir. Burada her iç alan için olası adlar listelenir.
Ad karşılaştırması büyük/küçük harf, Türkçe karakter ve alt çizgi farklarından etkilenmez.
Otomatik bulunamayan alanlar için uygulama bir seçim kutusu gösterir; seçim JSON olarak
kaydedilebilir ve komut satırında --map ile kullanılabilir.
"""
from __future__ import annotations

import json
import re
import unicodedata

# iç alan adı: (zorunlu mu, olası kaynak kolon adları)
FIELDS: dict[str, tuple[bool, list[str]]] = {
    "sefer_id":     (True,  ["travelid", "sefer_id", "seferid", "rezervasyon_id", "rezervasyonid",
                             "booking_id", "reservation_id", "trip_id", "id"]),
    "durum":        (True,  ["seferdurumu", "sefer_durumu", "durum", "status", "trip_status", "sefer_durum"]),
    "ucret":        (True,  ["toplamucret", "toplam_ucret", "ucret", "fiyat", "tutar", "fare", "price",
                             "amount", "total_fare"]),
    "tarih":        (True,  ["tahminikalkiszamani", "planlanan_kalkis", "kalkis_zamani", "kalkiszamani",
                             "tahmini_kalkis_zamani", "departure_time", "planned_departure", "sefer_tarihi",
                             "tarih", "date"]),
    "kalkis":       (True,  ["kalkisiskelesi", "kalkis_iskelesi", "kalkis", "kalkis_noktasi", "from",
                             "origin", "departure_pier"]),
    "varis":        (True,  ["varisiskelesi", "varis_iskelesi", "varis", "varis_noktasi", "to",
                             "destination", "arrival_pier"]),
    "gemi":         (False, ["gemi", "arac", "arac_adi", "vessel", "ship", "boat"]),
    "iade":         (False, ["iademiktarı", "iade_miktari", "iade", "iade_tutari", "refund", "refund_amount"]),
    "yolcu":        (False, ["yolcusayisi", "yolcu_sayisi", "passengers", "passenger_count"]),
    "garantor":     (False, ["garantormu", "garantor", "guarantor"]),
    "iptal_nedeni": (False, ["iptalnedeni", "iptal_nedeni", "cancel_reason", "iptal_sebebi"]),
    "yolculuk_tipi": (False, ["yolculuktipi", "yolculuk_tipi", "trip_type", "tip"]),
}

REQUIRED = [k for k, (req, _) in FIELDS.items() if req]
FIELD_LABELS = {
    "sefer_id": "Sefer / rezervasyon kimliği", "durum": "Sefer durumu", "ucret": "Ücret (toplam)",
    "tarih": "Kalkış tarihi-saati", "kalkis": "Kalkış iskelesi", "varis": "Varış iskelesi",
    "gemi": "Gemi / araç", "iade": "İade tutarı", "yolcu": "Yolcu sayısı", "garantor": "Garantör (0/1)",
    "iptal_nedeni": "İptal nedeni", "yolculuk_tipi": "Yolculuk tipi",
}


def norm(s) -> str:
    """Karşılaştırma için ad normalizasyonu: 'Iademiktarı' ve 'iade_miktari' farkını kapatır."""
    s = str(s).replace("İ", "i").replace("I", "i").replace("ı", "i").lower()
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]", "", s)


def detect_columns(columns) -> dict[str, str]:
    """Kolon listesinden iç alan → kaynak kolon eşleştirmesi üretir (bulunanlar)."""
    index = {norm(c): c for c in columns}
    found: dict[str, str] = {}
    for field, (_, candidates) in FIELDS.items():
        for cand in candidates:
            hit = index.get(norm(cand))
            if hit is not None and hit not in found.values():
                found[field] = hit
                break
    return found


def missing_required(mapping: dict[str, str]) -> list[str]:
    return [f for f in REQUIRED if f not in mapping]


def load_mapping(path: str) -> dict[str, str]:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def save_mapping(mapping: dict[str, str], path: str) -> None:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(mapping, fh, ensure_ascii=False, indent=2)


_CANCEL_TOKENS = ("iptal", "cancel")
_COMPLETED_TOKENS = ("tamam", "complet", "done", "finish")


def classify_status(value) -> tuple[str, bool]:
    """Ham durum metnini (durum, bilinmiyor_mu) çiftine çevirir.

    Dönen durum: 'Tamamlandı', 'İptal', 'İskele İptali'. Bilinmeyen değerler
    'Tamamlandı' sayılır ve ikinci değerle raporlanır.
    """
    t = norm(value)
    if "iskele" in t and any(tok in t for tok in _CANCEL_TOKENS):
        return "İskele İptali", False
    if any(tok in t for tok in _CANCEL_TOKENS):
        return "İptal", False
    if any(tok in t for tok in _COMPLETED_TOKENS):
        return "Tamamlandı", False
    return "Tamamlandı", True
