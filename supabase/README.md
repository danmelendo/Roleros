# Puesta en marcha de Supabase

> **Estado (2026-11-15): todo hecho.**
> - Proyecto `tfhgtfwcettqgtuhoyoq` (eu-west-2) con la migración aplicada.
> - Registro cerrado y máster creado: usuario `Dan` en el login, que por debajo es `dan@roleros.local`.
> - Variables de GitHub puestas y web en <https://danmelendo.github.io/Roleros/>.
> - Seguridad de anon probada: no lee ni escribe `fichas`, el revelado filtra bien y el cuestionario valida.
> - Supabase exige un mínimo de 6 caracteres de contraseña.
>
> SQL sin contraseña de BD, con la Management API: `npm run sql -- fichero.sql` o `npm run sql -- -e "select 1"`. Necesita `SUPABASE_ACCESS_TOKEN` en `.env`.

Mientras no exista el `.env`, la app compila y arranca, pero avisa de que no hay conexión.

## 1. Crear el proyecto

En la **organización de RPGym** (no hace falta una organización nueva):

1. supabase.com → New project → nombre `Roleros`.
2. **Región: Europa** (Frankfurt o Irlanda).
3. Guarda la contraseña de la base de datos en `.env` como `SUPABASE_DB_PASSWORD` (sin prefijo `VITE_`).

> Plan gratis: hay un tope de proyectos activos por cuenta. Si no deja crearlo, es eso.

## 2. Crear las tablas

Ejecuta [migrations/20261115000000_esquema_inicial.sql](migrations/20261115000000_esquema_inicial.sql) de una de estas dos formas:

- **SQL Editor** → pegar → **Run**.
- **CLI**: `npx supabase link --project-ref <ref>` y `npx supabase db push`.

Es idempotente. Crea las tablas, las tres filas de `jugadores`, las políticas RLS y las funciones del jugador.

## 3. Cerrar el registro y crear al máster

1. **Authentication → Sign In / Providers → Allow new users to sign up: OFF.**
   - El máster es la única cuenta.
   - Aunque alguien consiguiera registrarse, no vería nada sin estar en `masters`. Aun así, se cierra.
2. **Authentication → Users → Add user** con tu correo y contraseña (marca *Auto Confirm*).
3. Hazlo máster en el SQL Editor:

```sql
insert into public.masters (user_id)
select id from auth.users where email = 'TU_CORREO';
```

## 4. Credenciales

**Project Settings → API** → copia la URL y la clave pública (anon o publishable) a:

- **`.env`** local (plantilla en `.env.example`).
- **GitHub** → repo → Settings → Secrets and variables → Actions → **Variables**: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Las usan [web.yml](../.github/workflows/web.yml) y [despertar.yml](../.github/workflows/despertar.yml).

La service_role / secret key no va en ningún sitio de este repo.

## 5. Comprobar el revelado

En el SQL Editor (corre como `postgres`, así que se salta la RLS):

```sql
insert into fichas (jugador_id, datos) values
  ('oscar', '{"nombre":"Aldric","clase":"Guerrero","pg":{"max":12,"actual":12},"atributos":{"fue":16,"des":12}}')
on conflict (jugador_id) do update set datos = excluded.datos;

select get_ficha_revelada('oscar');            -- {"pg": {...}} y nada más
insert into ficha_revelado values ('oscar', 'atributos.fue');
select get_ficha_revelada('oscar');            -- + {"atributos": {"fue": 16}}
```

Y con la anon key, `GET /rest/v1/fichas` tiene que devolver `[]`.

## 6. Migraciones: el orden, con la Hermandad

La base de datos la comparte la app de la Hermandad del Alba (`F:\Proyectos\HermandadDelAlba`). Las piezas de jugar por escrito (crónica en hilos y tiradas, ritmo, memoria, Quién es quién, tiempo libre, votaciones, reglas, imágenes del trasfondo y avisos push) viven en **sus** migraciones y sirven a toda campaña con `campanas.asincrona`. Allí está también `campanas.ficha_secreta` y las funciones que la respetan (`revelado`, `ve_tirada`, `nombre_pj`…).

Para montar la base desde cero, en este orden:

1. Las de aquí hasta [20261201000000_campanas.sql](migrations/20261201000000_campanas.sql).
2. Todas las de la Hermandad, en orden.
3. [20270112000000_por_escrito.sql](migrations/20270112000000_por_escrito.sql): `ajustar_campana()` (el interruptor de Configuración en el biombo) y los avisos push de las acciones entre sesiones. Usa `encolar_aviso`, `nombre_pj` y `campana_de`, de la Hermandad.
4. [20270113000000_fondos_canal.sql](migrations/20270113000000_fondos_canal.sql): la imagen de fondo de cada canal de la crónica (`canales_fondo`, `canales.fondo_v` y `get_fondo_canal()`). Usa `es_master_de` y `campana_de_canal`, de la Hermandad.

Las varias fichas por persona (`jugadores.persona`, `crear_ficha`, `hacer_principal`, `ficha_principal`) están en `20270114000000_varias_fichas.sql`, de la Hermandad (va en el paso 2): `hacer_principal` mueve los avisos push y el autor de Discord, que son tablas suyas.

Todas son idempotentes. Si una migración de la Hermandad redefine una función que también se define aquí (o al revés), gana la última que se aplique: revisa las dos antes de tocarla.

Los avisos push los manda la Edge Function `push`, que se despliega desde el repositorio de la Hermandad. La clave VAPID pública es la misma en las dos apps ([src/lib/push.ts](../src/lib/push.ts)).

Las reglas de PF1e (tabla `reglas`) son por campaña. Las de aquí se copiaron por SQL de las de la Hermandad (2026-12-07): su script solo sube a la suya, así que un cambio allí no llega aquí solo.
