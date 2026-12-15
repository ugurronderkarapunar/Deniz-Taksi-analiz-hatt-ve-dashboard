# Deniz Taksi – Sefer, İptal ve Gelir Analizi

Ham sefer verisini temizler, iptal ve gelir analizini yapar, standartlaştırılmış
Excel çıktısını üretir ve Streamlit dashboard'u çalıştırır. Aynı kod her yeni
veri dosyası için aynı çıktıyı verir; yeniden soru sormaya gerek yoktur.

## Yapı

```
app.py                  Streamlit dashboard
run_pipeline.py         Ham Excel → temiz veri → Excel çıktısı
pipeline/clean.py       Temizleme kuralları (tekrar çıkarma, rezervasyon birleştirme, iade sınırı)
pipeline/analysis.py    Özet tablolar, iptal analizi, haftalık/ısı, tahmin (sistem ve hat)
pipeline/excel_export.py Excel çalışma kitabı (Özet, Yıllık, Aylık, Hatlar, İptal Nedenleri, ...)
data/weather_notes.csv  Haber kaynaklı hava notları (elle derlenir, ölçüm değildir)
tests/                  Temizleme ve toplam kontrolleri (pytest)
```

## Kurulum

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## Kolon adları

Her dosyanın kolon adları farklı olabilir. Hat, kalkış/varış iskelesi, ücret, tarih
gibi zorunlu alanlar `pipeline/schema.py` içinde Türkçe ve İngilizce olası adlarıyla
tanımlıdır; ad eşleşmesi büyük/küçük harf ve Türkçe karakter farklarından etkilenmez.

- Eşleşmezse dashboard kenar çubuğunda seçim kutuları gösterir.
- Komut satırında eşleştirmeyi elle vermek için bir JSON dosyası kullanın:
  ```json
  {"sefer_id": "Rezervasyon No", "ucret": "Tutar", "tarih": "Kalkış Zamanı"}
  ```
  ```bash
  python run_pipeline.py data/raw/DOSYA.xlsx --map eslestirme.json
  ```
- Kullanılan eşleştirme `data/column_map.json` dosyasına kaydedilir.
- Tanınmayan sefer durumları "tamamlandı" sayılır ve konsolda uyarı olarak yazılır.

## Veri temizliği

Dashboard'da ham Excel yüklediğinizde "Veri temizliği ve standartlaştırma" bölümü açılır:

- **Profil:** her alan için eksik değer, benzersiz değer, negatif değer ve en sık değerler.
- **Tam tekrar satırları silme:** kullanılan alanlara göre tekrar satırlar.
- **Metin standardizasyonu:** boşluk, büyük/küçük harf ve aynı yerin farklı yazımlarını (ör. "BOSTANCI", " Bostancı ") tek biçime getirir.
- **Eksik değerler, alan bazında:** olduğu gibi bırak, satırı sil, 0 ile doldur, sabit değerle doldur, medyan veya en sık değerle doldur (alanın türüne göre uygun seçenekler gösterilir).
- **Kuralları kaydetme ve yükleme:** kuralları JSON olarak indirip sonraki veri için tekrar yükleyebilirsiniz. Böylece her seferinde aynı standart uygulanır.
- **Temiz ham veriyi CSV olarak indirme.**

Komut satırında: `python run_pipeline.py data/raw/DOSYA.xlsx --rules kurallar.json`

## Yeni veri geldiğinde

1. Ham Excel dosyasını `data/raw/` klasörüne koyun.
2. Hattı çalıştırın:
   ```bash
   python run_pipeline.py data/raw/DOSYA_ADI.xlsx
   ```
   Bu komut `data/processed/temiz_veri.csv.gz` ve `outputs/Deniz_Taksi_Temiz_Veri_ve_Analiz.xlsx` dosyalarını üretir.
3. Dashboard'u açın:
   ```bash
   streamlit run app.py
   ```
   Dashboard, işlenmiş veriyi otomatik okur. İsterseniz kenar çubuğundan ham Excel'i doğrudan yükleyebilirsiniz.

Testler:
```bash
pytest -q
```

## Dashboard'da neler var

- Yıl seçici (Tümü, 2023, 2024, 2025, 2026): KPI kartları önceki yıla göre değişimi gösterir.
- Aylık seferler, en çok sefer yapılan 10 hat, iptal nedenleri, haftanın gününe göre iptal oranı.
- Haftalık iptal grafiği (hover'da o haftanın hava uyarılı günleri), saat × gün ısı haritası.
- Hat tablosu: arama, sıralama, filtrelenmiş CSV indirme.
- Neden kayıt kalitesi (yıl bazında), gemiler, iptal olan günler ve hava notları.
- 2027 tahmini: büyüme, iptal oranı, bilet artışı ve iade oranı kaydırıcıları; Temel, İyimser, Kötümser senaryolar; hat seçerek hat tahmini.
- Excel çıktısını indirme düğmesi.

## Tanımlar

- **Sefer:** Bir rezervasyon (`travelid`). Ham dosyada bir sefer birden fazla satırda (ödeme ve iade hareketleri) geçer; burada tek satır sayılır.
- **Kayıp:** İptal edilen seferlerde müşteriye iade edilen tutar.
- **Potansiyel ek gelir:** İptaller olmasaydı kazanılacak tutar (kayba eşittir).
- **Hat:** İki yönlü iskele çifti (ör. Bostancı – Büyükada) tek hat sayılır.
- **Tahmin:** Her ayın tahmini, bir yıl önceki aynı ayın değerinin büyüme çarpanıyla çarpılmasıdır. Büyüme, Ocak–Ekim 2026 ile Ocak–Ekim 2025 karşılaştırmasından alınır. Basit bir modeldir; operasyon, hava ve fiyat değişikliklerini hesaba katmaz.

## Hava durumu hakkında

Ham veride hava durumu yoktur. `data/weather_notes.csv` dosyasındaki notlar haberlerdeki
MGM/AKOM tahmin ve uyarılarından derlenmiştir; ölçülmüş istasyon verisi değildir.
Yalnızca en çok iptal edilen günler kontrol edilmiştir. Yeni bir gün eklemek için CSV'ye satır ekleyin.

## Gizlilik

Ham veri yolcu adı, telefon ve rezervasyon kodu gibi kişisel bilgiler içerir.
`data/raw/` ve `data/processed/` klasörleri `.gitignore` ile repoya girmez. Çıktı
dosyalarında ve dashboard'da bu alanlar yer almaz. Repoya veri eklemeyin.

## Yayınlama (Streamlit)

Repo GitHub'a yüklendikten sonra [Streamlit Community Cloud](https://share.streamlit.io)
üzerinden bağlayabilirsiniz: "New app" → repo → ana dosya `app.py`. Ham veri ve işlenmiş
veri repoda yer almaz; bulut sürümünde veriyi kenar çubuğundan ham Excel olarak yüklersiniz.
