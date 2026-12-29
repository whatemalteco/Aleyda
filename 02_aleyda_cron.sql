-- Revisión cada minuto (por dentro de la base, no cuenta como llamada).
-- Solo llama a la función cuando de verdad toca mandar un aviso.
select cron.schedule('aleyda-recordatorios', '* * * * *', $$
  select net.http_post(
    url := 'https://atkogmkezifsvpumbqob.supabase.co/functions/v1/aleyda-enviar',
    headers := jsonb_build_object('Content-Type', 'application/json',
               'x-aleyda-secreto', (select valor from aleyda.config where clave = 'cron_secreto')),
    body := '{}'::jsonb
  )
  where aleyda.hay_pendientes();
$$);

-- Limpieza diaria del historial de la tarea automática, para que no crezca
select cron.schedule('aleyda-limpieza', '15 3 * * *', $$
  delete from cron.job_run_details
  where end_time < now() - interval '1 day'
    and jobid in (select jobid from cron.job where jobname like 'aleyda-%');
$$);
