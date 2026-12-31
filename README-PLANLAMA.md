# Gemi personeli izin ve nöbet planlama

Türkçe arayüzlü planlama uygulaması. Kural motoru `lib/planning` altındadır.

Eski sefer analizi dosyaları (`app.py`, `pipeline/`) bu depoda durmaya devam eder. Planlama uygulaması ayrı çalışır.

## Deneme

```bash
npm install
PLANLAMA_DEMO=1 npm run dev
```

Tarayıcı: http://localhost:3000

- Planlayıcı: `planlayici@ornek.local` / `Planlama123!`
- İzleyici: `izleyici@ornek.local` / `Izleme123!`

Deneme verisi uydurma adlardan oluşur.

## Test

```bash
npm test
```

## Canlı kurulum

Adımlar `YAYIN.md` dosyasındadır. Gerçek personel verisi yalnız Excel yükleme ekranından girer.

## Dal düzeni

Çalışma `dev` dalında yürür. `main` dalına yalnız test edilmiş sürüm alınır.
