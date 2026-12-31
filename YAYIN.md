# Yayına alma

Bu uygulamayı kod yazmadan yayına almak için aşağıdaki adımları sırayla yapın. Bir adım bitmeden sonrakine geçmeyin.

## 1. Supabase hesabı

1. Tarayıcıda [https://supabase.com](https://supabase.com) adresini açın.
2. **Start your project** ile hesap açın. GitHub ile giriş yapabilirsiniz.
3. **New project** deyin.
4. Proje adı: `gemi-planlama`.
5. Veritabanı şifresini bir yere kaydedin. Bu şifre uygulama ekranına yazılmaz.
6. Bölge olarak size yakın bir yer seçin (ör. Frankfurt).
7. Proje hazır olana kadar bekleyin.

## 2. Tabloları kurma

1. Sol menüden **SQL Editor** açın.
2. **New query** deyin.
3. Bu depodaki `supabase/migrations/001_schema.sql` dosyasını bilgisayarınızda açın, tümünü kopyalayın.
4. SQL Editor'e yapıştırın ve **Run** deyin.
5. Ardından `supabase/migrations/002_kayit_guvenligi.sql` dosyasını aynı şekilde çalıştırın.
6. Son olarak `supabase/migrations/003_unvan_belirsiz.sql` dosyasını çalıştırın. Bu dosya, ünvanı Excel'de yazmayan izincinin ünvan seçilene kadar atanmamasını sağlar.
7. Yeşil başarı yazısı görmelisiniz.

## 3. Herkese açık kaydı kapatma

1. Sol menüden **Authentication** → **Providers** → **Email** açın.
2. **Enable sign ups** seçeneğini kapatın.
3. Kaydedin.

Böylece siteye kendi kendine üye olunamaz.

## 4. İki kullanıcı açma

1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. Planlayıcı için e-posta ve şifre yazın. **Auto Confirm User** işaretli olsun.
3. Aynı şekilde izleyici kullanıcısını açın.
4. **SQL Editor** içinde, e-postaları kendi yazdığınız adreslerle değiştirerek şunu çalıştırın:

```sql
insert into profiller (id, eposta, rol)
select id, email, 'planlayici' from auth.users where email = 'PLANLAYICI_EPOSTA';

insert into profiller (id, eposta, rol)
select id, email, 'izleyici' from auth.users where email = 'IZLEYICI_EPOSTA';
```

Planlayıcı her şeyi yapar. İzleyici yalnız görür.

## 5. Anahtarları alma

1. **Project Settings** → **API** açın.
2. **Project URL** değerini kopyalayın.
3. **anon public** anahtarını kopyalayın. Bu anahtar tarayıcıya gidebilir.
4. **service_role** anahtarını kopyalamayın ve hiçbir yere yapıştırmayın. Bu anahtar uygulamada kullanılmaz.

## 6. Siteyi Vercel'e koyma

1. [https://vercel.com](https://vercel.com) adresinde hesap açın.
2. **Add New** → **Project** deyin.
3. Bu GitHub deposunu seçin. Dal olarak önce `dev` seçin.
4. **Environment Variables** bölümüne şunları ekleyin:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon public anahtar
5. `PLANLAMA_DEMO` eklemeyin. Demo yalnız deneme içindir.
6. **Deploy** deyin.
7. Açılan adresi telefonunuzda deneyin. Giriş ekranı gelmeli.

## 7. Gerçek veriyi yükleme

1. Planlayıcı hesabıyla giriş yapın.
2. **Ayarlar** sayfasında Excel dosyasını seçin.
3. Özeti okuyun. Benzer ad varsa doğru kişiyle eşleştirin.
4. **Onayla ve yükle** deyin.

Gerçek adlar, izinler ve cezalar yalnız bu ekrandan girilir. Kodun içine yazılmaz.

## 8. Canlıya alma

`dev` dalında denedikten ve sorun görmedikten sonra değişiklik `main` dalına alınır. Vercel'de canlı site `main` dalına bağlanır.
