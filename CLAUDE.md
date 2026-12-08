# CLAUDE.md — Roleros

App de la campaña de rol de Dan (Pathfinder 1e, Ustalav), con 4 jugadores fijos y 1 ocasional. UI en **español de España**, mobile-first, 480 px de ancho máximo (el biombo llega a 720).

> ⚠️ **El repo es público** (GitHub Pages gratis lo exige) y **la campaña tiene un secreto**.
> - `HANDOFF.md` y `master/` están en `.gitignore`: ahí va la premisa y el material de máster.
> - En el código, los commits, los seeds y las migraciones **no puede aparecer nada de la trama**. Este mismo fichero es público: no la describas aquí.
> - Fichas, cartas y secretos viven **solo en la base de datos**.

## Distribución: solo la web

- **Todos usan la web**: <https://danmelendo.github.io/Roleros/>.
  - En iPhone: Safari → *Añadir a pantalla de inicio*.
  - En Android: Chrome → *Instalar app*.
- **[web.yml](.github/workflows/web.yml)** la publica en cada push a `main`.
- **No se generan APK** (decisión de Dan, 2026-11-15).
  - `android/` y las dependencias de Capacitor siguen en el repo por si algún día se retoma, pero no se mantienen. No ejecutes `npm run apk`.

## Estructura

- **Web estática:** Vite 6 + React 19 + TypeScript, con TanStack Router (**hash history**) y TanStack Query. `base: "./"`. Nada de SSR.
- **Datos:** Supabase. Puesta en marcha y estado en [supabase/README.md](supabase/README.md).
  - Para ejecutar SQL sin contraseña: `npm run sql -- fichero.sql`.
  - ⚠️ **La base de datos la comparte la app HermandadDelAlba** (otro repositorio, `F:\Proyectos\HermandadDelAlba`). Allí es la campaña `hermandad-del-alba`, que tiene `activa = false` para no salir en la portada, y `listarCampanas` la excluye para que tampoco salga en el biombo (Dan: va por otro lado).
    - Sus migraciones redefinen `get_ficha_revelada` y añaden políticas «master de campana», `masters_campana` y triggers en `jugadores`, `fichas` e `inventario`.
      - La última versión de `get_ficha_revelada` es la de `pg_ocultos` (2026-12-08): si la ficha trae `pg.oculto` (lo pone el módulo de Foundry de la Hermandad), le quita al jugador `pg.actual`. En Roleros ninguna ficha lo lleva, así que aquí los PG se siguen viendo siempre.
      - Las varias fichas por persona (`jugadores.persona`, `crear_ficha`, `hacer_principal`, `ficha_principal`) también viven en una migración de la Hermandad (`varias_fichas`), porque `hacer_principal` mueve sus avisos push y su autor de Discord.
    - Antes de redefinir esa función o tocar esas políticas o triggers, mira las migraciones de la Hermandad y reaplícalas después, en orden.
    - Las piezas de **jugar por escrito** (crónica, tiradas, ritmo, memoria, Quién es quién, tiempo libre, votaciones, reglas, imágenes del trasfondo, avisos push) **viven en las migraciones de la Hermandad**; aquí solo está su interfaz. El orden para montar la base, en [supabase/README.md](supabase/README.md#6-migraciones-el-orden-con-la-hermandad).
    - Los componentes de esas piezas vienen de la Hermandad (mismos nombres: `TextoDiscord`, `Publicacion`…). Si se arregla algo en uno, mira si hay que llevarlo al otro.
- **Wakeup:** [despertar.yml](.github/workflows/despertar.yml) hace una consulta real cada 2 días.

```
src/
  main.tsx              QueryClient + Router + fuentes + service worker
  router.tsx            /  ·  /instalar  ·  /j/$id (ficha, petate, acciones, diario, cuestionario; por escrito: cronica, cronica/$hilo, gente, tiempo, reglas)
                        /master  ·  /master/acciones  ·  /master/combate  ·  /master/$id  ·  por escrito: /master/cronica(/$hilo), ritmo, gente, tiempo, reglas  ·  /master/ajustes
                        Lo de jugar por escrito y Configuración se cargan en diferido.
  lib/instalar.ts       plataforma, ¿ya instalada?, botón de instalar de Chrome (beforeinstallprompt)
  lib/api.ts            TODAS las llamadas a Supabase, tipadas
  lib/ficha.ts          ESQUEMA de la ficha (lo usan el biombo y el jugador), PLANTILLA, estaVisible()
  lib/formato.ts        tipos de acción, oro, fechas relativas
  lib/sesion.ts         useSesion(): sesión + es_master()
  lib/jugador.ts        jugador elegido en localStorage
  lib/campana.ts        campaña elegida en localStorage (la de la portada y, aparte, la del biombo: campanaMaster()); useCampanasGuardadas() avisa al cambiarla
  lib/tema.ts           tema de cada campaña en <html data-tema> (libro antiguo o niebla); lo afina useTema() en router.tsx
  lib/fondo.ts          el fondo que pide la pantalla (la crónica, el de su canal)
  lib/usarCampana.ts    useCampanaDe(jugador), usePersonajes(campaña), usePnjs(campaña): la campaña de cada pantalla
  lib/cronica.ts · tiradas.ts · vistos.ts · verUltima.ts · gente.ts · tiempo.ts · discordmd.ts   crónica, tiradas (yaTirada), «nuevo», Quién es quién, tiempo libre, texto con formato
  lib/push.ts           avisos push (clave VAPID pública; la Edge Function `push` es de la Hermandad)
  lib/reglas/           datos del Manual básico de PF1e (razas, clases 1-5, conjuros 0-3, dotes, equipo) y aplicar() del asistente
  components/Asistente.tsx  asistente de raza/clase y selectores de conjuros, dotes y equipo (lazy: solo se descarga en el biombo)
  components/Ojo.tsx    interruptor de revelado
  components/Fondo.tsx  imagen de fondo a pantalla completa: la general (assets/fondos/general.webp) o la del canal
  components/Retrato.tsx  retrato redondo; reduce la foto en el cliente antes de subirla
  components/           y lo de jugar por escrito: Publicacion, TiradaAnimada, TextoDiscord (formato), Trasfondo (texto con imágenes), Votacion, Espera, Imagenes, Avisos…
  views/Jugador.tsx     cabecera y pestañas del jugador (+ puntos de "el máster te ha contestado" en Acciones y Crónica)
  views/                Ficha (con pantalla de espera), Petate, Acciones, Diario, Cuestionario · Cronica, HiloJugador, Gente, TiempoLibre, Reglas
                        Master (biombo), BiomboEscrito (su parte de jugar por escrito), MasterAjustes, MasterAcciones, MasterJugador, MasterCombate, MasterCronica, MasterHilo, MasterRitmo, MasterGente, MasterTiempo
  combate/              mesa de combate del máster (portátil): mesa.ts (motor), bloque.ts (lee bloques de d20pfsrd), datos.ts (estados y conjuros), mesa.css
supabase/migrations/    esquema, RLS y funciones
supabase/seeds/         cuestionario (las preguntas, sin trama)
```

## Reglas que no se rompen

- **El jugador nunca recibe datos ocultos.**
  - Las tablas privadas no tienen políticas para `anon`.
  - El jugador lee por RPC (`get_ficha_revelada`, `get_mi_petate`, `get_mis_acciones`, `get_mis_respuestas`, `get_mi_diario`, `get_retrato`).
  - No añadas `select` a `fichas`, `inventario`, `acciones_offrol`, `diario` ni `retratos` en código del jugador.
- **Campañas:** tabla `campanas` (lectura pública de las activas). La portada pregunta primero la campaña y luego el jugador; con una sola campaña activa se salta la pregunta.
  - Cada jugador (`jugadores.campana_id`) y cada pregunta (`cuestionario_preg.campana_id`) es de una campaña. El cuestionario y la puerta de la ficha solo cuentan las preguntas de la campaña del jugador; una campaña sin preguntas no lo enseña.
  - El biombo tiene su propia campaña elegida (`roleros:campana-biombo`): jugadores, acciones y mesa de combate son solo de esa.
  - El bestiario y la mesa de combate (localStorage) todavía no se separan por campaña.
- **Jugadores:** el máster los da de alta desde el biombo (`crearJugador`), dentro de la campaña elegida. El id es un slug del nombre (`maria-jose`) y no se cambia nunca: todas las tablas cuelgan de él.
  - Nombre y color se editan en la página del jugador (`cambiarJugador`).
  - Dar de baja es `activo = false`, nunca borrar: desaparece de la portada, las RPC del jugador le rechazan y el móvil que lo tenía elegido vuelve a la portada.
- **Varias fichas por persona** (migración `varias_fichas` de la Hermandad, 2026-12-08): cada fila de `jugadores` es una ficha (un personaje, con su equipo, oro, retrato…) y `jugadores.persona` agrupa las de una misma persona en una campaña.
  - Solo una activa, la **principal** (índice único): la que ve y juega, la de la portada y la de la mesa de combate. Las demás quedan **guardadas** (`activo = false` con otra activa) con todo lo suyo, lo revelado incluido. **De baja** = ninguna activa.
  - En la página del jugador del biombo, «Fichas de …»: «+ Otra ficha» (`crear_ficha`: guardada, id = nombre de la persona con número, nunca el del personaje, con sus respuestas del cuestionario) y «Hacer principal». En una guardada, el «Ficha asignada» también la hace principal. `hacer_principal` la marca asignada y pasa a ella los avisos push de sus móviles. Sirve, por ejemplo, cuando muere un PJ: la ficha vieja se queda y la crónica sigue firmada por él.
  - El móvil que tenía una ficha que ya no es la principal salta a la nueva (`ficha_principal`); si está de baja, a la portada.
  - Nombre y color son de la persona: un trigger los copia a todas sus fichas.
  - `MasterJugador` monta el `Editor` con `key={jugadorId}`: al saltar de una ficha a otra, el formulario empieza de cero (si no, guardaría la anterior en la nueva).
- **Primero el cuestionario:** mientras el jugador no haya respondido todas las preguntas activas, `JugadorLayout` solo enseña el cuestionario (sin pestañas ni retrato) y redirige ahí cualquier otra ruta. Ojo: añadir una pregunta nueva vuelve a cerrar la app a quien no la haya respondido.
  - Después no tiene pestaña: va plegado al final de la ficha (`CuestionarioFicha`), también mientras espera la ficha, para releerlo o cambiar respuestas.
- **La ficha tiene puerta:** `get_ficha_revelada` devuelve `null` mientras el jugador no haya respondido todas las preguntas activas o la ficha no tenga `asignada = true` (el tick del biombo). El cliente solo decide qué mensaje de espera enseña; la puerta es del servidor.
- **Escrituras de `anon` solo por funciones `security definer` que validan lo que reciben:** `enviar_respuesta`, `crear_accion` (máximo 10 pendientes), `retirar_accion` (solo si está pendiente), `escribir_diario` / `borrar_diario` (máximo 300 entradas) y `poner_retrato` (data URL de imagen, ≤ 400 KB). Ninguna política de `insert` para `anon`.
- **Campañas por escrito (`campanas.asincrona`)**: además de la mesa, se juega entre sesiones.
  - El jugador tiene Crónica y Gente (pestañas), Reglas (arriba), tiempo libre (desde el petate) y votaciones; el biombo, sus contadores y baldosas. Sin `asincrona` no sale nada de eso y las RPC lo rechazan (`campana_asincrona`).
  - En la crónica **sí tira el servidor** (con la ficha guardada). La mesa de combate sigue sin dados.
  - Canales y PNJ de cada canal, en Configuración (`/master/ajustes`). Las fichas de PNJ son jugadores con `pnj = true` (se marca en su página): no salen en la portada ni en la mesa de combate, y el máster habla como ellos en la crónica.
  - **Con crónica no hay acciones entre sesiones** (Dan, 2026-12-07: la crónica las sustituye). El jugador no tiene la pestaña Acciones y el biombo solo enseña su contador si quedara alguna por responder; la ruta sigue, para los avisos antiguos.
  - En las campañas solo de mesa, las acciones siguen, con aviso push al máster al llegar y al jugador al contestarlas (trigger `accion_avisos`).
  - Pestañas del jugador: Ficha, Petate, Crónica, Gente y Diario por escrito; Ficha, Petate, Acciones y Diario en mesa.
- **Ficha secreta (`campanas.ficha_secreta`)**: el jugador solo conoce de su ficha lo revelado, **también fuera de ella**. Sin ella, `get_ficha_revelada` da la ficha entera.
  - Lo hace el servidor: `nombre_pj` (el autor en la crónica, hasta revelar `nombre`), `ve_tirada` (sin bonificador ni total: `tirada = null` con `tirada_oculta`, o `oculta` en `tirar_peticion`), `get_imagen_ficha` (solo imágenes del trasfondo revelado) y el tiempo libre.
  - En el cliente, «ya tirada» es `yaTirada(p)`, nunca `p.tirada !== null`. En el tiempo libre, con ficha secreta se puede elegir cualquier habilidad (sin ver su bonificador).
  - Se cambia en Configuración (con confirmación al quitarla) por `ajustar_campana`, que no toca la Hermandad.
- **Máster = sesión + fila en `masters`.** `es_master()` es la puerta de todas las políticas. El registro público está cerrado. El login acepta `Dan`, que se traduce a `dan@roleros.local`.
- **`resolver_accion` es atómica:** responde, mueve el oro (sin dejarlo en negativo) y mete objetos en `inventario`, todo en una transacción. No lo repartas en llamadas sueltas desde el cliente.
- **Mesa de combate (`/master/combate`):**
  - Es una isla imperativa (`src/combate/mesa.ts`) montada en un Shadow DOM: sus estilos no se mezclan con los de la app. Pinta con plantillas de texto; escapa todo con `esc()`.
  - Su estado vive en el `localStorage` del portátil (`roleros:mesa-combate`), no en Supabase.
  - **No tira dados.** Dan tira con dados físicos en la mesa: la mesa solo apunta (iniciativas, daño, estados, efectos y sus rondas). Nada de botones de tirar ataques, salvaciones ni iniciativas.
  - Los PJ se añaden a la mesa a mano desde la pestaña Grupo, que relee las fichas cada vez que se abre.
  - **Bestiario de la campaña:** tabla `bestiario` (solo máster, sin políticas para `anon`) con los bloques de estadísticas en texto. La pestaña PNJ los lista por grupos: «Ver» abre el bloque completo (tácticas, conjuros) y «Usar» rellena el formulario con `leerBloque()`. Cada criatura añadida guarda `bestia` (el id) y su fila y su turno tienen un 📖 para volver a abrirlo.
    - Los datos se cargan desde fuera del repo, con un script que vive en `master/` y sincroniza la tabla. **Nunca** metas bloques de la campaña en seeds, migraciones ni código.
  - PNJ con bando: enemigo, aliado de paso o **compañero del grupo** (espadas de alquiler que lleva Dan). Los compañeros, como los PJ, se quedan entre combates con sus PG; el resto se va al terminar. Las fichas de PNJ guardadas también viven solo en el portátil.
  - Los PJ salen de las fichas (`pjsParaCombate`). PG máx., CA, iniciativa, salvaciones, etc. mandan siempre las fichas; los PG actuales solo fuera de combate.
  - Solo escribe en las fichas cuando el máster lo pide, y solo `pg.actual`, con `poner_pg` (nunca un `guardarFicha` desde la mesa).
- **Ficha = JSON libre, sin motor de reglas de PF1e.** Se edita con formulario, nunca en JSON.
  - El **asistente PF1e** del biombo escribe una vez lo que dan raza y clase (atributos, rasgos, habilidades de clase, ataque base, salvaciones, PG, conjuros al día) y todo sigue siendo editable. Para poder repetirlo sin duplicar, apunta en `asistente` (clave oculta) lo que sumó, y sus rasgos llevan `origen` ("raza" / "clase").
  - Las listas se pintan con `ordenados()` (por `orden`), porque jsonb reordena las claves.
  - Las listas van como objetos con clave estable (`dotes.dote-1`), nunca arrays.
  - Las claves van en minúsculas ascii (lo exige el `CHECK` de `campo_path`).
  - Las claves que no están en `ESQUEMA` se conservan al guardar.
- **Habilidades = catálogo fijo de PF1e** (`HABILIDADES` en `ficha.ts`, con clave estable por habilidad: `habilidades.percepcion`).
  - Se rellenan rangos, «de clase» y otros; `conTotales()` calcula el total (rangos + atributo + 3 de clase con rangos + otros + `penalizador_armadura`) y **se guarda con la ficha**, para que el jugador vea el total sin tener revelados los atributos. `total = null`: solo entrenada y sin rangos.
  - Artesanía, Interpretar y Profesión admiten copias (`artesania-2`, con `base`).
  - La mesa de combate lee la Percepción de `habilidades.percepcion.total`.
- **Unidades de Pathfinder: pies, libras, galones y °F**, nunca metros ni kilos, en la app, los datos de reglas y los libros (la velocidad, «30 pies»).
- **Los objetos no van en la ficha: van en el petate** (`inventario` + `jugadores.oro`). Un objeto con `visible = false` existe, pero el jugador no lo ve.
- **Los PG se ven siempre.** Revelar un padre revela todo lo que cuelga de él.
- **Para comparar fichas usa `canon()`**, que ordena las claves. jsonb las devuelve reordenadas, y un `JSON.stringify` a secas dejaba el aviso de "Cambios sin guardar" encendido tras guardar.
- **El editor no se pinta hasta tener ficha y revelados**: si arrancara con la plantilla y se guardara antes de tiempo, machacaría la ficha.
- **Service worker:**
  - nunca cachea Supabase;
  - enseña los avisos push y, al tocarlos, abre la ruta del aviso (`#/…`, relativa: la abre la app donde te suscribiste);
  - la navegación va con `cache: "no-cache"` (GitHub Pages manda `max-age=600` y si no se servía un `index.html` viejo);
  - si cambias su estrategia, sube `VERSION`.

## Aspecto: libro antiguo (y niebla en Olvidados)

- **Tarjetas de pergamino (`.pagina`)**, con tinta parda y títulos en rojo de rúbrica, sobre la imagen de fondo.
- **Botones, pestañas y letra, como en la Hermandad** (Dan, 2026-12-07):
  - botones de lacre (`--lacre`);
  - pestañas en una tabla de madera, todas a la vista y sin scroll (la letra va con `clamp()`);
  - Cinzel nunca por debajo de 0,7 rem.
- **Fondo = una imagen a pantalla completa** ([Fondo.tsx](src/components/Fondo.tsx)), oscurecida (`--velo`) para que se lea encima:
  - Va en un `div` fijo dentro de `.shell`, no con `background-attachment: fixed`, que iOS no respeta.
  - La general es [src/assets/fondos/general.webp](src/assets/fondos/general.webp) (WebP de 1672 × 941). `FOCO_GENERAL` dice qué franja se ve en un móvil en vertical.
  - **Cada canal de la crónica puede tener la suya**: la sube el máster en Configuración y va a la tabla `canales_fondo` (data URL), nunca al repositorio. `canales.fondo_v` dice si tiene y cuándo cambió.
  - La pide la cabecera del canal y el hilo (`usePedirFondo`).
- **Tema por campaña** ([lib/tema.ts](src/lib/tema.ts), `<html data-tema>`):
  - Sin tema, el libro antiguo.
  - Olvidados lleva `niebla`: oscura y de misterio (noche violácea, hojas de pizarra, tinta de hueso, rúbrica carmesí, luz de luna y jirones de niebla que se mueven).
  - Los colores salen de variables (`:root` y el bloque `[data-tema="niebla"]` al final de styles.css); los tonos derivados, con `color-mix()`. **No metas colores fijos** en la hoja: usa una variable o no se verá bien en las dos.
  - La campaña de cada pantalla: la del jugador en `/j/…`, la del biombo en `/master…` y la elegida en la portada. `main.tsx` lo pone antes de pintar para que no parpadee.
  - La mesa de combate (Shadow DOM) tiene sus propias variables y no cambia.
- **Ficha del jugador como en la Hermandad**: arriba, el retrato grande con los PG debajo y los atributos al lado; los rasgos, dotes y conjuros, plegados (la descripción, al tocarlos).
- **Fuentes servidas desde la app** (`@fontsource`, subconjunto latin): Cinzel (títulos, etiquetas y botones), Alegreya (texto, a 17 px, la de la Hermandad: la EB Garamond de antes se leía mal en el móvil) y UnifrakturMaguntia (solo el título y la capitular del trasfondo). No metas Google Fonts por URL.
- **Márgenes seguros:** `.shell` deja `--hueco-abajo` (zona segura + 88 px) bajo el último botón, porque la barra flotante de Safari y la de gestos de Android tapan la página sin contar como zona segura. Lo fijo abajo usa `var(--sb)`.
- **Todas las tarjetas pesan lo mismo:** lo no revelado se marca con "?" dentro, sin apagar la tarjeta. Dan pidió que ninguna destaque sobre las demás y que todo sea compacto.

## Estado (2026-12-07) y por dónde seguir

**Hecho**
- **Jugador:** cuestionario, ficha (solo lo revelado; el trasfondo, con formato e imágenes), petate, acciones entre sesiones, diario, retrato y avisos push.
- **Por escrito** (traído de la Hermandad el 2026-12-07, **sin Discord ni Foundry**: Roleros es presencial): crónica en hilos con tiradas del servidor, ritmo y plazos, memoria del hilo, Quién es quién, tiempo libre, votaciones con plazo y reglas de PF1e.
- **Aspecto** (2026-12-07): botones, pestañas, letra y ficha como en la Hermandad; imagen de fondo general y una por canal de la crónica; tema de niebla en Olvidados.
- **Biombo:**
  - Despejado: arriba lo pendiente (crónica, ritmo, tiempo libre, votaciones, acciones), luego las fichas y los PNJ, las baldosas y Configuración.
  - Fichas con formulario, ojo de revelado y la tabla de las 35 habilidades.
  - Asistente PF1e: raza y clase, conjuros y dotes.
  - Petate con oro y equipo.
  - Cola de acciones, con limpieza del registro.
  - Configuración: por escrito y ficha secreta, avisos, canales con sus PNJ, añadir jugadores y de baja.
- **Mesa de combate** (`/master/combate`): iniciativa, PG, estados y efectos con rondas, PNJ con bando, compañeros del grupo, bloques de d20pfsrd (y en castellano), bestiario de la campaña y equipo a las notas del PNJ.
- **Datos de reglas** (`src/lib/reglas/`, Manual básico, en pies y libras), que se cargan aparte y solo en el biombo y la mesa:
  - 7 razas;
  - 11 clases y el pistolero (de Combate definitivo), niveles 1-5;
  - 262 conjuros de nivel 0-3;
  - 177 dotes;
  - 81 armas y municiones (con las tres armas de fuego del pistolero) y 18 armaduras y escudos;
  - 37 propiedades mágicas (bonificador +1/+2 y las de precio fijo baratas);
  - 82 objetos maravillosos de NL ≤ 7;
  - 64 pociones y aceites, y 52 objetos de equipo de aventurero.

**Pendiente o ideas, por orden de utilidad**
1. **Cartas:** las tablas `cartas` y `cartas_jugador` ya existen, pero no tienen interfaz.
2. **Diarios de los jugadores en el biombo:** hoy solo los ve cada jugador.
3. **Aligerar la app:**
   - El trozo principal pesa unos 775 KB (231 KB comprimido).
   - Lo de jugar por escrito ya va en diferido. Faltan las rutas del biombo de siempre (`/master`, `/master/$id`, acciones) y la mesa.
4. **Más reglas, si la campaña pasa de nivel 5:**
   - clases hasta el nivel 20;
   - conjuros de nivel 4 o más;
   - objetos maravillosos de NL mayor;
   - anillos, varitas y pergaminos, que hoy no están.
5. **Revisar nombres:** los nombres en español de algunos conjuros, dotes y objetos son traducción propia. Al lado va el inglés para buscarlos en d20pfsrd.
6. **Avisos y requisitos:**
   - El asistente no comprueba los requisitos de las dotes.
   - El petate no avisa del peso que se carga.
   - Los avisos push del máster son de una sola campaña por dispositivo (la del biombo al activarlos).
7. **Ficha secreta, fugas pequeñas aceptadas:** el avance o el oro del tiempo libre dejan deducir el total de la tirada, y los errores de las tiradas («Sin rangos…») delatan si una habilidad está entrenada.

## Comandos

```bash
npm run dev       # navegador (host: true → se abre desde el móvil por la IP local)
npm run build     # tsc + vite. Ejecútalo tras cada bloque de cambios
npm run sql -- supabase/seeds/cuestionario.sql
```
