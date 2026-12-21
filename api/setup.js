// Connects the bot to this site. Open /api/setup once while signed in to the panel.
const H = require('./_lib/http');
const { telegramApi } = require('./_lib/bot');

module.exports = async (req, res) => {
  if (!H.usuario(req)) return H.json(res, 401, { error: 'Primero inicia sesión en /admin/' });
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !secret) return H.json(res, 400, { error: 'Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_WEBHOOK_SECRET en Vercel.' });
  const tg = telegramApi(token);
  const url = `https://${req.headers['x-forwarded-host'] || req.headers.host}/api/telegram`;
  const webhook = await tg('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  const comandos = await tg('setMyCommands', {
    commands: [
      { command: 'nuevo', description: 'Anotar un corte paso a paso' },
      { command: 'hoy', description: 'Cortes de hoy' },
      { command: 'manana', description: 'Cortes de mañana' },
      { command: 'semana', description: 'Próximos 7 días' },
      { command: 'ganancias', description: 'Cuánto llevas ganado' },
      { command: 'panel', description: 'Abrir el panel web' },
      { command: 'ayuda', description: 'Cómo usar el bot' },
    ],
  });
  const yo = await tg('getMe', {});
  return H.json(res, 200, { webhook, comandos, bot: yo.result ? `@${yo.result.username}` : yo });
};
