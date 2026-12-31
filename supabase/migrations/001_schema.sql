-- Gemi personeli izin ve nöbet planlama
-- Supabase SQL Editor içinde bir kez çalıştırın.
-- Gerçek personel verisi bu dosyada yoktur.

create extension if not exists pgcrypto;

create table if not exists profiller (
  id uuid primary key references auth.users (id) on delete cascade,
  eposta text,
  rol text not null check (rol in ('planlayici', 'izleyici')),
  created_at timestamptz not null default now()
);

create table if not exists gemiler (
  id uuid primary key default gen_random_uuid(),
  ad text not null unique,
  tip text not null check (tip in ('DOLMUŞ', 'DENİZ TAKSİ')),
  tek_sabit_ekip boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists personel (
  id uuid primary key default gen_random_uuid(),
  ad text not null unique,
  unvan text not null check (unvan in ('Kaptan', 'Gemici')),
  kadro text not null check (kadro in ('sabit', 'izinci')),
  dongu_tipi text check (dongu_tipi in ('dongulu', 'sekiz_bes')),
  dongu_baslangic date,
  baslangic_mesaisi text,
  baslangic_mesai_saat numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists ekipler (
  id uuid primary key default gen_random_uuid(),
  gemi_id uuid not null references gemiler (id) on delete cascade,
  grup_no int not null check (grup_no between 1 and 3),
  kaptan_id uuid references personel (id) on delete set null,
  gemici_id uuid references personel (id) on delete set null,
  faz_baslangic date,
  unique (gemi_id, grup_no)
);

create table if not exists gunluk_kayitlar (
  id uuid primary key default gen_random_uuid(),
  personel_id uuid not null references personel (id) on delete cascade,
  tarih date not null,
  metin text not null,
  unique (personel_id, tarih)
);

create table if not exists izinler (
  id uuid primary key default gen_random_uuid(),
  personel_id uuid not null references personel (id) on delete cascade,
  baslangic date not null,
  bitis date not null,
  tur text not null,
  yazilan_gunler date[] not null default '{}',
  yerine_gunler date[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists cezalar (
  id uuid primary key default gen_random_uuid(),
  personel_id uuid not null references personel (id) on delete cascade,
  baslangic date not null,
  bitis date,
  aciklama text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists atamalar (
  id uuid primary key default gen_random_uuid(),
  tarih date not null,
  gemi_id uuid not null references gemiler (id) on delete cascade,
  vardiya text not null check (vardiya in ('SABAH', 'GECE')),
  gorev text not null check (gorev in ('Kaptan', 'Gemici')),
  giden_id uuid not null references personel (id) on delete cascade,
  kimin_yerine_id uuid references personel (id) on delete set null,
  neden text not null default '',
  elle boolean not null default false,
  unique (tarih, gemi_id, vardiya, gorev)
);

create table if not exists nobetler (
  id uuid primary key default gen_random_uuid(),
  tarih date not null,
  yer text not null check (yer in ('KUMKAPI', 'TERSANE', 'SABAH')),
  personel_id uuid not null references personel (id) on delete cascade,
  elle boolean not null default false
);

create table if not exists ayarlar (
  id int primary key default 1 check (id = 1),
  gemi_gorev_saat numeric not null default 3,
  nobet_saat numeric not null default 3,
  kumkapi_aksam int not null default 4,
  tersane_aksam int not null default 0
);

insert into ayarlar (id) values (1) on conflict (id) do nothing;

create table if not exists resmi_tatiller (
  id uuid primary key default gen_random_uuid(),
  tarih date not null unique,
  ad text not null
);

create table if not exists denetim_kayitlari (
  id uuid primary key default gen_random_uuid(),
  kullanici_id uuid,
  eposta text,
  islem text not null,
  tablo text not null,
  kayit_id text,
  onceki jsonb,
  sonraki jsonb,
  created_at timestamptz not null default now()
);

create table if not exists geri_alma (
  id uuid primary key default gen_random_uuid(),
  kullanici_id uuid not null,
  aciklama text not null,
  anlik jsonb not null,
  created_at timestamptz not null default now()
);

create or replace function public.rolum()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol from profiller where id = auth.uid()
$$;

create or replace function public.planlayici_mi()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from profiller where id = auth.uid() and rol = 'planlayici')
$$;

alter table profiller enable row level security;
alter table gemiler enable row level security;
alter table ekipler enable row level security;
alter table personel enable row level security;
alter table gunluk_kayitlar enable row level security;
alter table izinler enable row level security;
alter table cezalar enable row level security;
alter table atamalar enable row level security;
alter table nobetler enable row level security;
alter table ayarlar enable row level security;
alter table resmi_tatiller enable row level security;
alter table denetim_kayitlari enable row level security;
alter table geri_alma enable row level security;

-- Giriş yapmamış kullanıcıya hiçbir politika yok.

create policy profiller_oku on profiller for select to authenticated
  using (id = auth.uid() or public.rolum() in ('planlayici', 'izleyici'));

create policy gemiler_oku on gemiler for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy gemiler_yaz on gemiler for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy ekipler_oku on ekipler for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy ekipler_yaz on ekipler for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy personel_oku on personel for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy personel_yaz on personel for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy gunluk_oku on gunluk_kayitlar for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy gunluk_yaz on gunluk_kayitlar for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy izin_oku on izinler for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy izin_yaz on izinler for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy ceza_oku on cezalar for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy ceza_yaz on cezalar for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy atama_oku on atamalar for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy atama_yaz on atamalar for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy nobet_oku on nobetler for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy nobet_yaz on nobetler for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy ayar_oku on ayarlar for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy ayar_yaz on ayarlar for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy tatil_oku on resmi_tatiller for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy tatil_yaz on resmi_tatiller for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());

create policy denetim_oku on denetim_kayitlari for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));
create policy denetim_yaz on denetim_kayitlari for insert to authenticated
  with check (public.planlayici_mi());

create policy geri_oku on geri_alma for select to authenticated
  using (public.planlayici_mi() and kullanici_id = auth.uid());
create policy geri_yaz on geri_alma for all to authenticated
  using (public.planlayici_mi()) with check (public.planlayici_mi());
