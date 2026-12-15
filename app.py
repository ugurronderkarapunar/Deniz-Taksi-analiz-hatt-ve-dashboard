"""Deniz Taksi – Streamlit dashboard.

Çalıştırma:
    streamlit run app.py

Veri kaynağı (öncelik sırasıyla):
  1. Kenar çubuğuna yüklenen ham Excel dosyası (aynı işleme hattı çalışır),
  2. Kenar çubuğuna yüklenen temiz CSV (temiz_veri.csv.gz),
  3. data/processed/temiz_veri.csv.gz (run_pipeline.py üretir).
"""
from __future__ import annotations

import pathlib

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from pipeline import analysis as an
import json

from pipeline.clean import MappingError, build_clean, identity_mapping, load_clean_csv, read_raw, resolve_mapping, to_internal
from pipeline.excel_export import build_workbook
from pipeline.quality import ACTION_LABELS, ACTIONS_BY_KIND, apply_rules, default_rules, duplicate_count, kind_of, profile, validate_rules
from pipeline.schema import FIELD_LABELS, FIELDS

ROOT = pathlib.Path(__file__).resolve().parent
PROCESSED = ROOT / "data" / "processed" / "temiz_veri.csv.gz"
WEATHER = ROOT / "data" / "weather_notes.csv"
RED, TEAL, NAVY, AMBER, INDIGO = "#e0565b", "#0f9d8a", "#1f3a5f", "#f2a33a", "#4f6bed"

st.set_page_config(page_title="Deniz Taksi – Sefer ve Gelir Dashboard", page_icon="🚢", layout="wide")


# ------------------------------------------------------------------ veri

@st.cache_data(show_spinner="Ham veri okunuyor…")
def raw_from_upload(file_bytes: bytes) -> pd.DataFrame:
    import io
    return read_raw(io.BytesIO(file_bytes))


@st.cache_data(show_spinner="Veri işleniyor…")
def clean_from_raw(raw: pd.DataFrame, mapping_items: tuple) -> pd.DataFrame:
    return build_clean(raw, dict(mapping_items))


@st.cache_data(show_spinner=False)
def clean_from_csv_bytes(file_bytes: bytes) -> pd.DataFrame:
    import io
    df = pd.read_csv(io.BytesIO(file_bytes), parse_dates=["tarih"], compression="infer")
    df["sefer_id"] = df["sefer_id"].astype(str)
    return df


@st.cache_data(show_spinner=False)
def load_default() -> pd.DataFrame | None:
    if PROCESSED.exists():
        return load_clean_csv(str(PROCESSED))
    return None


@st.cache_data(show_spinner=False)
def load_notes() -> pd.DataFrame:
    return pd.read_csv(WEATHER) if WEATHER.exists() else pd.DataFrame(columns=["tarih", "durum", "metin"])


@st.cache_data(show_spinner="Excel hazırlanıyor…")
def excel_bytes(clean: pd.DataFrame) -> bytes:
    return build_workbook(clean, load_notes())


def get_clean() -> pd.DataFrame | None:
    st.sidebar.header("Veri")
    up = st.sidebar.file_uploader("Ham Excel (.xlsx) veya temiz CSV", type=["xlsx", "csv", "gz"])
    if up is not None:
        data = up.getvalue()
        if up.name.lower().endswith(".xlsx"):
            return clean_from_uploaded_excel(data)
        return clean_from_csv_bytes(data)
    df = load_default()
    if df is None:
        st.info("Veri bulunamadı. Kenar çubuğundan ham Excel dosyasını yükleyin veya "
                "`python run_pipeline.py data/raw/<dosya>.xlsx` komutunu çalıştırın.")
    else:
        st.sidebar.caption(f"Kaynak: data/processed/temiz_veri.csv.gz · {len(df):,} sefer")
    return df


def clean_from_uploaded_excel(data: bytes) -> pd.DataFrame | None:
    """Yüklenen Excel'i işler: kolon eşleştirme, veri temizliği, sonra sefer düzeyi tablo."""
    raw = raw_from_upload(data)
    try:
        resolve_mapping(raw, st.session_state.get("user_map"))
    except MappingError as e:
        return mapping_prompt(raw, e)
    internal = to_internal(raw, st.session_state.get("user_map"))
    rules = st.session_state.get("rules", default_rules())
    return cleaning_panel(internal, rules)


def mapping_prompt(raw: pd.DataFrame, e: MappingError) -> None:
    st.error(f"Dosyadaki kolonlar tanınamadı. Eksik alanları aşağıdan seçin: {', '.join(FIELD_LABELS.get(m, m) for m in e.missing)}")
    st.sidebar.markdown("**Kolon eşleştirme**")
    options = [""] + list(raw.columns)
    chosen = dict(st.session_state.get("user_map", {}))
    for field in FIELDS:
        if field in e.missing or field in chosen:
            current = chosen.get(field, "")
            idx = options.index(current) if current in options else 0
            pick = st.sidebar.selectbox(FIELD_LABELS.get(field, field), options, index=idx, key=f"map_{field}")
            if pick:
                chosen[field] = pick
            else:
                chosen.pop(field, None)
    if st.sidebar.button("Eşleştirmeyi uygula"):
        st.session_state["user_map"] = chosen
        st.rerun()
    return None


@st.cache_data(show_spinner="Temizlik uygulanıyor…")
def run_cleaning(internal: pd.DataFrame, rules_json: str):
    rules = json.loads(rules_json)
    cleaned, log = apply_rules(internal, rules)
    clean = build_clean(cleaned, identity_mapping(cleaned))
    return cleaned, log, clean


def cleaning_panel(internal: pd.DataFrame, rules: dict) -> pd.DataFrame | None:
    """Veri temizliği bölümü: profil, kurallar formu, günlük ve indirmeler."""
    with st.expander("Veri temizliği ve standartlaştırma", expanded=True):
        st.caption("Ham veri üzerinde kuralları seçin, 'Temizliği uygula' deyin. Dashboard ve Excel çıktısı "
                   "bu temiz veriyi kullanır. Varsayılan kurallar önceki sonuçları aynen üretir.")
        st.markdown("**Profil (ham veri)**")
        st.dataframe(profile(internal), use_container_width=True, hide_index=True)
        st.caption(f"Tam tekrar satır sayısı (kullanılan alanlara göre): {duplicate_count(internal):,}")

        present = [f for f in FIELDS if f in internal.columns]
        with st.form("cleaning_form"):
            c1, c2 = st.columns(2)
            dup = c1.checkbox("Tam tekrar satırları sil", value=rules.get("drop_duplicates", True))
            std = c2.checkbox("Metinleri standartlaştır (boşluk, büyük/küçük harf)",
                              value=rules.get("standardize_text", True))
            numeric_present = [f for f in present if kind_of(f) == "numeric"]
            neg = st.multiselect("Negatif değerleri boş say (sayısal alanlar)", numeric_present,
                                 default=[f for f in rules.get("negative_to_nan", []) if f in numeric_present],
                                 format_func=lambda f: FIELD_LABELS.get(f, f))
            st.markdown("**Eksik değer işlemi, alan bazında**")
            new_cols = {}
            cur_cols = rules.get("columns", {})
            grid = st.columns(3)
            for i, field in enumerate(present):
                allowed = ACTIONS_BY_KIND[kind_of(field)]
                cfg = cur_cols.get(field, {"action": "keep"})
                cur_action = cfg.get("action", "keep") if cfg.get("action", "keep") in allowed else "keep"
                with grid[i % 3]:
                    action = st.selectbox(FIELD_LABELS.get(field, field), allowed,
                                          index=allowed.index(cur_action),
                                          format_func=lambda a: ACTION_LABELS[a], key=f"act_{field}")
                    value = None
                    if action == "const":
                        raw_val = st.text_input("Sabit değer", value=str(cfg.get("value", "")), key=f"val_{field}")
                        if kind_of(field) == "numeric":
                            try:
                                value = float(raw_val.replace(",", "."))
                                value = int(value) if value.is_integer() else value
                            except ValueError:
                                value = 0
                        else:
                            value = raw_val
                    new_cols[field] = {"action": action} if value is None else {"action": action, "value": value}
            submitted = st.form_submit_button("Temizliği uygula")

        if submitted:
            new_rules = {"drop_duplicates": dup, "standardize_text": std, "negative_to_nan": neg, "columns": new_cols}
            warnings = validate_rules(new_rules)
            if warnings:
                st.warning("; ".join(warnings))
            st.session_state["rules"] = new_rules
            st.rerun()

        cols_btn = st.columns(2)
        cols_btn[0].download_button("Kuralları indir (JSON)", json.dumps(rules, ensure_ascii=False, indent=2),
                                    file_name="temizlik_kurallari.json", mime="application/json")
        up = cols_btn[1].file_uploader("Kural dosyası yükle (JSON)", type=["json"], key="rules_upload")
        if up is not None:
            st.session_state["rules"] = json.loads(up.getvalue().decode("utf-8"))
            st.rerun()

        cleaned, log, clean = run_cleaning(internal, json.dumps(rules, sort_keys=True))
        st.markdown("**Temizlik günlüğü**")
        for line in log:
            st.markdown(f"- {line}")
        st.caption(f"Temiz sefer sayısı: {len(clean):,}")
        st.download_button("Temiz ham veriyi CSV indir (sefer düzeyi değil)",
                           cleaned.to_csv(index=False).encode("utf-8-sig"),
                           file_name="temiz_ham_veri.csv", mime="text/csv")
    return clean


# ------------------------------------------------------------------ yardımcılar

def fmt_tl(x: float) -> str:
    return f"{x:,.0f}".replace(",", ".") + " ₺"


def fmt_m(x: float) -> str:
    return f"{x/1e6:,.2f} M ₺".replace(",", "X").replace(".", ",").replace("X", ".")


def fmt_int(x) -> str:
    return f"{int(round(x)):,}".replace(",", ".")


def pct(x: float) -> str:
    return f"{x*100:,.1f}%".replace(",", "X").replace(".", ",").replace("X", ".")


def delta_txt(cur: float, prev: float | None, is_pp: bool = False) -> str | None:
    if prev is None or prev == 0:
        return None
    if is_pp:
        d = (cur - prev) * 100
        return f"{d:+.1f} puan".replace(".", ",")
    return f"{(cur - prev) / prev * 100:+.1f}%".replace(".", ",")


def plot_layout(fig: go.Figure, height: int = 340) -> go.Figure:
    fig.update_layout(height=height, margin=dict(l=10, r=10, t=30, b=10), legend=dict(orientation="h", y=1.1),
                      plot_bgcolor="white", paper_bgcolor="white", font=dict(family="Arial"))
    fig.update_yaxes(gridcolor="#eef1f7")
    return fig


# ------------------------------------------------------------------ bölümler

def header(c_all: pd.DataFrame):
    s = an.summary(c_all)
    st.markdown(
        f"<h2 style='margin-bottom:0'>Deniz Taksi · Sefer, İptal ve Gelir Dashboard</h2>"
        f"<div style='color:#6b7385'>{s['bas']} – {s['son']} · {fmt_int(s['sefer'])} sefer · "
        f"{fmt_int(s['hat_sayisi'])} hat · {fmt_int(s['gun_sayisi'])} çalışma günü</div>",
        unsafe_allow_html=True)


def kpis(c_all: pd.DataFrame, year: str):
    cur = an.summary(c_all if year == "Tümü" else c_all[c_all.yil == int(year)])
    prev = None
    if year != "Tümü" and (c_all.yil == int(year) - 1).any():
        prev = an.summary(c_all[c_all.yil == int(year) - 1])
    cols = st.columns(4)
    cols[0].metric("Toplam sefer", fmt_int(cur["sefer"]),
                   f"{cur['tamam']:,} tamamlandı".replace(",", "."))
    cols[1].metric("Tamamlanan gelir", fmt_m(cur["gelir"]),
                   delta_txt(cur["gelir"], prev["gelir"] if prev else None))
    cols[2].metric("İptal edilen sefer", fmt_int(cur["iptal"]),
                   delta_txt(cur["oran"], prev["oran"] if prev else None, is_pp=True) if prev else f"oran {pct(cur['oran'])}",
                   delta_color="inverse")
    cols[3].metric("İşletme kaybı (iade)", fmt_m(cur["kayip"]),
                   delta_txt(cur["kayip"], prev["kayip"] if prev else None), delta_color="inverse")
    cols = st.columns(4)
    cols[0].metric("İptal tutarı (brüt)", fmt_m(cur["iptal_tutari"]),
                   delta_txt(cur["iptal_tutari"], prev["iptal_tutari"] if prev else None))
    cols[1].metric("İptallerde kalan", fmt_m(cur["tutulan"]))
    cols[2].metric("Gerçekleşen net gelir", fmt_m(cur["net_gelir"]),
                   delta_txt(cur["net_gelir"], prev["net_gelir"] if prev else None))
    cols[3].metric("Kaybı önleseydi ek gelir", fmt_m(cur["kayip"]),
                   f"potansiyel {fmt_m(cur['potansiyel'])}")
    if year != "Tümü" and year in ("2023", "2026"):
        st.caption("Bu yıl kısmi yıldır; önceki yıl karşılaştırması yanıltıcı olabilir.")


def charts_top(c: pd.DataFrame, c_all: pd.DataFrame, year: str):
    left, right = st.columns(2)
    m = an.monthly_table(c)
    fig = go.Figure()
    fig.add_bar(x=m["Yıl-Ay"], y=m["Tamamlanan"], name="Tamamlanan", marker_color=TEAL)
    fig.add_bar(x=m["Yıl-Ay"], y=m["İptal"], name="İptal", marker_color=RED)
    fig.update_layout(barmode="stack")
    left.subheader("Aylık seferler")
    left.plotly_chart(plot_layout(fig), use_container_width=True)

    lines = an.lines_table(c).head(10)
    fig = go.Figure()
    fig.add_bar(y=lines["Hat"], x=lines["Tamamlanan"], name="Tamamlanan", orientation="h", marker_color=NAVY)
    fig.add_bar(y=lines["Hat"], x=lines["İptal"], name="İptal", orientation="h", marker_color=AMBER)
    fig.update_layout(barmode="stack")
    fig.update_yaxes(autorange="reversed")
    right.subheader("En çok sefer yapılan 10 hat")
    right.plotly_chart(plot_layout(fig), use_container_width=True)


def charts_mid(c_all: pd.DataFrame):
    left, right = st.columns(2)
    r = an.reasons_table(c_all)
    r = r[r["Kayıp (TL)"] > 0]
    fig = go.Figure(go.Bar(
        y=r["İptal nedeni"], x=(r["Kayıp (TL)"] / 1e6).round(2), orientation="h",
        marker_color=["#b9c1d3" if n == "Belirtilmemiş" else RED for n in r["İptal nedeni"]],
        text=[f"{fmt_int(n)} sefer" for n in r["İptal"]], textposition="auto"))
    fig.update_yaxes(autorange="reversed")
    fig.update_xaxes(title="Milyon ₺")
    left.subheader("İptal nedenlerine göre kayıp")
    left.caption("Tüm dönem. 'Belirtilmemiş' en büyük kalem: kayıt sorunu.")
    left.plotly_chart(plot_layout(fig), use_container_width=True)

    wd = an.weekday_table(c_all)
    fig = go.Figure(go.Bar(x=wd.haftanin_gunu, y=wd.iptal_orani * 100,
                           marker_color=[INDIGO if g in ("Cmt", "Paz") else "#9aa6c4" for g in wd.haftanin_gunu],
                           text=[f"{v*100:.1f}%" for v in wd.iptal_orani], textposition="outside"))
    fig.update_yaxes(ticksuffix="%")
    right.subheader("Haftanın gününe göre iptal oranı")
    right.caption("Tüm dönem.")
    right.plotly_chart(plot_layout(fig), use_container_width=True)


def weekly_section(c: pd.DataFrame):
    w = an.weekly_table(c)
    notes = load_notes()
    hover = []
    for start in w.hafta_baslangic:
        end = start + pd.Timedelta(days=6)
        rows = notes[(pd.to_datetime(notes.tarih) >= start) & (pd.to_datetime(notes.tarih) <= end)]
        hover.append("<br>".join(f"Hava {r.tarih}: {r.durum}" for r in rows.itertuples()) or "")
    fig = go.Figure()
    fig.add_bar(x=w.hafta_baslangic, y=w.iptal, name="İptal (sefer)", marker_color=RED,
                customdata=hover, hovertemplate="%{x|%d %b %Y}<br>İptal: %{y}<br>%{customdata}<extra></extra>")
    fig.add_scatter(x=w.hafta_baslangic, y=w.iptal_orani * 100, name="İptal oranı (%)", yaxis="y2",
                    mode="lines", line=dict(color=NAVY))
    fig.update_layout(yaxis2=dict(overlaying="y", side="right", ticksuffix="%", showgrid=False))
    st.subheader("Haftalık iptal ve oran")
    st.caption("Üzerine gelince o haftadaki hava uyarılı günler görünür (haber kaynaklı, ölçüm değil).")
    st.plotly_chart(plot_layout(fig, 360), use_container_width=True)


def heat_section(c: pd.DataFrame):
    tot, can = an.heat_matrix(c)
    rate = (can / tot.replace(0, np.nan)).fillna(0)
    text = [[f"{int(round(v*100))}" if tot.iloc[i, j] else "" for j, v in enumerate(rate.iloc[i])]
            for i in range(rate.shape[0])]
    hover = [[f"{tot.index[i]} {j}:00 · {tot.iloc[i, j]} sefer · {can.iloc[i, j]} iptal ({rate.iloc[i, j]*100:.1f}%)"
              for j in range(rate.shape[1])] for i in range(rate.shape[0])]
    fig = go.Figure(go.Heatmap(z=rate.values * 100, x=[f"{h}:00" for h in rate.columns], y=rate.index,
                               colorscale=[[0, "#f4f6fb"], [1, RED]], zmin=0, zmax=30,
                               text=text, texttemplate="%{text}", hovertext=hover, hoverinfo="text",
                               colorbar=dict(title="%")))
    st.subheader("Saat × gün iptal ısı haritası")
    st.caption("Hücre sayısı iptal yüzdesidir. Seçili yıla göre güncellenir.")
    st.plotly_chart(plot_layout(fig, 320), use_container_width=True)


def lines_section(c: pd.DataFrame, year: str):
    st.subheader("Hatlar")
    q = st.text_input("Hat ara", placeholder="ör. Bostancı, Büyükada")
    tbl = an.lines_table(c)
    if q:
        tbl = tbl[tbl["Hat"].str.contains(q, case=False, regex=False)]
    show = tbl.copy()
    show["İptal oranı"] = show["İptal oranı"] * 100
    st.dataframe(
        show, use_container_width=True, hide_index=True, height=420,
        column_config={
            "İptal oranı": st.column_config.ProgressColumn("İptal oranı", format="%.1f%%", min_value=0, max_value=30),
            "Tamamlanan gelir (TL)": st.column_config.NumberColumn(format="%d ₺"),
            "Kayıp (TL)": st.column_config.NumberColumn(format="%d ₺"),
        })
    st.download_button("CSV indir (filtreli liste)", tbl.to_csv(index=False, sep=";").encode("utf-8-sig"),
                       file_name=f"hatlar_{year}.csv", mime="text/csv")


def reasons_year_section(c_all: pd.DataFrame):
    st.subheader("Neden kayıt kalitesi (yıl bazında)")
    st.caption("İptal nedeni boş (Belirtilmemiş) kayıtların payı. Kayıplar TL cinsindendir.")
    t = an.reasons_by_year(c_all).copy()
    t["Boş oranı"] = t["Boş oranı"] * 100
    st.dataframe(t, use_container_width=True, hide_index=True,
                 column_config={"Boş oranı": st.column_config.NumberColumn(format="%.1f%%"),
                                "Boş nedenli kayıp (TL)": st.column_config.NumberColumn(format="%d ₺"),
                                "Toplam kayıp (TL)": st.column_config.NumberColumn(format="%d ₺")})


def weather_section(c_all: pd.DataFrame):
    st.subheader("İptal olan günler ve hava durumu")
    st.warning("Dosyada hava durumu verisi yoktur. Aşağıdaki bilgiler haberlerdeki MGM/AKOM tahmin ve "
               "uyarılarından derlenmiştir; ölçülmüş istasyon verisi değildir. Tahminler iptal sayısını her zaman "
               "açıklamaz; 'Uyumsuz' günlerde iptal nedeni operasyonel olabilir.")
    wx = an.weather_table(c_all, load_notes())
    show = wx[["tarih", "iptal", "hava", "emniyet", "deniz_trafigi", "iskele", "kayip", "durum", "metin"]].copy()
    show.columns = ["Tarih", "İptal", "Hava", "Emniyet", "Deniz trafiği", "İskele", "Kayıp (TL)", "Uyum",
                    "Hava durumu (haber kaynaklı)"]
    st.dataframe(show, use_container_width=True, hide_index=True,
                 column_config={"Kayıp (TL)": st.column_config.NumberColumn(format="%d ₺"),
                                "Hava durumu (haber kaynaklı)": st.column_config.TextColumn(width="large")})


def vessels_section(c_all: pd.DataFrame):
    st.subheader("Gemiler (iptal oranına göre)")
    v = an.vessels_table(c_all).copy()
    v["oran"] = v["oran"] * 100
    st.dataframe(v, use_container_width=True, hide_index=True,
                 column_config={"oran": st.column_config.NumberColumn("İptal oranı", format="%.1f%%"),
                                "kayip": st.column_config.NumberColumn("Kayıp (TL)", format="%d ₺")})


# ------------------------------------------------------------------ tahmin

FC_KEYS = {"growth": "fc_growth", "cr": "fc_cr", "fare": "fc_fare", "ref": "fc_ref"}


SLIDER_BOUNDS = {"growth": (0.2, 2.0), "cr": (0.0, 50.0), "fare": (-30, 100), "ref": (0, 100)}


def _clamp(name: str, v: float) -> float:
    """Slider sınırının dışına çıkan varsayılanı sınıra çeker (StreamlitValueBelowMinError'ı önler)."""
    lo, hi = SLIDER_BOUNDS[name]
    return min(max(v, lo), hi)


def set_params(p: dict):
    # Değerler slider birimlerinde (çarpan, yüzde) yazılır ve sınırlara sıkıştırılır.
    st.session_state[FC_KEYS["growth"]] = float(round(_clamp("growth", p["growth"]), 2))
    st.session_state[FC_KEYS["cr"]] = float(round(_clamp("cr", p["cr"] * 100), 1))
    st.session_state[FC_KEYS["fare"]] = int(round(_clamp("fare", p["fare"] * 100)))
    st.session_state[FC_KEYS["ref"]] = int(round(_clamp("ref", p["ref"] * 100)))


def forecast_section(c_all: pd.DataFrame):
    st.subheader("2027 tahmini (basit model)")
    st.caption("Yöntem: her ayın tahmini, bir yıl önceki aynı ayın değerinin büyüme çarpanıyla çarpılmasıyla bulunur. "
               "Mevsimsellik korunur. Operasyon, hava ve fiyat değişiklikleri hesaba katılmaz.")
    D = an.default_params(c_all)
    if FC_KEYS["growth"] not in st.session_state:
        set_params(D)

    b1, b2, b3, b4 = st.columns(4)
    b1.button("Temel", on_click=set_params, args=(D,), use_container_width=True)
    b2.button("İyimser", on_click=set_params, args=(an.scenario(D, "iyi"),), use_container_width=True)
    b3.button("Kötümser", on_click=set_params, args=(an.scenario(D, "kotu"),), use_container_width=True)
    b4.button("Varsayılana dön", on_click=set_params, args=(D,), use_container_width=True)

    s1, s2, s3, s4 = st.columns(4)
    growth = s1.slider("Sefer büyüme çarpanı (yıllık)", *SLIDER_BOUNDS["growth"], step=0.01, key=FC_KEYS["growth"])
    cr = s2.slider("İptal oranı (%)", *SLIDER_BOUNDS["cr"], step=0.1, key=FC_KEYS["cr"])
    fare = s3.slider("Bilet fiyatı artışı (%)", *SLIDER_BOUNDS["fare"], step=1, key=FC_KEYS["fare"])
    ref = s4.slider("İade oranı (iptal tutarının %)", *SLIDER_BOUNDS["ref"], step=1, key=FC_KEYS["ref"])
    P = {**D, "growth": growth, "cr": cr / 100, "fare": fare / 100, "ref": ref / 100}

    tot = an.forecast_totals(c_all, P)
    k = st.columns(5)
    k[0].metric("2026 yıl sonu tahmini sefer", fmt_int(tot["t26_yil_sonu"]))
    k[1].metric("2027 tahmini tamamlanan", fmt_int(tot["t27"]), f"çarpan {growth:.2f}".replace(".", ","))
    k[2].metric("2027 tahmini gelir", fmt_m(tot["gelir27"]), f"bilet {fmt_int(tot['fare'])} ₺")
    denom = tot["t27"] + tot["i27"]  # sıfıra bölmeyi önle (ör. veri eksik ya da tahmin 0 çıkarsa)
    iptal_oran = f"oran {pct(tot['i27'] / denom)}" if denom > 0 else "oran hesaplanamadı"
    k[3].metric("2027 tahmini iptal", fmt_int(tot["i27"]), iptal_oran)
    k[4].metric("2027 tahmini kayıp", fmt_m(tot["k27"]))

    m = an.monthly_table(c_all)
    actual = m[m["Yıl-Ay"] >= "2025-01"]
    fc = an.forecast_system(c_all, P)
    last = actual.iloc[-1]
    fig = go.Figure()
    fig.add_scatter(x=actual["Yıl-Ay"], y=actual["Tamamlanan"], name="Gerçek tamamlanan",
                    mode="lines+markers", line=dict(color=TEAL))
    fig.add_scatter(x=[last["Yıl-Ay"]] + fc["Yıl-Ay"].tolist(),
                    y=[last["Tamamlanan"]] + fc["Tamamlanan"].tolist(),
                    name="Tahmin tamamlanan", mode="lines+markers", line=dict(color=TEAL, dash="dash"))
    fig.add_scatter(x=actual["Yıl-Ay"], y=actual["İptal"], name="Gerçek iptal",
                    mode="lines+markers", line=dict(color=RED))
    fig.add_scatter(x=[last["Yıl-Ay"]] + fc["Yıl-Ay"].tolist(),
                    y=[last["İptal"]] + fc["İptal"].tolist(),
                    name="Tahmin iptal", mode="lines+markers", line=dict(color=RED, dash="dash"))
    st.plotly_chart(plot_layout(fig, 360), use_container_width=True)
    st.caption("Sınırlar: 2023 ve 2026 kısmi yıl olduğu için büyüme Ocak–Ekim 2026 / Ocak–Ekim 2025 "
               "karşılaştırmasından alınır.")

    st.markdown("**Hat tahmini**")
    hat = st.selectbox("Hat seçin (boş bırakılırsa tüm sistem)", [""] + sorted(c_all.hat.unique().tolist()))
    if hat:
        lf = an.forecast_line(c_all, hat, P)
        if lf is None:
            st.info("Bu hat için 2026 verisi yok.")
        else:
            cols = st.columns(4)
            cols[0].metric("Hat 2027 tamamlanan", fmt_int(lf["tamam"]),
                           f"büyüme {lf['growth']:.2f}".replace(".", ","))
            cols[1].metric("Hat 2027 iptal", fmt_int(lf["iptal"]), f"oran {pct(P['cr'])}")
            cols[2].metric("Hat 2027 gelir", fmt_m(lf["gelir"]), f"bilet {fmt_int(lf['fare'])} ₺")
            cols[3].metric("Hat 2027 kayıp", fmt_m(lf["kayip"]))
            st.caption("Hat kendi 2026 Ocak–Ekim verisini 12 aya çevirir; mevsimsellik düz varsayılır.")


# ------------------------------------------------------------------ ana akış

def main():
    clean = get_clean()
    if clean is None:
        return
    header(clean)

    st.markdown("---")
    years = ["Tümü"] + sorted(str(y) for y in clean.yil.unique())
    year = st.radio("Yıl", years, horizontal=True, label_visibility="collapsed")
    c = clean if year == "Tümü" else clean[clean.yil == int(year)]

    kpis(clean, year)
    charts_top(c, clean, year)
    charts_mid(clean)
    weekly_section(c)
    heat_section(c)
    lines_section(c, year)
    reasons_year_section(clean)
    forecast_section(clean)
    weather_section(clean)
    vessels_section(clean)

    st.markdown("---")
    if st.button("Excel çıktısını hazırla"):
        st.session_state["xlsx_bytes"] = excel_bytes(clean)
    if "xlsx_bytes" in st.session_state:
        st.download_button("Excel çıktısını indir (tüm veri)", st.session_state["xlsx_bytes"],
                           file_name="Deniz_Taksi_Temiz_Veri_ve_Analiz.xlsx",
                           mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    st.caption("Kaynak: Deniz Taksi ham verisi. Veri rezervasyon düzeyinde birleştirilmiştir. "
               "Kişisel veriler (yolcu adı, telefon, rezervasyon kodu) çıktı ve dashboard'da yer almaz.")


main()
