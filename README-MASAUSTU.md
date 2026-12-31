# Masaüstü yerine bakma

Bu program haftalık gemi planını yeniden yazmaz. Sabit personel izne çıkınca aynı ünvanda ve o vardiyaya uygun 3 kişi önerir. Siz birini seçersiniz.

## Açma

1. Bilgisayarda Node.js kurulu olsun.
2. Bu klasörde bir kez `npm install` çalıştırın.
3. Windows'ta `masaustu/ac.bat` dosyasına çift tıklayın.
4. Açılan pencerede **Excel yükle** ile `ANA PLANLAMA` dosyasını seçin.

Kayıtlar `masaustu/veri/plan.json` dosyasında kalır. Bu dosya depoya konmaz.

## Ne yapar

- İzin yazınca gemi boşluğunu gösterir.
- Aynı ünvan, uygun vardiya, izinde olmayan, vardiya çıkışında olmayan, hafta izninde olmayan ve başka gemiye yazılmamış kişilerden 3 öneri verir.
- Seçilen kişiyi aynı gün başka gemiye önermez.
- Seçimden sonra kimmin kimin yerine, hangi izin yüzünden gittiğini yazar.
- Gündüz 8-5 düzenindeki kişiyi ve 2 gündüzdeki izinciyi Kumkapı 8-5 listesine alır.
- 2 gece gününde, sabit geceden izne çıkan yoksa akşam nöbetini yazar.
- Özel durum işaretlenen kişiyi bu listelere almaz.
