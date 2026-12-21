// Storage for the agenda. Uses Upstash Redis (free, connected from the Vercel
// dashboard) through its REST API, so no npm packages are needed.
// With AGENDA_DEV=1 and no Redis configured it keeps data in memory (local tests only).

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const data = await r.json();
  if (data.error) throw new Error(`Redis: ${data.error}`);
  return data.result;
}

function redisStore() {
  return {
    async todas() {
      const flat = (await redis(['HGETALL', 'citas'])) || [];
      const out = [];
      for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]));
      return out;
    },
    async obtener(id) {
      const raw = await redis(['HGET', 'citas', id]);
      return raw ? JSON.parse(raw) : null;
    },
    async guardar(cita) { await redis(['HSET', 'citas', cita.id, JSON.stringify(cita)]); return cita; },
    async borrar(id) { await redis(['HDEL', 'citas', id]); },
    async sesion(chatId) {
      const raw = await redis(['GET', `sess:${chatId}`]);
      return raw ? JSON.parse(raw) : null;
    },
    async guardarSesion(chatId, s) { await redis(['SET', `sess:${chatId}`, JSON.stringify(s), 'EX', '1800']); },
    async borrarSesion(chatId) { await redis(['DEL', `sess:${chatId}`]); },
  };
}

// in-memory store shared across requests of one process (dev/tests)
const mem = globalThis.__agendaMem || (globalThis.__agendaMem = { citas: new Map(), sess: new Map() });
function memoryStore() {
  return {
    async todas() { return [...mem.citas.values()].map((c) => ({ ...c })); },
    async obtener(id) { const c = mem.citas.get(id); return c ? { ...c } : null; },
    async guardar(cita) { mem.citas.set(cita.id, { ...cita }); return cita; },
    async borrar(id) { mem.citas.delete(id); },
    async sesion(chatId) { return mem.sess.get(String(chatId)) || null; },
    async guardarSesion(chatId, s) { mem.sess.set(String(chatId), s); },
    async borrarSesion(chatId) { mem.sess.delete(String(chatId)); },
  };
}

function crearStore() {
  if (URL_ && TOKEN) return redisStore();
  if (process.env.AGENDA_DEV === '1') return memoryStore();
  throw new Error('Falta conectar la base de datos (Upstash Redis) en Vercel.');
}

module.exports = { crearStore, memoryStore };
