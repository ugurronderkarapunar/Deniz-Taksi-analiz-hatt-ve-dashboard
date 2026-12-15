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

from pipeline.clean import build_clean, read_raw
from pipeline.excel_export import build_workbook

ROOT = pathlib.Path(__file__).resolve().parent
PROCESSED = ROOT / "data" / "processed" / "temiz_veri.csv.gz"
OUTPUT_XLSX = ROOT / "outputs" / "Deniz_Taksi_Temiz_Veri_ve_Analiz.xlsx"
WEATHER = ROOT / "data" / "weather_notes.csv"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Deniz Taksi ham veri işleme hattı")
    ap.add_argument("raw", help="Ham Excel dosyasının yolu")
    ap.add_argument("--xlsx", default=str(OUTPUT_XLSX), help="Excel çıktı yolu")
    args = ap.parse_args(argv)

    print(f"Ham dosya okunuyor: {args.raw}")
    raw = read_raw(args.raw)
    print(f"  {len(raw):,} satır")

    clean = build_clean(raw)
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
