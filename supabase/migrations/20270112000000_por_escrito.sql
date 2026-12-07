-- =============================================================================
-- Roleros · campañas que juegan también por escrito
--
--   · Las piezas de la Hermandad del Alba (crónica en hilos, tiradas, ritmo,
--     memoria, votaciones, Quién es quién, tiempo libre, reglas y avisos push)
--     viven en las migraciones de ese repositorio (F:\Proyectos\HermandadDelAlba)
--     y sirven a toda campaña con `campanas.asincrona`. Esta va DESPUÉS de todas
--     ellas.
--   · `campanas.ficha_secreta` (definida allí, en la primera): el jugador solo
--     conoce de su ficha lo revelado, también fuera de ella (nombre del PJ en la
--     crónica, bonificadores y totales de sus tiradas, imágenes del trasfondo).
--     Sin ella, la ve entera.
--   · El máster cambia las dos cosas desde el biombo (Configuración):
--     ajustar_campana(). La Hermandad no se toca desde aquí.
--   · Avisos push de las acciones entre sesiones: al máster cuando llega una; al
--     jugador cuando el máster la contesta.
--
-- Sin trama. Idempotente.
-- =============================================================================

create or replace function public.ajustar_campana(p_campana text, p_asincrona boolean, p_ficha_secreta boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.es_master() then
    raise exception 'Solo el máster';
  end if;
  if p_campana = 'hermandad-del-alba' then
    raise exception 'Esa campaña se lleva desde su propia app';
  end if;
  update public.campanas
  set asincrona = coalesce(p_asincrona, asincrona), ficha_secreta = coalesce(p_ficha_secreta, ficha_secreta)
  where id = p_campana;
  if not found then
    raise exception 'Campaña desconocida';
  end if;
end;
$$;
revoke execute on function public.ajustar_campana(text, boolean, boolean) from public, anon;
grant execute on function public.ajustar_campana(text, boolean, boolean) to authenticated;

-- ------------------------------------------- avisos de las acciones ----
create or replace function public.accion_avisos()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  camp text := public.campana_de(new.jugador_id);
begin
  if tg_op = 'INSERT' then
    perform public.encolar_aviso(camp, null, true, '✉️ Acción de ' || public.nombre_pj(new.jugador_id),
      left(new.texto, 160), '#/master/acciones');
  elsif old.estado = 'pendiente' and new.estado in ('resuelta', 'rechazada') then
    perform public.encolar_aviso(camp, new.jugador_id, false,
      case when new.estado = 'resuelta' then '✉️ El máster ha contestado tu acción' else '✉️ El máster no acepta tu acción' end,
      coalesce(nullif(left(btrim(coalesce(new.respuesta_dm, '')), 160), ''), left(new.texto, 160)),
      '#/j/' || new.jugador_id || '/acciones');
  end if;
  return null;
end;
$$;
revoke execute on function public.accion_avisos() from public, anon, authenticated;
drop trigger if exists accion_avisos on public.acciones_offrol;
create trigger accion_avisos after insert or update of estado on public.acciones_offrol
  for each row execute function public.accion_avisos();
