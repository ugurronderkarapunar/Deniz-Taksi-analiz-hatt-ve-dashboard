"""Komut satırından çalıştırma: ham Excel → temiz CSV → Excel çalışma kitabı.

Kullanım:
    python run_pipeline.py data/raw/DENIZ_TAKSI_HAM_VERI.xlsx

Çıktılar:
    data/processed/temiz_veri.csv.gz   (dashboard bunu okur)
    outputs/Deniz_Taksi_Temiz_Veri_ve_Analiz.xlsx
"""
from __future__ import annotations

import argparse
import pathlib
import sys

import pandas as pd

from pipeline.clean import MappingError, build_clean, identity_mapping, read_raw, to_internal
from pipeline.excel_export import build_workbook
from pipeline.quality import apply_rules, default_rules
from pipeline.schema import load_mapping, save_mapping

ROOT = pathlib.Path(__file__).resolve().parent
PROCESSED = ROOT / "data" / "processed" / "temiz_veri.csv.gz"
OUTPUT_XLSX = ROOT / "outputs" / "Deniz_Taksi_Temiz_Veri_ve_Analiz.xlsx"
WEATHER = ROOT / "data" / "weather_notes.csv"


def to_internal_map(raw, mapping):
    from pipeline.clean import resolve_mapping
    return resolve_mapping(raw, mapping)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Deniz Taksi ham veri işleme hattı")
    ap.add_argument("raw", help="Ham Excel dosyasının yolu")
    ap.add_argument("--xlsx", default=str(OUTPUT_XLSX), help="Excel çıktı yolu")
    ap.add_argument("--map", help="Kolon eşleştirme JSON dosyası (iç ad -> kaynak kolon)")
    ap.add_argument("--rules", help="Temizlik kuralları JSON dosyası (varsayılan: yerleşik kurallar)")
    args = ap.parse_args(argv)

    print(f"Ham dosya okunuyor: {args.raw}")
    raw = read_raw(args.raw)
    print(f"  {len(raw):,} satır, {len(raw.columns)} kolon")

    mapping = load_mapping(args.map) if args.map else None
    try:
        internal = to_internal(raw, mapping)
    except MappingError as e:
        print(f"HATA: {e}")
        print("Kaynak dosyadaki kolonlar:")
        for col in e.columns:
            print(f"  - {col}")
        print("Eşleştirme dosyası ile --map seçeneğini kullanın (bkz. README).")
        return 2
    m = {k: k for k in internal.columns} if not mapping else mapping
    print("Kolon eşleştirmesi:")
    for k, v in (mapping or {}).items():
        print(f"  {k:<14} <- {v}")
    rules = load_mapping(args.rules) if args.rules else default_rules()
    cleaned, log = apply_rules(internal, rules)
    print("Temizlik:")
    for line in log:
        print(f"  - {line}")
    clean = build_clean(cleaned, identity_mapping(cleaned))
    unknown = clean.attrs.get("bilinmeyen_durum_degerleri", [])
    if unknown:
        print(f"UYARI: tanınmayan sefer durumları tamamlandı sayıldı: {unknown}")
    save_mapping(to_internal_map(raw, mapping), str(ROOT / "data" / "column_map.json"))
    print(f"Temiz veri: {len(clean):,} sefer")
    PROCESSED.parent.mkdir(parents=True, exist_ok=True)
    clean.to_csv(PROCESSED, index=False, compression="gzip")
    print(f"  kaydedildi: {PROCESSED}")

    notes = pd.read_csv(WEATHER) if WEATHER.exists() else None
    data = build_workbook(clean, notes)
    out = pathlib.Path(args.xlsx)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    print(f"Excel çıktısı: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
