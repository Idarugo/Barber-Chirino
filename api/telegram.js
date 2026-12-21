// Telegram webhook. Telegram sends every message here.
const H = require('./_lib/http');
const { crearStore } = require('./_lib/store');
const { crearBot, telegramApi } = require('./_lib/bot');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return H.json(res, 200, { ok: true, info: 'Webhook del bot de Barber Chirino' });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || !H.igualSeguro(req.headers['x-telegram-bot-api-secret-token'] || '', secret)) {
    return H.json(res, 401, { error: 'No autorizado' });
  }
  try {
    const update = await H.leerBody(req);
    const bot = crearBot({ store: crearStore(), tg: telegramApi(process.env.TELEGRAM_BOT_TOKEN) });
    await bot.manejar(update);
  } catch (e) {
    console.error('telegram', e);
  }
  // always 200 so Telegram doesn't retry the same message forever
  return H.json(res, 200, { ok: true });
};
