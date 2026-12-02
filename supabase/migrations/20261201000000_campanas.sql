-- =============================================================================
-- Roleros · varias campañas
--
--   · `campanas`: la portada pregunta primero por la campaña y luego por el
--     jugador. Lectura pública de las activas (como `jugadores`).
--   · Cada jugador y cada pregunta del cuestionario es de UNA campaña.
--     Lo que ya existía se queda en 'olvidados'.
--   · El cuestionario (y la puerta de la ficha) solo cuenta las preguntas de la
--     campaña del jugador: una campaña sin preguntas no bloquea a nadie.
--
-- Nada de trama aquí: solo nombres y el lema que ya enseñaba la portada.
-- Idempotente.
-- =============================================================================

create table if not exists public.campanas (
  id      text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  nombre  text not null check (char_length(nombre) between 1 and 80),
  lema    text check (char_length(lema) <= 200),   -- subtítulo de la portada
  orden   int  not null default 0,
  activa  boolean not null default true
);
alter table public.campanas enable row level security;

insert into public.campanas (id, nombre, lema, orden) values
  ('olvidados',        'Olvidados',        'Despiertas entre la hojarasca. No sabes cómo has llegado aquí.', 1),
  ('venganza-por-isger', 'Venganza por Isger', null,                                                          2)
on conflict (id) do nothing;

alter table public.jugadores
  add column if not exists campana_id text not null default 'olvidados' references public.campanas (id);
alter table public.cuestionario_preg
  add column if not exists campana_id text not null default 'olvidados' references public.campanas (id);

create index if not exists jugadores_por_campana on public.jugadores (campana_id, orden);
create index if not exists preguntas_por_campana on public.cuestionario_preg (campana_id, orden);

-- --------------------------------------------------------------- políticas --
drop policy if exists "leer campanas activas" on public.campanas;
create policy "leer campanas activas" on public.campanas
  for select to anon, authenticated using (activa or public.es_master());

drop policy if exists "master todo" on public.campanas;
create policy "master todo" on public.campanas for all to authenticated
  using (public.es_master()) with check (public.es_master());

-- ------------------------------------- ficha revelada: preguntas de su campaña --
create or replace function public.get_ficha_revelada(p_jugador text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  d jsonb;
  r jsonb := '{}'::jsonb;
  p text[];
  v jsonb;
  i int;
begin
  -- Cuestionario de SU campaña a medias: todavía no hay ficha que ver.
  if exists (
    select 1
    from public.cuestionario_preg q
    join public.jugadores j on j.id = p_jugador and j.campana_id = q.campana_id
    where q.activa
      and not exists (select 1 from public.cuestionario_resp c where c.jugador_id = p_jugador and c.pregunta_id = q.id)
  ) then
    return null;
  end if;

  select datos into d from public.fichas where jugador_id = p_jugador and asignada;
  if d is null then
    return null;
  end if;

  for p in
    select string_to_array(campo_path, '.') from public.ficha_revelado where jugador_id = p_jugador
    union all
    select array['pg']
  loop
    v := d #> p;
    continue when v is null;
    -- jsonb_set no crea padres intermedios: se crean a mano.
    for i in 1 .. coalesce(array_length(p, 1), 0) - 1 loop
      if jsonb_typeof(r #> p[1:i]) is distinct from 'object' then
        r := jsonb_set(r, p[1:i], '{}'::jsonb, true);
      end if;
    end loop;
    r := jsonb_set(r, p, v, true);
  end loop;

  return r;
end;
$$;

-- ------------------------------ responder: solo preguntas de su campaña ----
create or replace function public.enviar_respuesta(p_jugador text, p_pregunta int, p_respuesta text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  camp text;
  preg public.cuestionario_preg;
  txt  text := btrim(coalesce(p_respuesta, ''));
begin
  select campana_id into camp from public.jugadores where id = p_jugador and activo;
  if not found then
    raise exception 'Jugador desconocido';
  end if;

  select * into preg from public.cuestionario_preg where id = p_pregunta and activa and campana_id = camp;
  if not found then
    raise exception 'Pregunta desconocida';
  end if;

  if char_length(txt) not between 1 and 2000 then
    raise exception 'La respuesta tiene que tener entre 1 y 2000 caracteres';
  end if;

  if jsonb_array_length(preg.opciones) > 0 and not preg.libre
     and not preg.opciones ? txt then
    raise exception 'Respuesta fuera de las opciones';
  end if;

  insert into public.cuestionario_resp (jugador_id, pregunta_id, respuesta)
  values (p_jugador, p_pregunta, txt)
  on conflict (jugador_id, pregunta_id)
  do update set respuesta = excluded.respuesta, updated_at = now();
end;
$$;

-- --------------------------------------------------------------- permisos --
revoke execute on function public.get_ficha_revelada(text)            from public;
revoke execute on function public.enviar_respuesta(text, int, text)   from public;
grant execute on function public.get_ficha_revelada(text)            to anon, authenticated;
grant execute on function public.enviar_respuesta(text, int, text)   to anon, authenticated;
