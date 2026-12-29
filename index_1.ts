// Aleyda: manda "Ya casi te toca" 5 minutos antes de cada pastilla.
// Solo la llama la tarea automática de la base (con su clave secreta).
import postgres from "npm:postgres@3.4.5";
import webpush from "npm:web-push@3.6.7";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });

Deno.serve(async (req) => {
  const cfg = Object.fromEntries((await sql`select clave, valor from aleyda.config`).map((r) => [r.clave, r.valor]));
  if (!cfg.cron_secreto || req.headers.get("x-aleyda-secreto") !== cfg.cron_secreto) return new Response("no", { status: 401 });
  webpush.setVapidDetails("https://whatemalteco.github.io/Aleyda/", cfg.vapid_publica, cfg.vapid_privada);

  const pendientes = await sql`
    select d.id, d.suscripcion, p->>'id' as pid, p->>'nombre' as nombre, p->>'hora' as hora,
           to_char(t.ahora, 'YYYY-MM-DD') as hoy
    from aleyda.dispositivos d,
         jsonb_array_elements(d.pastillas) p,
         lateral (select (now() at time zone d.zona) as ahora) t
    where (p->>'hora') ~ '^[0-9]{2}:[0-9]{2}$'
      and ((p->>'hora')::time - interval '5 minutes') between (t.ahora - interval '3 minutes')::time and t.ahora::time
      and coalesce(d.enviados->>(p->>'id'), '') <> to_char(t.ahora, 'YYYY-MM-DD')`;

  let enviados = 0;
  for (const r of pendientes) {
    const [h, m] = String(r.hora).split(":").map(Number);
    const hora = ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " a. m." : " p. m.");
    const aviso = JSON.stringify({
      title: "Ya casi te toca tu pastilla 🌷",
      body: `${r.nombre || "Tu pastilla"} · ${hora}`,
      tag: "pastilla-" + r.pid,
    });
    try {
      await webpush.sendNotification(r.suscripcion, aviso, { TTL: 900, urgency: "high" });
      enviados++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { // el teléfono ya no acepta avisos: se borra
        await sql`delete from aleyda.dispositivos where id = ${r.id}`;
        continue;
      }
    }
    await sql`update aleyda.dispositivos set enviados = enviados || jsonb_build_object(${r.pid}::text, ${r.hoy}::text) where id = ${r.id}`;
  }
  return Response.json({ enviados });
});
