// Telegram bot: Simón writes appointments here and they show up in the admin panel.
const C = require('./core');

const MENU = {
  keyboard: [[{ text: '➕ Nuevo corte' }, { text: '📅 Hoy' }], [{ text: '🗓 Semana' }, { text: '💰 Ganancias' }]],
  resize_keyboard: true,
  is_persistent: true,
};

const AYUDA = [
  '💈 <b>Agenda Barber Chirino</b>',
  '',
  '<b>Anotar rápido</b>, en un solo mensaje:',
  '<code>Matías mañana 15:30 corte</code>',
  '<code>Benja hoy 17 corte y cejas</code>',
  '<code>Tomás sábado 11:00 mechas</code>',
  '<code>Diego 20/12 16:00 corte 7000</code>  (precio distinto)',
  '',
  'O toca <b>➕ Nuevo corte</b> y te pregunto paso a paso.',
  '',
  '/hoy · cortes de hoy',
  '/manana · cortes de mañana',
  '/semana · próximos 7 días',
  '/ganancias · cuánto llevas ganado',
  '/panel · abrir el panel web',
  '/cancelar · dejar de anotar',
].join('\n');

const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

function lineaCita(c, hoy) {
  const icono = c.estado === 'hecho' ? '✅' : c.estado === 'cancelado' ? '❌' : '🕐';
  const tachado = c.estado === 'cancelado';
  const txt = `${c.hora} · <b>${esc(c.nombre)}</b> · ${esc(c.servicio)} · ${C.pesos(c.valor)}`;
  return `${icono} ${tachado ? `<s>${txt}</s>` : txt}`;
}

function tarjeta(c, hoy) {
  return [
    `✂️ <b>${esc(c.nombre)}</b>`,
    `📅 ${C.fechaBonita(c.fecha, hoy)} (${c.fecha.split('-').reverse().join('/')}) · 🕐 ${c.hora}`,
    `💈 ${esc(c.servicio)} · 💵 ${C.pesos(c.valor)}`,
    c.estado === 'hecho' ? '✅ <b>Hecho y cobrado</b>' : c.estado === 'cancelado' ? '❌ <b>Cancelado</b>' : '🕐 Agendado',
  ].join('\n');
}

function botonesCita(c) {
  if (c.estado === 'agendado') {
    return { inline_keyboard: [[{ text: '✅ Hecho y cobrado', callback_data: `ok:${c.id}` }, { text: '❌ Cancelar', callback_data: `x:${c.id}` }]] };
  }
  return { inline_keyboard: [[{ text: '↩️ Volver a agendado', callback_data: `undo:${c.id}` }]] };
}

/* ---------- step-by-step questions ---------- */
function preguntaDia(hoy) {
  const fila1 = [0, 1, 2].map((n) => ({ text: C.fechaBonita(C.sumarDias(hoy, n), hoy), callback_data: `d:${C.sumarDias(hoy, n)}` }));
  const fila2 = [3, 4, 5, 6].map((n) => ({ text: C.fechaBonita(C.sumarDias(hoy, n), hoy), callback_data: `d:${C.sumarDias(hoy, n)}` }));
  return { text: '📅 ¿Qué día?\n<i>Toca un botón o escribe la fecha (ej: 24/12)</i>', markup: { inline_keyboard: [fila1, fila2] } };
}
function preguntaHora() {
  const horas = [];
  for (let h = 10; h <= 20; h++) horas.push(`${String(h).padStart(2, '0')}:00`);
  const filas = [];
  for (let i = 0; i < horas.length; i += 4) filas.push(horas.slice(i, i + 4).map((h) => ({ text: h, callback_data: `t:${h}` })));
  return { text: '🕐 ¿A qué hora?\n<i>Toca un botón o escribe la hora (ej: 15:30)</i>', markup: { inline_keyboard: filas } };
}
function preguntaServicio() {
  const filas = C.SERVICIOS.map((s) => [{ text: `${s.nombre} · ${C.pesos(s.valor)}`, callback_data: `s:${s.key}` }]);
  filas.push([{ text: '✏️ Otro servicio', callback_data: 's:otro' }]);
  return { text: '💈 ¿Qué servicio?', markup: { inline_keyboard: filas } };
}

function siguientePaso(b) {
  if (!b.nombre) return 'nombre';
  if (!b.fecha) return 'fecha';
  if (!b.hora) return 'hora';
  if (!b.servicio) return 'servicio';
  return null;
}

function crearBot({ store, tg, env = process.env, now = () => new Date() }) {
  const permitidos = String(env.TELEGRAM_ALLOWED_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const panelUrl = env.PANEL_URL || 'https://barber-chirino.vercel.app/admin/';

  const enviar = (chatId, text, markup) => tg('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(markup ? { reply_markup: markup } : {}) });

  async function preguntar(chatId, borrador, hoy) {
    const paso = siguientePaso(borrador);
    if (paso === 'nombre') return enviar(chatId, '👤 ¿Nombre del cliente?');
    if (paso === 'fecha') { const q = preguntaDia(hoy); return enviar(chatId, q.text, q.markup); }
    if (paso === 'hora') { const q = preguntaHora(); return enviar(chatId, q.text, q.markup); }
    if (paso === 'servicio') {
      if (borrador.esperandoOtro) return enviar(chatId, '✏️ Escribe el servicio y el precio\n<i>ej: Diseño 3000</i>');
      const q = preguntaServicio(); return enviar(chatId, q.text, q.markup);
    }
    return null;
  }

  // Save when complete, otherwise ask the next missing piece
  async function avanzar(chatId, borrador, por, hoy) {
    if (siguientePaso(borrador)) {
      await store.guardarSesion(chatId, borrador);
      return preguntar(chatId, borrador, hoy);
    }
    await store.borrarSesion(chatId);
    const cita = {
      id: C.nuevoId(),
      nombre: borrador.nombre,
      fecha: borrador.fecha,
      hora: borrador.hora,
      servicio: borrador.servicio,
      valor: borrador.valor,
      estado: 'agendado',
      creado: now().toISOString(),
      por,
      origen: 'telegram',
    };
    await store.guardar(cita);
    const choques = (await store.todas()).filter((c) => c.id !== cita.id && c.estado === 'agendado' && c.fecha === cita.fecha && c.hora === cita.hora);
    const aviso = choques.length ? `\n\n⚠️ Ojo: a esa hora ya tienes a <b>${esc(choques[0].nombre)}</b>.` : '';
    return enviar(chatId, `Listo, quedó agendado 🙌\n\n${tarjeta(cita, hoy)}${aviso}`, botonesCita(cita));
  }

  async function listar(chatId, desde, hasta, titulo, hoy) {
    const citas = C.ordenar((await store.todas()).filter((c) => c.fecha >= desde && c.fecha <= hasta && c.estado !== 'cancelado'));
    if (!citas.length) return enviar(chatId, `${titulo}\n\nNo hay cortes anotados. Escribe uno, ej: <code>Matías ${desde === hoy ? 'hoy' : 'mañana'} 15:00 corte</code>`);
    const lineas = [];
    let fechaActual = null;
    for (const c of citas) {
      if (desde !== hasta && c.fecha !== fechaActual) { fechaActual = c.fecha; lineas.push(`\n<b>${C.fechaBonita(c.fecha, hoy)}</b>`); }
      lineas.push(lineaCita(c, hoy));
    }
    const total = citas.reduce((s, c) => s + c.valor, 0);
    const pendientes = citas.filter((c) => c.estado === 'agendado');
    const markup = pendientes.length
      ? { inline_keyboard: pendientes.slice(0, 8).map((c) => [{ text: `✅ ${c.hora} ${c.nombre}${desde !== hasta ? ` (${C.fechaBonita(c.fecha, hoy)})` : ''}`, callback_data: `ok:${c.id}` }]) }
      : undefined;
    return enviar(chatId, `${titulo}\n${lineas.join('\n')}\n\n💵 Total: <b>${C.pesos(total)}</b>${pendientes.length ? '\n\n<i>Toca un botón cuando termines el corte:</i>' : ''}`, markup);
  }

  async function ganancias(chatId, hoy) {
    const r = C.resumen(await store.todas(), hoy);
    const mes = C.MESES[Number(hoy.slice(5, 7)) - 1];
    return enviar(chatId, [
      '💰 <b>Tus ganancias</b>',
      '',
      `Hoy: <b>${C.pesos(r.hoy)}</b>`,
      `Esta semana: <b>${C.pesos(r.semana)}</b>`,
      `En ${mes}: <b>${C.pesos(r.mes)}</b> (${r.cortesMes} ${r.cortesMes === 1 ? 'servicio' : 'servicios'})`,
      r.porCobrar ? `\n🕐 Falta marcar como cobrado: ${C.pesos(r.porCobrar)}` : '',
      '',
      `<i>Solo cuenta los cortes marcados ✅. Mira todo en el panel: ${panelUrl}</i>`,
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'));
  }

  async function onMessage(msg) {
    const chatId = msg.chat.id;
    const texto = (msg.text || '').trim();
    const hoy = C.hoyISO(now());
    const por = msg.from?.first_name || 'Telegram';
    if (!texto) return enviar(chatId, 'Por ahora solo entiendo texto ✍️');

    const cmd = C.normalizar(texto).replace(/@\w+$/, '');
    if (cmd.startsWith('/start') || cmd === '/ayuda' || cmd === '/help') { await store.borrarSesion(chatId); return enviar(chatId, AYUDA, MENU); }
    if (cmd === '/cancelar') { await store.borrarSesion(chatId); return enviar(chatId, 'Ok, no anoto nada 👍', MENU); }
    if (cmd === '/hoy' || cmd.includes('📅 hoy') || cmd === 'hoy') { await store.borrarSesion(chatId); return listar(chatId, hoy, hoy, `📅 <b>Hoy · ${C.fechaLarga(hoy)}</b>`, hoy); }
    if (cmd === '/manana') { const m = C.sumarDias(hoy, 1); return listar(chatId, m, m, `📅 <b>Mañana · ${C.fechaLarga(m)}</b>`, hoy); }
    if (cmd === '/semana' || cmd.includes('semana')) { await store.borrarSesion(chatId); return listar(chatId, hoy, C.sumarDias(hoy, 6), '🗓 <b>Próximos 7 días</b>', hoy); }
    if (cmd === '/ganancias' || cmd.includes('ganancias')) { await store.borrarSesion(chatId); return ganancias(chatId, hoy); }
    if (cmd === '/panel') return enviar(chatId, `🖥 Panel de administración:\n${panelUrl}`);
    if (cmd === '/nuevo' || cmd.includes('nuevo corte')) {
      const b = { valor: null };
      await store.guardarSesion(chatId, b);
      return preguntar(chatId, b, hoy);
    }
    if (cmd.startsWith('/')) return enviar(chatId, 'No conozco ese comando. Escribe /ayuda');

    // answering a step-by-step question
    const sesion = await store.sesion(chatId);
    if (sesion) {
      const paso = siguientePaso(sesion);
      if (paso === 'nombre') sesion.nombre = texto.slice(0, 60);
      else if (paso === 'fecha') {
        const f = C.parseFecha(texto, hoy);
        if (!f) return enviar(chatId, 'No entendí la fecha 🤔 Escribe por ejemplo <code>24/12</code>, <code>mañana</code> o <code>sábado</code>');
        sesion.fecha = f;
      } else if (paso === 'hora') {
        const h = C.parseHora(texto);
        if (!h) return enviar(chatId, 'No entendí la hora 🤔 Escribe por ejemplo <code>15:30</code>');
        sesion.hora = h;
      } else if (paso === 'servicio') {
        if (sesion.esperandoOtro) {
          const v = C.parseValor(texto);
          const nombreServ = texto.replace(/\$?\s*\d[\d.]*\s*(mil|lucas?)?/gi, '').trim();
          if (v == null || !nombreServ) return enviar(chatId, 'Escribe el servicio y el precio, ej: <code>Diseño 3000</code>');
          sesion.servicio = nombreServ.charAt(0).toUpperCase() + nombreServ.slice(1);
          sesion.valor = v;
          delete sesion.esperandoOtro;
        } else {
          const s = C.parseServicio(texto);
          if (!s) return enviar(chatId, 'Elige un servicio con los botones 👇');
          sesion.servicio = s.nombre;
          sesion.valor = C.parseValor(texto) ?? s.valor;
        }
      }
      return avanzar(chatId, sesion, por, hoy);
    }

    // quick one-line entry: "Matías mañana 15:30 corte"
    const p = C.parseRapido(texto, hoy);
    if (!p.nombre) return enviar(chatId, 'No vi el nombre del cliente 🤔\nEj: <code>Matías mañana 15:30 corte</code>');
    const b = {
      nombre: p.nombre.slice(0, 60),
      fecha: p.fecha,
      hora: p.hora,
      servicio: p.servicio ? p.servicio.nombre : null,
      valor: p.valor ?? (p.servicio ? p.servicio.valor : null),
    };
    return avanzar(chatId, b, por, hoy);
  }

  async function onCallback(cb) {
    const chatId = cb.message.chat.id;
    const messageId = cb.message.message_id;
    const hoy = C.hoyISO(now());
    const por = cb.from?.first_name || 'Telegram';
    const [tipo, valor] = String(cb.data || '').split(/:(.+)/);
    await tg('answerCallbackQuery', { callback_query_id: cb.id });

    if (tipo === 'ok' || tipo === 'x' || tipo === 'undo') {
      const cita = await store.obtener(valor);
      if (!cita) return enviar(chatId, 'Ese corte ya no existe.');
      cita.estado = tipo === 'ok' ? 'hecho' : tipo === 'x' ? 'cancelado' : 'agendado';
      cita.actualizado = now().toISOString();
      await store.guardar(cita);
      const extra = tipo === 'ok' ? '\n\n🔥 ¡Bien ahí! Sumado a tus ganancias.' : '';
      return tg('editMessageText', { chat_id: chatId, message_id: messageId, text: tarjeta(cita, hoy) + extra, parse_mode: 'HTML', reply_markup: botonesCita(cita) });
    }

    const sesion = await store.sesion(chatId);
    if (!sesion) return enviar(chatId, 'Esa pregunta ya expiró. Toca ➕ Nuevo corte para empezar de nuevo.', MENU);
    // remove the buttons from the answered question
    tg('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    if (tipo === 'd') sesion.fecha = valor;
    else if (tipo === 't') sesion.hora = valor;
    else if (tipo === 's') {
      if (valor === 'otro') { sesion.esperandoOtro = true; await store.guardarSesion(chatId, sesion); return preguntar(chatId, sesion, hoy); }
      const s = C.servicioPorKey(valor);
      sesion.servicio = s.nombre;
      sesion.valor = sesion.valor ?? s.valor;
    }
    return avanzar(chatId, sesion, por, hoy);
  }

  // Accounts allowed: TELEGRAM_ALLOWED_IDS (optional) + accounts linked with a code from the panel
  async function autorizado(id) {
    if (permitidos.includes(String(id))) return true;
    if (!store.vinculados) return false;
    return (await store.vinculados()).some((v) => v.id === String(id));
  }

  // Unknown account: accept "/start 123456", "/vincular 123456" or just "123456"
  async function intentarVincular(from, chatId, texto) {
    const m = C.normalizar(texto || '').match(/^(?:\/start|\/vincular)?\s*(\d{6})$/);
    if (!m) {
      return enviar(chatId, '🔒 <b>Este bot es privado.</b>\n\nPara conectarte, entra al panel web, toca <b>Conectar Telegram</b> y mándame aquí el código de 6 números que aparece.');
    }
    if ((await store.contarIntento(from.id)) > 5) return enviar(chatId, '⏳ Demasiados intentos. Espera 15 minutos y genera un código nuevo en el panel.');
    const datos = await store.usarCodigo(m[1]);
    if (!datos) return enviar(chatId, '❌ Ese código no sirve o ya venció (duran 10 minutos). Genera uno nuevo en el panel.');
    await store.vincular(from.id, {
      nombre: [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 60) || 'Telegram',
      usuario: from.username || '',
      desde: now().toISOString(),
      por: datos.por,
    });
    return enviar(chatId, `✅ <b>¡Listo, ${esc(from.first_name || 'crack')}!</b> Tu Telegram quedó conectado a la agenda de Barber Chirino.\n\n${AYUDA}`, MENU);
  }

  async function manejar(update) {
    const from = update.message?.from || update.callback_query?.from;
    const chatId = update.message?.chat.id || update.callback_query?.message.chat.id;
    if (!from || !chatId) return;
    if (!(await autorizado(from.id))) {
      if (update.message?.chat.type !== 'private') return;
      return intentarVincular(from, chatId, update.message?.text);
    }
    if (update.callback_query) return onCallback(update.callback_query);
    if (update.message) return onMessage(update.message);
  }

  return { manejar, resumenDiario: async (chatId) => listar(chatId, C.hoyISO(now()), C.hoyISO(now()), '☀️ <b>Buenos días, crack.</b> Esto tienes hoy:', C.hoyISO(now())) };
}

function telegramApi(token) {
  return async (method, payload) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return r.json();
  };
}

module.exports = { crearBot, telegramApi };
