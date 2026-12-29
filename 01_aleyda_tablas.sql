-- Aleyda: recordatorios de pastillas (en el proyecto de Quetz, sin tocar nada de Quetz)
-- Todo vive en el esquema "aleyda", que NO está expuesto en la API pública.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create schema if not exists aleyda;
revoke all on schema aleyda from public, anon, authenticated;

-- Un teléfono con su suscripción de notificaciones y sus horarios de pastillas
create table if not exists aleyda.dispositivos (
  id text primary key,                       -- id al azar que genera la app
  suscripcion jsonb not null,                -- dirección de notificaciones del teléfono
  pastillas jsonb not null default '[]',     -- [{id, nombre, hora "HH:MM"}]
  zona text not null default 'America/Guatemala',
  enviados jsonb not null default '{}',      -- {idPastilla: "YYYY-MM-DD"} para no repetir
  actualizado timestamptz not null default now()
);
alter table aleyda.dispositivos enable row level security;

-- Claves internas (se llenan aparte, no van en este archivo)
create table if not exists aleyda.config (
  clave text primary key,
  valor text not null
);
alter table aleyda.config enable row level security;
revoke all on all tables in schema aleyda from public, anon, authenticated;

-- ¿Hay algún aviso que mandar ahora? (5 minutos antes, con 3 minutos de tolerancia)
create or replace function aleyda.hay_pendientes() returns boolean
language sql stable as $$
  select exists (
    select 1
    from aleyda.dispositivos d,
         jsonb_array_elements(d.pastillas) p,
         lateral (select (now() at time zone d.zona) as ahora) t
    where (p->>'hora') ~ '^\d{2}:\d{2}$'
      and ((p->>'hora')::time - interval '5 minutes') between (t.ahora - interval '3 minutes')::time and t.ahora::time
      and coalesce(d.enviados->>(p->>'id'), '') <> to_char(t.ahora, 'YYYY-MM-DD')
  );
$$;
revoke all on function aleyda.hay_pendientes() from public, anon, authenticated;
alter function aleyda.hay_pendientes() set search_path = '';

-- Las claves internas (vapid_publica, vapid_privada, cron_secreto) se guardaron
-- directamente en aleyda.config y NO van en este archivo.
