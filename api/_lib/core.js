// Shared logic for the agenda: price list, Chile dates and the quick-text parser.

// Same list as the website. Edit here if prices change.
const SERVICIOS = [
  { key: 'corte', nombre: 'Corte de cabello', valor: 5000 },
  { key: 'cejas', nombre: 'Perfilado de cejas', valor: 2000 },
  { key: 'corte_cejas', nombre: 'Corte + cejas', valor: 6000 },
  { key: 'mechas', nombre: 'Mechas + corte', valor: 20000 },
];

const TZ = 'America/Santiago';
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const servicioPorKey = (key) => SERVICIOS.find((s) => s.key === key);

/* ---------- dates (always in Chile time, stored as YYYY-MM-DD) ---------- */
function hoyISO(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
function horaActual(now = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
}
function sumarDias(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const diaSemana = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
// Monday-based week
function inicioSemana(iso) {
  const wd = diaSemana(iso);
  return sumarDias(iso, wd === 0 ? -6 : 1 - wd);
}
function fechaBonita(iso, hoy = hoyISO()) {
  if (!hoy) return fechaLarga(iso);
  if (iso === hoy) return 'Hoy';
  if (iso === sumarDias(hoy, 1)) return 'Mañana';
  if (iso === sumarDias(hoy, -1)) return 'Ayer';
  const [, m, d] = iso.split('-').map(Number);
  return `${DIAS_CORTOS[diaSemana(iso)]} ${d} ${MESES[m - 1].slice(0, 3)}`;
}

function fechaLarga(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][diaSemana(iso)]} ${d} de ${MESES[m - 1]}`;
}

const pesos = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL').replace(/,/g, '.');

/* ---------- parsing ---------- */
const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function parseFecha(texto, hoy = hoyISO()) {
  const t = normalizar(texto);
  if (/\bpasado\s*manana\b|\bpasado\b/.test(t)) return sumarDias(hoy, 2);
  if (/\bmanana\b/.test(t)) return sumarDias(hoy, 1);
  if (/\bhoy\b/.test(t)) return hoy;
  const dm = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]);
    let y = dm[3] ? Number(dm[3]) : Number(hoy.slice(0, 4));
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      // "3/1" written in December means next year
      if (!dm[3] && iso < sumarDias(hoy, -60)) iso = `${y + 1}${iso.slice(4)}`;
      return iso;
    }
  }
  for (let i = 0; i < DIAS.length; i++) {
    if (new RegExp(`\\b${DIAS[i]}\\b`).test(t)) {
      const delta = (i - diaSemana(hoy) + 7) % 7;
      return sumarDias(hoy, delta);
    }
  }
  return null;
}

// suelto: also accept a lone number like "17" (used in one-line messages)
function parseHora(texto, suelto = false) {
  const t = normalizar(texto);
  let m = t.match(/\b([01]?\d|2[0-3])[:.h]([0-5]\d)\b/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  m = t.match(/\b([01]?\d|2[0-3])\s*(?:hrs?|h)\b/) || t.match(/\ba las\s+([01]?\d|2[0-3])\b/) || t.match(/^\s*([01]?\d|2[0-3])\s*$/);
  if (m) return `${m[1].padStart(2, '0')}:00`;
  if (suelto) {
    m = t.match(/(?:^|\s)(\d{1,2})(?=\s|$)/);
    if (m && Number(m[1]) >= 7 && Number(m[1]) <= 22) return `${m[1].padStart(2, '0')}:00`;
  }
  return null;
}

function parseServicio(texto) {
  const t = normalizar(texto);
  if (/\bmecha/.test(t)) return servicioPorKey('mechas');
  const corte = /\bcorte\b/.test(t);
  const cejas = /\bceja/.test(t);
  if (corte && cejas) return servicioPorKey('corte_cejas');
  if (cejas) return servicioPorKey('cejas');
  if (corte) return servicioPorKey('corte');
  return null;
}

function parseValor(texto) {
  const t = texto.replace(/(\d)\.(\d{3})\b/g, '$1$2');
  const m = t.match(/\$\s*(\d{3,6})\b/) || t.match(/\b(\d{4,6})\b/) || t.match(/\b(\d{1,3})\s*(?:mil|lucas?)\b/i);
  if (!m) return null;
  let n = Number(m[1]);
  if (/mil|luca/i.test(m[0])) n *= 1000;
  return n >= 500 ? n : null;
}

const RELLENO = new Set(['a', 'las', 'la', 'el', 'de', 'del', 'para', 'con', 'y', 'e', 'hrs', 'hr', 'h', 'al', 'un', 'una', 'agenda', 'agendar', 'anota', 'anotar', 'cita', 'hora', 'mil', 'pasado']);

// "Matías mañana 15:30 corte" -> { nombre, fecha, hora, servicio, valor }
function parseRapido(texto, hoy = hoyISO()) {
  const fecha = parseFecha(texto, hoy);
  const hora = parseHora(texto, true);
  const servicio = parseServicio(texto);
  const valor = parseValor(texto);
  const limpio = normalizar(texto)
    .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ')
    .replace(/\b\d{1,2}[:.h]\d{2}\b/g, ' ')
    .replace(/\$?\s*\d[\d.]*\s*(?:hrs?|h|mil|lucas?)?\b/g, ' ')
    .replace(/\b(hoy|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/g, ' ')
    .replace(/\b(corte|cortes|cejas?|mechas?|perfilado|cabello|pelo)\b/g, ' ')
    .replace(/[+,;]/g, ' ');
  // keep the original spelling (accents/capitals) of the words that survived
  const quedan = new Set(limpio.split(/\s+/).filter((w) => w && !RELLENO.has(w)));
  const nombre = texto
    .split(/\s+/)
    .filter((w) => quedan.has(normalizar(w).replace(/[^a-zñ0-9]/g, '')))
    .map((w) => w.replace(/[^\p{L}\p{N}'-]/gu, ''))
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return { nombre: nombre || null, fecha, hora, servicio, valor };
}

/* ---------- citas ---------- */
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function ordenar(citas) {
  return [...citas].sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

function resumen(citas, hoy = hoyISO()) {
  const semana = inicioSemana(hoy);
  const mes = hoy.slice(0, 7);
  const r = { hoy: 0, semana: 0, mes: 0, cortesMes: 0, pendienteHoy: 0, porCobrar: 0 };
  for (const c of citas) {
    if (c.estado === 'hecho') {
      if (c.fecha === hoy) r.hoy += c.valor;
      if (c.fecha >= semana && c.fecha <= sumarDias(semana, 6)) r.semana += c.valor;
      if (c.fecha.startsWith(mes)) { r.mes += c.valor; r.cortesMes += 1; }
    } else if (c.estado === 'agendado') {
      if (c.fecha === hoy) r.pendienteHoy += 1;
      if (c.fecha <= hoy) r.porCobrar += c.valor;
    }
  }
  return r;
}

function validarCita(c) {
  const errores = [];
  if (!c.nombre || String(c.nombre).trim().length < 1) errores.push('nombre');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.fecha || '')) errores.push('fecha');
  if (!/^\d{2}:\d{2}$/.test(c.hora || '')) errores.push('hora');
  if (!c.servicio) errores.push('servicio');
  if (!(Number(c.valor) >= 0)) errores.push('valor');
  return errores;
}

module.exports = {
  SERVICIOS, TZ, MESES, servicioPorKey,
  hoyISO, horaActual, sumarDias, diaSemana, inicioSemana, fechaBonita, fechaLarga, pesos,
  normalizar, parseFecha, parseHora, parseServicio, parseValor, parseRapido,
  nuevoId, ordenar, resumen, validarCita,
};
