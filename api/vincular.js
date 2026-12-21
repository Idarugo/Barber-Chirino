// Link Telegram accounts from the panel (requires Google sign-in).
// GET: status + linked accounts · POST: new 6-digit code (10 min) · DELETE ?id=: unlink
const crypto = require('crypto');
const H = require('./_lib/http');
const { crearStore } = require('./_lib/store');
const { telegramApi } = require('./_lib/bot');

const DURACION = 600;
let botCache = null;

async function nombreBot() {
  if (process.env.TELEGRAM_BOT_USERNAME) return process.env.TELEGRAM_BOT_USERNAME.replace(/^@/, '');
  if (!process.env.TELEGRAM_BOT_TOKEN) return null;
  if (botCache) return botCache;
  try {
    const r = await telegramApi(process.env.TELEGRAM_BOT_TOKEN)('getMe', {});
    botCache = r.result?.username || null;
  } catch { botCache = null; }
  return botCache;
}

module.exports = async (req, res) => {
  try {
    const email = H.usuario(req);
    if (!email) return H.json(res, 401, { error: 'Inicia sesión con Google.' });
    const store = crearStore();

    if (req.method === 'GET') {
      const bot = await nombreBot();
      return H.json(res, 200, { listo: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET), bot, cuentas: await store.vinculados() });
    }
    if (req.method === 'POST') {
      const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await store.crearCodigo(codigo, { por: email }, DURACION);
      const bot = await nombreBot();
      return H.json(res, 200, { codigo, vence: Date.now() + DURACION * 1000, bot, link: bot ? `https://t.me/${bot}?start=${codigo}` : null });
    }
    if (req.method === 'DELETE') {
      const id = String(req.query?.id || new URL(req.url, 'http://x').searchParams.get('id') || '');
      if (!/^\d+$/.test(id)) return H.json(res, 400, { error: 'ID inválido.' });
      await store.desvincular(id);
      return H.json(res, 200, { ok: true });
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return H.json(res, 405, { error: 'Método no permitido' });
  } catch (e) {
    return H.json(res, 500, { error: e.message });
  }
};
