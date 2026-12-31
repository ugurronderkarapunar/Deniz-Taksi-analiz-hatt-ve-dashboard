-- 001_schema.sql çalıştıktan sonra bunu çalıştırın.
-- Plan kaydı tek işlemde yapılır; yarım silme olmaz.

create table if not exists plan_durum (
  id int primary key default 1 check (id = 1),
  surum bigint not null default 0
);

insert into plan_durum (id, surum) values (1, 0) on conflict (id) do nothing;

create table if not exists excel_onizleme (
  id uuid primary key,
  kullanici_id uuid not null,
  ozet jsonb not null,
  created_at timestamptz not null default now()
);

alter table plan_durum enable row level security;
alter table excel_onizleme enable row level security;

create policy plan_durum_oku on plan_durum for select to authenticated
  using (public.rolum() in ('planlayici', 'izleyici'));

create policy excel_onizleme_plan on excel_onizleme for all to authenticated
  using (public.planlayici_mi() and kullanici_id = auth.uid())
  with check (public.planlayici_mi() and kullanici_id = auth.uid());

create or replace function public.plan_yaz(
  p_veri jsonb,
  p_beklenen bigint,
  p_islem text,
  p_onceki jsonb,
  p_geri_id uuid default null
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  mevcut bigint;
  yeni bigint;
begin
  if not public.planlayici_mi() then
    raise exception 'Bu işlem için planlayıcı yetkisi gerekir.';
  end if;

  select surum into mevcut from plan_durum where id = 1 for update;
  if mevcut is null then
    insert into plan_durum (id, surum) values (1, 0);
    mevcut := 0;
  end if;
  if mevcut <> p_beklenen then
    raise exception 'Plan başka bir kayıtla değişti. Sayfayı yenileyip yeniden deneyin.';
  end if;

  if p_geri_id is null then
    insert into geri_alma (kullanici_id, aciklama, anlik)
    values (auth.uid(), p_islem, p_onceki);
  else
    delete from geri_alma where id = p_geri_id and kullanici_id = auth.uid();
  end if;

  delete from nobetler;
  delete from atamalar;
  delete from cezalar;
  delete from izinler;
  delete from gunluk_kayitlar;
  delete from ekipler;
  delete from personel;
  delete from gemiler;
  delete from resmi_tatiller;

  insert into gemiler (id, ad, tip, tek_sabit_ekip)
  select (x->>'id')::uuid, x->>'ad', x->>'tip', coalesce((x->>'tekSabitEkip')::boolean, false)
  from jsonb_array_elements(coalesce(p_veri->'gemiler', '[]'::jsonb)) x;

  insert into personel (id, ad, unvan, kadro, dongu_tipi, dongu_baslangic, baslangic_mesaisi, baslangic_mesai_saat)
  select (x->>'id')::uuid, x->>'ad', x->>'unvan', x->>'kadro', x->>'donguTipi',
         nullif(x->>'donguBaslangic', '')::date, x->>'baslangicMesaisi', coalesce((x->>'baslangicMesaiSaat')::numeric, 0)
  from jsonb_array_elements(coalesce(p_veri->'personel', '[]'::jsonb)) x;

  insert into ekipler (id, gemi_id, grup_no, kaptan_id, gemici_id, faz_baslangic)
  select (x->>'id')::uuid, (x->>'gemiId')::uuid, (x->>'grupNo')::int,
         nullif(x->>'kaptanId', '')::uuid, nullif(x->>'gemiciId', '')::uuid, nullif(x->>'fazBaslangic', '')::date
  from jsonb_array_elements(coalesce(p_veri->'ekipler', '[]'::jsonb)) x;

  insert into gunluk_kayitlar (id, personel_id, tarih, metin)
  select (x->>'id')::uuid, (x->>'personelId')::uuid, (x->>'tarih')::date, x->>'metin'
  from jsonb_array_elements(coalesce(p_veri->'gunlukKayitlar', '[]'::jsonb)) x;

  insert into izinler (id, personel_id, baslangic, bitis, tur, yazilan_gunler, yerine_gunler)
  select (x->>'id')::uuid, (x->>'personelId')::uuid, (x->>'baslangic')::date, (x->>'bitis')::date, x->>'tur',
         coalesce(array(select jsonb_array_elements_text(x->'yazilanGunler'))::date[], '{}'),
         coalesce(array(select jsonb_array_elements_text(x->'yerineGunler'))::date[], '{}')
  from jsonb_array_elements(coalesce(p_veri->'izinler', '[]'::jsonb)) x;

  insert into cezalar (id, personel_id, baslangic, bitis, aciklama)
  select (x->>'id')::uuid, (x->>'personelId')::uuid, (x->>'baslangic')::date, nullif(x->>'bitis', '')::date, coalesce(x->>'aciklama', '')
  from jsonb_array_elements(coalesce(p_veri->'cezalar', '[]'::jsonb)) x;

  insert into atamalar (id, tarih, gemi_id, vardiya, gorev, giden_id, kimin_yerine_id, neden, elle)
  select (x->>'id')::uuid, (x->>'tarih')::date, (x->>'gemiId')::uuid, x->>'vardiya', x->>'gorev',
         (x->>'gidenId')::uuid, nullif(x->>'kiminYerineId', '')::uuid, coalesce(x->>'neden', ''), coalesce((x->>'elle')::boolean, false)
  from jsonb_array_elements(coalesce(p_veri->'atamalar', '[]'::jsonb)) x;

  insert into nobetler (id, tarih, yer, personel_id, elle)
  select (x->>'id')::uuid, (x->>'tarih')::date, x->>'yer', (x->>'personelId')::uuid, coalesce((x->>'elle')::boolean, false)
  from jsonb_array_elements(coalesce(p_veri->'nobetler', '[]'::jsonb)) x;

  insert into resmi_tatiller (id, tarih, ad)
  select (x->>'id')::uuid, (x->>'tarih')::date, x->>'ad'
  from jsonb_array_elements(coalesce(p_veri->'tatiller', '[]'::jsonb)) x;

  insert into ayarlar (id, gemi_gorev_saat, nobet_saat, kumkapi_aksam, tersane_aksam)
  values (
    1,
    coalesce((p_veri->'ayarlar'->>'gemiGorevSaat')::numeric, 3),
    coalesce((p_veri->'ayarlar'->>'nobetSaat')::numeric, 3),
    coalesce((p_veri->'ayarlar'->>'kumkapiAksam')::int, 4),
    coalesce((p_veri->'ayarlar'->>'tersaneAksam')::int, 0)
  )
  on conflict (id) do update set
    gemi_gorev_saat = excluded.gemi_gorev_saat,
    nobet_saat = excluded.nobet_saat,
    kumkapi_aksam = excluded.kumkapi_aksam,
    tersane_aksam = excluded.tersane_aksam;

  update plan_durum set surum = surum + 1 where id = 1 returning surum into yeni;

  insert into denetim_kayitlari (kullanici_id, eposta, islem, tablo, onceki, sonraki)
  values (auth.uid(), auth.jwt()->>'email', p_islem, 'plan', p_onceki, p_veri);

  return yeni;
end;
$$;

grant execute on function public.plan_yaz(jsonb, bigint, text, jsonb, uuid) to authenticated;
