"""Standartlaştırılmış Excel çalışma kitabını üretir.

Sayfalar: Özet (formüllerle), Yıllık, Aylık, Hatlar, İptal Nedenleri, Gemiler,
Hava Notları, Tahmin, Notlar, Temiz_Veri. Özet sayfasındaki değerler Temiz_Veri
sayfasına bağlı formüllerdir; çalışma kitabı açıldığında Excel hesaplar.
"""
from __future__ import annotations

import io

import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from . import analysis as an
from .clean import CLEAN_COLUMNS

NAVY = "1F4E79"
FONT = "Arial"
F_H = Font(name=FONT, size=10, bold=True, color="FFFFFF")
FILL_H = PatternFill("solid", fgColor=NAVY)
F_B = Font(name=FONT, size=10)
F_BB = Font(name=FONT, size=10, bold=True)
F_T = Font(name=FONT, size=14, bold=True, color=NAVY)
F_S = Font(name=FONT, size=9, italic=True, color="595959")
BOX = Border(*(Side(style="thin", color="D9D9D9"),) * 4)
TL = "#,##0"
TL2 = "#,##0.00"
PCT = "0.0%"

EXCLUDE_FROM_CLEAN_SHEET = {"iade_ham_ustu"}


def _header(ws, row, labels, widths=None):
    for i, h in enumerate(labels, 1):
        c = ws.cell(row=row, column=i, value=h)
        c.font = F_H
        c.fill = FILL_H
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BOX
    if widths:
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w


def _write_df(ws, df: pd.DataFrame, start_row: int, formats: dict | None = None, widths=None):
    formats = formats or {}
    _header(ws, start_row, list(df.columns), widths)
    for r_i, row in enumerate(df.itertuples(index=False), start_row + 1):
        for c_i, v in enumerate(row, 1):
            if isinstance(v, float) and pd.isna(v):
                v = None
            cell = ws.cell(row=r_i, column=c_i, value=v)
            cell.font = F_B
            cell.border = BOX
            fmt = formats.get(df.columns[c_i - 1])
            if fmt:
                cell.number_format = fmt
    return start_row + len(df)


def build_workbook(clean: pd.DataFrame, weather_notes: pd.DataFrame | None = None) -> bytes:
    """Excel çalışma kitabını bayt olarak döndürür (dosyaya yazmak için de kullanılabilir)."""
    c = clean.copy()
    wb = Workbook()
    ozet = wb.active
    ozet.title = "Özet"

    # ---------- Temiz_Veri (önce oluşturulur, formüller buna bağlanır)
    ws_v = wb.create_sheet("Temiz_Veri")
    cols = [col for col in CLEAN_COLUMNS if col not in EXCLUDE_FROM_CLEAN_SHEET]
    data = c[cols].copy()
    data["sefer_id"] = data["sefer_id"].astype(str)
    data["tarih"] = pd.to_datetime(data["tarih"]).dt.date
    _header(ws_v, 1, cols, [26, 12, 7, 6, 10, 10, 9, 30, 22, 22, 18, 14, 9, 26, 14, 11, 11, 12, 12, 13, 12, 12, 12])
    ws_v.freeze_panes = "A2"
    ws_v.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{len(data) + 1}"
    money_cols = {"ucret", "iade_tutari", "net_gelir", "kayip_gelir", "iptal_tutari"}
    for r_i, row in enumerate(data.itertuples(index=False), 2):
        for c_i, v in enumerate(row, 1):
            if isinstance(v, float) and pd.isna(v):
                v = None
            cell = ws_v.cell(row=r_i, column=c_i, value=v)
            name = cols[c_i - 1]
            if name == "tarih":
                cell.number_format = "yyyy-mm-dd"
            elif name in money_cols:
                cell.number_format = TL2
    n = len(data) + 1
    L = {name: get_column_letter(i + 1) for i, name in enumerate(cols)}

    def rng(name):
        return f"Temiz_Veri!${L[name]}$2:${L[name]}${n}"

    # ---------- Özet (formüller)
    ozet["A1"] = "Deniz Taksi – Sefer ve Gelir Özeti"
    ozet["A1"].font = F_T
    ozet["A2"] = "Kaynak: ham veri, rezervasyon düzeyinde standartlaştırıldı. Değerler Temiz_Veri sayfasına bağlı formüllerdir."
    ozet["A2"].font = F_S
    _header(ozet, 4, ["Ölçüt", "Değer", "Açıklama"], [44, 20, 70])
    items = [
        ("Toplam sefer", f"=COUNTA({rng('sefer_id')})", TL, "Benzersiz rezervasyon (sefer_id)"),
        ("Tamamlanan sefer", f"=COUNTIF({rng('iptal_mi')},0)", TL, "Durum: Tamamlandı"),
        ("İptal edilen sefer", f"=SUM({rng('iptal_mi')})", TL, "Durum: İptal veya İskele İptali"),
        ("İptal oranı", "=B7/B5", PCT, "İptal / toplam sefer"),
        ("Tamamlanan seferlerden gelir (TL)", f"=SUMIF({rng('iptal_mi')},0,{rng('ucret')})", TL, "Tamamlanan seferlerin brüt ücreti"),
        ("İptal edilen seferlerin tutarı (TL)", f"=SUM({rng('iptal_tutari')})", TL, "İptal edilen seferlerin brüt ücreti"),
        ("İptal nedeniyle iade edilen tutar = KAYIP (TL)", f"=SUM({rng('kayip_gelir')})", TL, "İşletmenin iade ettiği para"),
        ("İptallerde işletmede kalan tutar (TL)", "=B10-B11", TL, "İptal tutarı − iade"),
        ("Gerçekleşen net gelir (TL)", "=B9+B12", TL, "Tamamlanan gelir + iptallerde tutulan"),
        ("Potansiyel gelir: iptal olmasaydı (TL)", "=B9+B10", TL, "Tüm seferler yapılmış olsaydı"),
        ("Kaybı önleseydi kazanılacak ek gelir (TL)", "=B14-B13", TL, "Potansiyel − gerçekleşen = iade edilen tutar"),
        ("Ek gelir oranı", "=B15/B13", PCT, "Gerçekleşen net gelire göre"),
    ]
    for i, (lbl, f, fmt, desc) in enumerate(items, 5):
        ozet.cell(row=i, column=1, value=lbl).font = F_B
        v = ozet.cell(row=i, column=2, value=f)
        v.number_format = fmt
        v.font = F_BB
        ozet.cell(row=i, column=3, value=desc).font = F_S
        for cc in range(1, 4):
            ozet.cell(row=i, column=cc).border = BOX

    # ---------- Yıllık, Aylık, Hatlar, İptal Nedenleri, Gemiler, Hava Notları, Tahmin, Notlar
    def sheet_with_table(title, heading, df, formats, widths, note=None):
        ws = wb.create_sheet(title)
        ws["A1"] = heading
        ws["A1"].font = F_T
        start = 3
        if note:
            ws["A2"] = note
            ws["A2"].font = F_S
        _write_df(ws, df, start, formats, widths)
        ws.freeze_panes = f"A{start + 1}"
        return ws

    money = TL
    yearly = an.yearly_table(c)
    sheet_with_table("Yıllık", "Yıllık özet", yearly,
                     {"İptal oranı": PCT, "Tamamlanan gelir (TL)": money, "İptal tutarı (TL)": money,
                      "Kayıp (TL)": money, "Net gelir (TL)": money},
                     [10, 10, 14, 14, 10, 12, 22, 20, 16, 18],
                     note="2023 ve 2026 kısmi yıllardır (2023: Temmuz–Aralık, 2026: Ocak–Ekim).")
    monthly = an.monthly_table(c)
    sheet_with_table("Aylık", "Aylık seri", monthly,
                     {"Tamamlanan gelir (TL)": money, "İptal tutarı (TL)": money, "Kayıp (TL)": money},
                     [12, 14, 10, 22, 20, 18])
    lines = an.lines_table(c)
    sheet_with_table("Hatlar", "Hatlar: sefer, iptal ve kayıp (iki yönlü hat birleştirildi)", lines,
                     {"İptal oranı": PCT, "Tamamlanan gelir (TL)": money, "Kayıp (TL)": money},
                     [46, 14, 14, 10, 12, 22, 18])
    reasons = an.reasons_table(c)
    sheet_with_table("İptal Nedenleri", "İptal nedenleri ve kayıp", reasons,
                     {"Kayıp (TL)": money, "İptal tutarı (TL)": money, "Kayıp payı": PCT},
                     [36, 12, 18, 20, 12],
                     note="Belirtilmemiş = iptal nedeni kaydedilmemiş. Bu kalem en büyük kayıp kalemidir.")
    vessels = an.vessels_table(c)
    sheet_with_table("Gemiler", "Gemi bazında iptal oranı", vessels,
                     {"oran": PCT, "kayip": money}, [22, 14, 10, 12, 18])
    if weather_notes is not None and len(weather_notes):
        wx = an.weather_table(c, weather_notes)
        wx = wx[["tarih", "iptal", "hava", "emniyet", "deniz_trafigi", "iskele", "kayip", "durum", "metin"]]
        wx.columns = ["Tarih", "İptal", "Hava", "Emniyet", "Deniz trafiği", "İskele", "Kayıp (TL)",
                      "Uyum", "Hava durumu (haber kaynaklı)"]
        sheet_with_table("Hava Notları", "İptal günleri ve hava durumu (haber kaynaklı)", wx,
                         {"Kayıp (TL)": money}, [12, 10, 10, 10, 14, 10, 16, 18, 90],
                         note="Ölçüm verisi değildir: MGM/AKOM tahmin ve uyarılarından derlenmiştir.")

    # Tahmin sayfası: parametreler ve aylık tahmin
    P = an.default_params(c)
    fc = an.forecast_system(c, P)
    ws = wb.create_sheet("Tahmin")
    ws["A1"] = "2027 tahmini (basit model, varsayılan parametreler)"
    ws["A1"].font = F_T
    ws["A2"] = ("Yöntem: her ayın tahmini = bir yıl önceki aynı ayın değeri × büyüme. "
                "Parametreler Ocak–Ekim 2026 verisinden alınır.")
    ws["A2"].font = F_S
    params = [
        ("Sefer büyüme çarpanı (yıllık)", P["growth"], "0.00"),
        ("İptal oranı", P["cr"], PCT),
        ("Bilet fiyatı artışı", P["fare"], PCT),
        ("İade oranı (iptal tutarının)", P["ref"], PCT),
        ("Ortalama bilet (TL)", P["_base_fare"], TL2),
    ]
    _header(ws, 4, ["Parametre", "Değer"], [40, 18])
    for i, (lbl, v, fmt) in enumerate(params, 5):
        ws.cell(row=i, column=1, value=lbl).font = F_B
        cc = ws.cell(row=i, column=2, value=float(v))
        cc.number_format = fmt
        cc.font = F_B
    _write_df(ws, fc.drop(columns=["Tür"]), 12,
              {"Tamamlanan": "#,##0", "İptal": "#,##0", "Tamamlanan gelir (TL)": money, "Kayıp (TL)": money},
              [14, 14, 12, 22, 16])
    ws.column_dimensions["A"].width = 40

    # Notlar
    wn = wb.create_sheet("Notlar")
    wn.column_dimensions["A"].width = 120
    notes = [
        "VERİ STANDARTLAŞTIRMA NOTLARI",
        "1) Ham dosyadaki tam tekrar satırlar çıkarıldı.",
        "2) Bir rezervasyon (travelid) birden fazla satırda geçebilir (ödeme/iade hareketleri). Rezervasyon düzeyine indirildi.",
        "3) Ücret = rezervasyonun brüt ücreti. İade = rezervasyonun iade satırlarının toplamı, ücretle sınırlandırıldı.",
        "4) İptal: 'İptal edildi' ve 'İskele İptali' durumları. Her rezervasyonda tek durum vardır.",
        "5) Tarih: planlanan kalkış zamanı (iptallerde gerçek kalkış boş olduğu için).",
        "6) Hat: iki yönlü iskele çifti tek hat olarak birleştirildi.",
        "7) Kişisel veriler (yolcu adı, telefon, rezervasyon kodu vb.) çıktıda yer almaz.",
        "",
        "FİNANSAL TANIMLAR",
        "Gerçekleşen net gelir = Tamamlanan seferlerin ücreti + iptallerde işletmede kalan tutar.",
        "Kayıp = iptal edilen seferlerde müşteriye iade edilen tutar.",
        "Potansiyel ek gelir = kayıp (iptallerin olmadığı varsayımıyla).",
        "",
        "VERİ KALİTESİ UYARILARI",
        "İptallerin büyük çoğunluğunda neden kaydedilmemiş; neden analizi bu nedenle sınırlıdır.",
        "2023 ve 2026 kısmi yıllardır.",
    ]
    for i, t in enumerate(notes, 1):
        cell = wn.cell(row=i, column=1, value=t)
        cell.font = F_BB if (t and t.isupper()) else F_B
        cell.alignment = Alignment(wrap_text=True, vertical="top")

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
