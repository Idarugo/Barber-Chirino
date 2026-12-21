// Daily 8:00 message with today's appointments (Vercel Cron, see vercel.json)
const H = require('./_lib/http');
const C = require('./_lib/core');
const { crearStore } = require('./_lib/store');
const { crearBot, telegramApi } = require('./_lib/bot');

module.exports = async (req, res) => {
  const cron = process.env.CRON_SECRET;
  if (!cron || req.headers.authorization !== `Bearer ${cron}`) return H.json(res, 401, { error: 'No autorizado' });
  const store = crearStore();
  const hoy = C.hoyISO();
  const deHoy = (await store.todas()).filter((c) => c.fecha === hoy && c.estado === 'agendado');
  if (!deHoy.length) return H.json(res, 200, { ok: true, enviados: 0 });
  const bot = crearBot({ store, tg: telegramApi(process.env.TELEGRAM_BOT_TOKEN) });
  const fijos = String(process.env.TELEGRAM_ALLOWED_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ids = [...new Set([...fijos, ...(await store.vinculados()).map((v) => v.id)])];
  for (const id of ids) await bot.resumenDiario(id);
  return H.json(res, 200, { ok: true, enviados: ids.length });
};
