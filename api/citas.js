// Admin API for the panel (requires Google sign-in)
const H = require('./_lib/http');
const C = require('./_lib/core');
const { crearStore } = require('./_lib/store');

module.exports = async (req, res) => {
  try {
    const email = H.usuario(req);
    if (!email) return H.json(res, 401, { error: 'Inicia sesión con Google.' });
    const store = crearStore();

    if (req.method === 'GET') {
      const hoy = C.hoyISO();
      const citas = C.ordenar(await store.todas());
      return H.json(res, 200, { email, hoy, servicios: C.SERVICIOS, resumen: C.resumen(citas, hoy), citas });
    }

    if (req.method === 'POST') {
      const b = await H.leerBody(req);
      if (b.accion === 'crear' || b.accion === 'editar') {
        const base = b.accion === 'editar' ? await store.obtener(b.id) : null;
        if (b.accion === 'editar' && !base) return H.json(res, 404, { error: 'No existe.' });
        const cita = {
          ...(base || { id: C.nuevoId(), estado: 'agendado', creado: new Date().toISOString(), por: email, origen: 'panel' }),
          nombre: String(b.nombre || '').trim().slice(0, 60),
          fecha: b.fecha,
          hora: b.hora,
          servicio: String(b.servicio || '').trim().slice(0, 60),
          valor: Math.max(0, Math.round(Number(b.valor))),
          nota: String(b.nota || '').trim().slice(0, 200),
        };
        if (base) cita.actualizado = new Date().toISOString();
        const errores = C.validarCita(cita);
        if (errores.length) return H.json(res, 400, { error: `Revisa: ${errores.join(', ')}` });
        await store.guardar(cita);
        return H.json(res, 200, { ok: true, cita });
      }
      if (b.accion === 'estado') {
        if (!['agendado', 'hecho', 'cancelado'].includes(b.estado)) return H.json(res, 400, { error: 'Estado inválido.' });
        const cita = await store.obtener(b.id);
        if (!cita) return H.json(res, 404, { error: 'No existe.' });
        cita.estado = b.estado;
        cita.actualizado = new Date().toISOString();
        await store.guardar(cita);
        return H.json(res, 200, { ok: true, cita });
      }
      if (b.accion === 'borrar') {
        await store.borrar(String(b.id));
        return H.json(res, 200, { ok: true });
      }
      return H.json(res, 400, { error: 'Acción desconocida.' });
    }

    res.setHeader('Allow', 'GET, POST');
    return H.json(res, 405, { error: 'Método no permitido' });
  } catch (e) {
    return H.json(res, 500, { error: e.message });
  }
};
