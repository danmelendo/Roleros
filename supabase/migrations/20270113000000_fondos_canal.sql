-- Roleros · fondo de cada canal de la crónica.
--
--   · El máster sube una imagen por canal (Configuración) y la crónica la pone
--     de fondo, a pantalla completa, en ese canal y en sus hilos. Sin ella, el
--     fondo general de la app (que va con la app).
--   · La imagen va aquí, como data URL (la reduce el navegador al subirla), y no
--     en el repositorio, que es público.
--   · `canales.fondo_v`: cuándo cambió (lo pone el trigger). La app sabe así si
--     el canal tiene fondo sin descargarlo, y solo lo vuelve a pedir si cambia.
--   · Tabla nueva en la base compartida: la Hermandad no la usa (sus canales
--     eligen una ilustración de las suyas con `canales.escena`).
-- Idempotente.

create table if not exists public.canales_fondo (
  canal_id    bigint primary key references public.canales (id) on delete cascade,
  imagen      text not null check (left(imagen, 40) ~ '^data:image/(jpeg|png|webp);base64,' and octet_length(imagen) <= 900000),
  updated_at  timestamptz not null default now()
);
alter table public.canales_fondo enable row level security;
drop policy if exists "master de campana" on public.canales_fondo;
create policy "master de campana" on public.canales_fondo for all to authenticated
  using (public.es_master_de(public.campana_de_canal(canal_id)))
  with check (public.es_master_de(public.campana_de_canal(canal_id)));

alter table public.canales add column if not exists fondo_v timestamptz;

create or replace function public.canales_fondo_v()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.canales
     set fondo_v = case when tg_op = 'DELETE' then null else now() end
   where id = coalesce(new.canal_id, old.canal_id);
  return null;
end;
$$;
drop trigger if exists canales_fondo_v on public.canales_fondo;
create trigger canales_fondo_v after insert or update or delete on public.canales_fondo
  for each row execute function public.canales_fondo_v();

-- La imagen de fondo de un canal: la de los canales activos de las campañas
-- activas (cualquiera la ve: es decorado) y, para su máster, también la de los
-- canales cerrados.
create or replace function public.get_fondo_canal(p_canal bigint)
returns text
language sql stable security definer set search_path = public
as $$
  select f.imagen
    from public.canales_fondo f
    join public.canales c on c.id = f.canal_id
    join public.campanas k on k.id = c.campana_id
   where f.canal_id = p_canal
     and ((c.activo and k.activa) or public.es_master_de(c.campana_id));
$$;
revoke execute on function public.get_fondo_canal(bigint) from public;
grant execute on function public.get_fondo_canal(bigint) to anon, authenticated;
revoke execute on function public.canales_fondo_v() from public, anon, authenticated;
