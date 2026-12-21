// Admin login with Google. GET: who am I · POST: sign in · DELETE: sign out
const H = require('./_lib/http');

const esLocal = (req) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(String(req.headers.host || ''));

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') {
      return H.json(res, 200, { email: H.usuario(req), clientId: process.env.GOOGLE_CLIENT_ID || null, dev: process.env.AGENDA_DEV === '1' && esLocal(req) });
    }
    if (req.method === 'DELETE') {
      H.cerrarSesion(res);
      return H.json(res, 200, { ok: true });
    }
    if (req.method === 'POST') {
      const body = await H.leerBody(req);
      // local testing only: never active on the real site
      if (body.dev && process.env.AGENDA_DEV === '1' && esLocal(req)) {
        const email = H.adminsPermitidos()[0] || 'dev@local';
        H.crearSesion(res, email, req);
        return H.json(res, 200, { ok: true, email });
      }
      if (!body.credential) return H.json(res, 400, { error: 'Falta la credencial de Google.' });
      const v = await H.verificarGoogle(body.credential);
      if (!v.ok) return H.json(res, 403, { error: v.motivo });
      H.crearSesion(res, v.email, req);
      return H.json(res, 200, { ok: true, email: v.email, nombre: v.nombre, foto: v.foto });
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return H.json(res, 405, { error: 'Método no permitido' });
  } catch (e) {
    return H.json(res, 500, { error: e.message });
  }
};
