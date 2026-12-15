"""Temel kontroller: temizleme kuralları ve toplamların tutarlılığı.

Çalıştırma:  pytest -q
"""
import numpy as np
import pandas as pd

from pipeline import analysis as an
from pipeline.clean import build_clean


def _raw():
    rows = [
        # tamamlanan sefer, iki ödeme satırı (aynı travelid)
        dict(travelid="A", seferdurumu="Tamamlandı", toplamucret=100.0, iademiktarı=0.0, yolcusayisi=2,
             tahminikalkiszamani=pd.Timestamp("2025-03-01 08:30"), kalkisiskelesi="Bostancı",
             varisiskelesi="Büyükada", gemi="G1", garantormu=0, iptalnedeni=None, yolculuktipi="Tekli",
             ),
        dict(travelid="A", seferdurumu="Tamamlandı", toplamucret=100.0, iademiktarı=0.0, yolcusayisi=2,
             tahminikalkiszamani=pd.Timestamp("2025-03-01 08:30"), kalkisiskelesi="Bostancı",
             varisiskelesi="Büyükada", gemi="G1", garantormu=0, iptalnedeni=None, yolculuktipi="Tekli",
             ),  # tam tekrar, düşmeli
        # iptal, tam iade
        dict(travelid="B", seferdurumu="İptal edildi", toplamucret=200.0, iademiktarı=200.0, yolcusayisi=0,
             tahminikalkiszamani=pd.Timestamp("2025-03-02 17:00"), kalkisiskelesi="Büyükada",
             varisiskelesi="Bostancı", gemi="G2", garantormu=0, iptalnedeni="Hava Muhalefeti", yolculuktipi="Paylaşımlı"),
        # iptal, iade fazla (ücretle sınırlanmalı)
        dict(travelid="C", seferdurumu="İskele İptali", toplamucret=50.0, iademiktarı=80.0, yolcusayisi=1,
             tahminikalkiszamani=pd.Timestamp("2025-03-03 09:00"), kalkisiskelesi="Kınalıada",
             varisiskelesi="Bostancı", gemi="G2", garantormu=0, iptalnedeni=None, yolculuktipi="Tekli"),
    ]
    return pd.DataFrame(rows)


def test_duplicates_removed_and_one_row_per_trip():
    c = build_clean(_raw())
    assert len(c) == 3
    assert c.sefer_id.is_unique


def test_refund_capped_at_fare_and_loss_computed():
    c = build_clean(_raw()).set_index("sefer_id")
    assert c.loc["C", "iade_tutari"] == 50.0           # 80 iade, 50 ücretle sınırlı
    assert c.loc["C", "kayip_gelir"] == 50.0
    assert c.loc["B", "kayip_gelir"] == 200.0
    assert c.loc["A", "kayip_gelir"] == 0.0


def test_line_is_unordered_pair():
    c = build_clean(_raw()).set_index("sefer_id")
    assert c.loc["A", "hat"] == c.loc["B", "hat"] == "Bostancı – Büyükada"


def test_summary_identities():
    c = build_clean(_raw())
    s = an.summary(c)
    assert s["sefer"] == s["tamam"] + s["iptal"]
    assert np.isclose(s["potansiyel"], s["gelir"] + s["iptal_tutari"])
    assert np.isclose(s["net_gelir"], s["gelir"] + s["tutulan"])
    assert np.isclose(s["kayip"] + s["tutulan"], s["iptal_tutari"])


def test_forecast_months_and_scenarios():
    c = build_clean(_raw())
    P = an.default_params(c)
    fc = an.forecast_system(c, P)
    assert list(fc["Yıl-Ay"])[:2] == ["2026-11", "2026-12"]
    assert len(fc) == 14
    iy = an.scenario(P, "iyi")
    assert iy["fare"] == 0.05
    assert iy["cr"] <= P["cr"]


def _english_raw():
    """Aynı verinin farklı kolon adlarıyla hali: otomatik eşleşmeli."""
    r = _raw().rename(columns={
        "travelid": "trip_id", "seferdurumu": "Trip Status", "toplamucret": "Fare",
        "iademiktarı": "Refund Amount", "yolcusayisi": "Passengers",
        "tahminikalkiszamani": "Departure Time", "kalkisiskelesi": "From",
        "varisiskelesi": "To", "gemi": "Vessel", "garantormu": "Guarantor",
        "iptalnedeni": "Cancel Reason", "yolculuktipi": "Trip Type",
    })
    return r


def test_english_or_renamed_columns_are_detected():
    c_tr = build_clean(_raw())
    c_en = build_clean(_english_raw())
    assert len(c_en) == len(c_tr) == 3
    assert list(c_en.columns) == list(c_tr.columns)
    assert c_en.set_index("sefer_id")["kayip_gelir"].sum() == c_tr.set_index("sefer_id")["kayip_gelir"].sum()


def test_missing_required_column_raises_clear_error():
    import pytest
    from pipeline.clean import MappingError
    raw = _raw().drop(columns=["toplamucret"])
    with pytest.raises(MappingError) as e:
        build_clean(raw)
    assert "ucret" in e.value.missing


def test_explicit_mapping_overrides_detection():
    from pipeline.clean import build_clean as bc
    raw = _raw().rename(columns={"toplamucret": "Zaman Tutari"})
    c = bc(raw, {"ucret": "Zaman Tutari"})
    assert c.ucret.sum() > 0


def test_unknown_status_is_reported():
    raw = _raw()
    raw.loc[0, "seferdurumu"] = "Bekliyor"
    c = build_clean(raw)
    assert "Bekliyor" in c.attrs["bilinmeyen_durum_degerleri"]


def test_cleaning_rules_fill_drop_and_standardize():
    from pipeline.quality import apply_rules, default_rules
    raw = _raw()
    raw.loc[1, "gemi"] = None
    raw.loc[2, "toplamucret"] = None
    raw.loc[0, "kalkisiskelesi"] = "  BOSTANCI "
    raw.loc[1, "kalkisiskelesi"] = "Bostancı"
    from pipeline.clean import to_internal, identity_mapping
    inter = to_internal(raw)
    cleaned, log = apply_rules(inter, default_rules())
    assert cleaned.kalkis.str.strip().eq(cleaned.kalkis).all()
    assert cleaned.gemi.notna().all()
    assert cleaned.ucret.notna().all()
    rules = default_rules()
    rules["columns"]["ucret"] = {"action": "drop"}
    cleaned2, _ = apply_rules(inter, rules)
    assert len(cleaned2) < len(cleaned)


def test_cleaning_does_not_break_standard_result():
    from pipeline.clean import to_internal, identity_mapping
    from pipeline.quality import apply_rules, default_rules
    inter = to_internal(_raw())
    cleaned, _ = apply_rules(inter, default_rules())
    c = build_clean(cleaned, identity_mapping(cleaned))
    assert len(c) == 3
