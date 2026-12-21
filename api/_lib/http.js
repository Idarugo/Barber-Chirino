// Small helpers so the handlers work on Vercel and in the local test server.
const crypto = require('crypto');

function json(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

async function leerBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const igualSeguro = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/* ---------- admin session: signed cookie after Google sign-in ---------- */
const COOKIE = 'sc_admin';
const DURACION = 30 * 24 * 3600; // 30 days

function secreto() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('Falta SESSION_SECRET (mínimo 16 caracteres) en Vercel.');
  return s;
}
const firmar = (payload) => crypto.createHmac('sha256', secreto()).update(payload).digest('base64url');

function crearSesion(res, email, req) {
  const payload = Buffer.from(JSON.stringify({ email, exp: Math.floor(Date.now() / 1000) + DURACION })).toString('base64url');
  const seguro = !/^localhost|^127\./.test(String(req.headers.host || ''));
  res.setHeader('Set-Cookie', `${COOKIE}=${payload}.${firmar(payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DURACION}${seguro ? '; Secure' : ''}`);
}
function cerrarSesion(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

const adminsPermitidos = () => String(process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);

// returns the admin email or null
function usuario(req) {
  const raw = cookies(req)[COOKIE];
  if (!raw || !raw.includes('.')) return null;
  const [payload, firma] = raw.split('.');
  if (!igualSeguro(firma, firmar(payload))) return null;
  try {
    const { email, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (exp < Date.now() / 1000) return null;
    // removing an email from ADMIN_EMAILS kicks it out right away
    return adminsPermitidos().includes(String(email).toLowerCase()) ? email : null;
  } catch {
    return null;
  }
}

// Checks a Google Sign-In credential (ID token) with Google and our allow-list
async function verificarGoogle(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error('Falta GOOGLE_CLIENT_ID en Vercel.');
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!r.ok) return { ok: false, motivo: 'Google no aceptó el inicio de sesión.' };
  const t = await r.json();
  if (t.aud !== clientId) return { ok: false, motivo: 'Inicio de sesión de otra aplicación.' };
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) return { ok: false, motivo: 'Emisor inválido.' };
  if (String(t.email_verified) !== 'true') return { ok: false, motivo: 'El correo no está verificado.' };
  if (Number(t.exp) < Date.now() / 1000) return { ok: false, motivo: 'La sesión de Google expiró.' };
  const email = String(t.email).toLowerCase();
  if (!adminsPermitidos().includes(email)) return { ok: false, motivo: `${email} no tiene permiso para entrar.` };
  return { ok: true, email, nombre: t.given_name || t.name || email, foto: t.picture || null };
}

module.exports = { json, leerBody, cookies, igualSeguro, crearSesion, cerrarSesion, usuario, verificarGoogle, adminsPermitidos };
