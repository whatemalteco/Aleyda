// Aleyda: guarda la "dirección" de notificaciones del teléfono y los horarios de pastillas.
// No pide clave: valida todo lo que recibe y solo acepta lo mínimo necesario.
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const ORIGENES = ["https://whatemalteco.github.io"];
const PUSH_HOSTS = /^https:\/\/([a-z0-9.-]+\.)?(fcm\.googleapis\.com|googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//i;

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGENES.includes(o) ? o : ORIGENES[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}
const json = (d: unknown, h: Record<string, string>, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...h, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ ok: false }, h, 405);
  try {
    const raw = await req.text();
    if (raw.length > 8000) throw new Error("muy grande");
    const b = JSON.parse(raw);
    const id = String(b.id ?? "");
    if (!/^[a-z0-9-]{16,64}$/i.test(id)) throw new Error("id");

    if (b.borrar === true) {
      await sql`delete from aleyda.dispositivos where id = ${id}`;
      return json({ ok: true }, h);
    }

    const s = b.suscripcion;
    if (!s || typeof s.endpoint !== "string" || !PUSH_HOSTS.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) throw new Error("suscripcion");
    const sus = { endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh).slice(0, 200), auth: String(s.keys.auth).slice(0, 100) } };

    const pastillas = (Array.isArray(b.pastillas) ? b.pastillas : []).slice(0, 12)
      .map((p: Record<string, unknown>) => ({ id: String(p.id ?? "").slice(0, 40), nombre: String(p.nombre ?? "").slice(0, 60), hora: String(p.hora ?? "") }))
      .filter((p: { id: string; hora: string }) => p.id && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.hora));

    let zona = typeof b.zona === "string" ? b.zona : "America/Guatemala";
    try { new Intl.DateTimeFormat("en", { timeZone: zona }); } catch { zona = "America/Guatemala"; }
    if (!/^[A-Za-z_]+\/[A-Za-z_]+$/.test(zona)) zona = "America/Guatemala";

    await sql`
      insert into aleyda.dispositivos (id, suscripcion, pastillas, zona, actualizado)
      values (${id}, ${sql.json(sus)}, ${sql.json(pastillas)}, ${zona}, now())
      on conflict (id) do update set suscripcion = excluded.suscripcion, pastillas = excluded.pastillas,
        zona = excluded.zona, actualizado = now()`;
    return json({ ok: true }, h);
  } catch (_e) {
    return json({ ok: false }, h, 400);
  }
});
