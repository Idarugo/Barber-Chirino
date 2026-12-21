(() => {
  const $ = (s) => document.querySelector(s);
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const DIAS_L = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

  const pesos = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL').replace(/,/g, '.');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sumar = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const wday = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
  const lunes = (iso) => sumar(iso, wday(iso) === 0 ? -6 : 1 - wday(iso));
  const diasDelMes = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

  const state = { data: null, hoy: null, sel: null, semana: null, mes: null, editId: null };

  /* ---------- api ---------- */
  async function api(path, opts = {}) {
    const r = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { mostrarLogin(); throw new Error(j.error || 'Sesión expirada'); }
    if (!r.ok) throw new Error(j.error || 'Error');
    return j;
  }
  const accion = (body) => api('/api/citas', { method: 'POST', body: JSON.stringify(body) });

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('is-on'), 2200);
  }

  /* ---------- login ---------- */
  function mostrarLogin(cfg) {
    $('#app').hidden = true;
    $('#login').hidden = false;
    if (!cfg) return api('/api/auth').then(mostrarLogin).catch(() => {});
    $('#devLogin').hidden = !cfg.dev;
    if (!cfg.clientId) {
      if (!cfg.dev) $('#loginErr').textContent = 'Falta configurar GOOGLE_CLIENT_ID en Vercel.';
      return;
    }
    const pintar = () => {
      if (!window.google?.accounts?.id) return setTimeout(pintar, 150);
      google.accounts.id.initialize({ client_id: cfg.clientId, callback: onGoogle, auto_select: true, ux_mode: 'popup' });
      google.accounts.id.renderButton($('#gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'es' });
    };
    pintar();
  }

  async function onGoogle(resp) {
    $('#loginErr').textContent = '';
    try {
      await api('/api/auth', { method: 'POST', body: JSON.stringify({ credential: resp.credential }) });
      iniciar();
    } catch (e) {
      $('#loginErr').textContent = e.message;
    }
  }

  $('#devLogin').addEventListener('click', async () => {
    await api('/api/auth', { method: 'POST', body: JSON.stringify({ dev: true }) });
    iniciar();
  });

  $('#logout').addEventListener('click', async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    window.google?.accounts?.id.disableAutoSelect();
    location.reload();
  });
  $('#logoutM').addEventListener('click', () => $('#logout').click());

  /* ---------- data ---------- */
  async function cargar() {
    const d = await api('/api/citas');
    state.data = d;
    if (!state.hoy || state.hoy !== d.hoy) {
      state.hoy = d.hoy;
      state.sel = state.sel || d.hoy;
      state.semana = state.semana || lunes(d.hoy);
      state.mes = state.mes || d.hoy.slice(0, 7);
    }
    pintar();
  }

  async function iniciar() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    await cargar();
    const mail = state.data.email;
    const nombre = mail.split('@')[0].replace(/[._\d]+/g, ' ').trim();
    $('#meName').textContent = nombre.replace(/\b\w/g, (l) => l.toUpperCase()) || 'Admin';
    $('#meAv').textContent = (nombre[0] || 'A').toUpperCase();
    $('#who').textContent = mail;
    const [y, m, d] = state.hoy.split('-').map(Number);
    $('#todayLbl').textContent = `${DIAS_L[wday(state.hoy)]} ${d} de ${MESES[m - 1]}, ${y}`;
    ir();
    llenarServicios();
    cargarTelegram();
    clearInterval(iniciar.t);
    iniciar.t = setInterval(() => { if (!document.hidden && !$('#sheet').open) cargar().catch(() => {}); }, 20000);
  }

  /* ---------- render ---------- */
  function pintar() {
    const { citas, resumen } = state.data;
    $('#kHoy').textContent = pesos(resumen.hoy);
    $('#kSemana').textContent = pesos(resumen.semana);
    $('#kMes').textContent = pesos(resumen.mes);
    $('#kMesLbl').textContent = `En ${MESES[Number(state.hoy.slice(5, 7)) - 1]}`;
    $('#kCortes').textContent = `${resumen.cortesMes} ${resumen.cortesMes === 1 ? 'servicio' : 'servicios'}`;
    $('#kCobrar').textContent = pesos(resumen.porCobrar);
    const hoyAct = citas.filter((c) => c.fecha === state.hoy && c.estado !== 'cancelado');
    const hoyPend = hoyAct.filter((c) => c.estado === 'agendado').length;
    $('#kHoyN').textContent = hoyAct.length ? `${hoyAct.length - hoyPend} de ${hoyAct.length} cortes listos` : 'Sin cortes hoy';
    $('#navHoy').textContent = hoyPend || '';

    // week strip
    const ini = state.semana;
    const fin = sumar(ini, 6);
    const [, mi, di] = ini.split('-').map(Number);
    const [, mf, df] = fin.split('-').map(Number);
    $('#wTitle').textContent = mi === mf ? `${di} – ${df} ${MESES[mf - 1]}` : `${di} ${MESES[mi - 1].slice(0, 3)} – ${df} ${MESES[mf - 1].slice(0, 3)}`;
    let html = '';
    for (let i = 0; i < 7; i++) {
      const iso = sumar(ini, i);
      const n = citas.filter((c) => c.fecha === iso && c.estado !== 'cancelado').length;
      html += `<button class="wd${iso === state.hoy ? ' is-today' : ''}${iso === state.sel ? ' is-sel' : ''}" data-d="${iso}">
        <span class="wd__n">${DIAS[wday(iso)]}</span><span class="wd__d">${Number(iso.slice(8))}</span><span class="wd__c">${n ? `${n} ✂` : ''}</span></button>`;
    }
    $('#wDays').innerHTML = html;

    // selected day
    const sel = state.sel;
    const rel = sel === state.hoy ? 'Hoy' : sel === sumar(state.hoy, 1) ? 'Mañana' : sel === sumar(state.hoy, -1) ? 'Ayer' : DIAS_L[wday(sel)];
    $('#dTitle').textContent = `${rel} · ${Number(sel.slice(8))} ${MESES[Number(sel.slice(5, 7)) - 1]}`;
    const delDia = citas.filter((c) => c.fecha === sel);
    $('#list').innerHTML = delDia.length ? delDia.map(itemCita).join('') : '<li class="empty">No hay cortes este día. Toca <b>+ Nuevo corte</b> o anótalo en Telegram.</li>';
    const activos = delDia.filter((c) => c.estado !== 'cancelado');
    const cobrado = delDia.filter((c) => c.estado === 'hecho').reduce((s, c) => s + c.valor, 0);
    $('#dTotal').innerHTML = activos.length ? `${activos.length} ${activos.length === 1 ? 'servicio' : 'servicios'} · cobrado <b>${pesos(cobrado)}</b> de ${pesos(activos.reduce((s, c) => s + c.valor, 0))}` : '';

    pintarMes();
    pintarClientes();
  }

  function itemCita(c) {
    const acts = c.estado === 'agendado'
      ? `<button class="chip chip--ok" data-act="hecho" data-id="${c.id}">✓ Hecho y cobrado</button><button class="chip chip--x" data-act="cancelado" data-id="${c.id}">✕ Cancelar</button>`
      : `<button class="chip chip--lite" data-act="agendado" data-id="${c.id}">↩ Volver a agendado</button>`;
    return `<li class="cita is-${c.estado}">
      <span class="cita__h">${esc(c.hora)}</span>
      <div><div class="cita__n">${esc(c.nombre)}${c.origen === 'telegram' ? '<span class="badge badge--tg">Telegram</span>' : ''}</div>
        <div class="cita__s"><em>${esc(c.servicio)}</em>${c.nota ? ` · ${esc(c.nota)}` : ''}</div></div>
      <span class="cita__v">${pesos(c.valor)}</span>
      <div class="cita__acts">${acts}<button class="chip chip--lite" data-act="editar" data-id="${c.id}">✎ Editar</button><button class="chip chip--lite" data-act="borrar" data-id="${c.id}">🗑</button></div>
    </li>`;
  }

  function pintarMes() {
    const ym = state.mes;
    const [y, m] = ym.split('-').map(Number);
    $('#mTitle').textContent = `${MESES[m - 1]} ${y}`;
    const hechas = state.data.citas.filter((c) => c.estado === 'hecho' && c.fecha.startsWith(ym));
    const total = hechas.reduce((s, c) => s + c.valor, 0);
    const porDia = Array.from({ length: diasDelMes(ym) }, (_, i) => {
      const iso = `${ym}-${String(i + 1).padStart(2, '0')}`;
      return { iso, v: hechas.filter((c) => c.fecha === iso).reduce((s, c) => s + c.valor, 0) };
    });
    const max = Math.max(1, ...porDia.map((d) => d.v));
    $('#chart').innerHTML = porDia.map((d) => `<div class="chart__bar${d.v ? ' has' : ''}${d.iso === state.hoy ? ' is-today' : ''}" style="height:${Math.max(2, (d.v / max) * 100)}%" data-tip="${Number(d.iso.slice(8))}: ${pesos(d.v)}"></div>`).join('');

    const agrupar = (key) => {
      const map = new Map();
      for (const c of hechas) { const k = c[key]; const o = map.get(k) || { n: 0, v: 0 }; o.n++; o.v += c.valor; map.set(k, o); }
      return [...map.entries()].sort((a, b) => b[1].v - a[1].v);
    };
    const barras = (rows) => {
      if (!rows.length) return '<li style="color:var(--muted)">Aún no hay servicios cobrados este mes.</li>';
      const top = rows[0][1].v || 1;
      return rows.slice(0, 6).map(([k, o]) => `<li><span>${esc(k)} <small style="color:var(--muted)">×${o.n}</small></span><b>${pesos(o.v)}</b><i style="--w:${(o.v / top) * 100}%"></i></li>`).join('');
    };
    $('#bySvc').innerHTML = barras(agrupar('servicio'));
    $('#byClient').innerHTML = barras(agrupar('nombre'));
    $('#mTotal').textContent = pesos(total);
    $('#mN').textContent = hechas.length;
    $('#mProm').textContent = pesos(hechas.length ? total / hechas.length : 0);
    $('#csvBtn span').textContent = `Descargar ${MESES[m - 1]} en Excel`;
  }

  function pintarClientes() {
    const map = new Map();
    for (const c of state.data.citas) {
      if (c.estado === 'cancelado') continue;
      const k = c.nombre.trim().toLowerCase();
      const o = map.get(k) || { nombre: c.nombre.trim(), n: 0, total: 0, ultima: '', svc: new Map() };
      if (c.estado === 'hecho') { o.n++; o.total += c.valor; if (c.fecha > o.ultima) o.ultima = c.fecha; }
      o.svc.set(c.servicio, (o.svc.get(c.servicio) || 0) + 1);
      if (!o.proxima && c.estado === 'agendado' && c.fecha >= state.hoy) o.proxima = c.fecha;
      map.set(k, o);
    }
    const q = $('#cSearch').value.trim().toLowerCase();
    const rows = [...map.values()].filter((o) => !q || o.nombre.toLowerCase().includes(q)).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
    $('#cCount').textContent = map.size;
    const fecha = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${MESES[m - 1].slice(0, 3)}`; };
    $('#cBody').innerHTML = rows.length ? rows.map((o) => {
      const fav = [...o.svc.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const ult = o.ultima ? fecha(o.ultima) : (o.proxima ? `Agendado ${fecha(o.proxima)}` : '—');
      return `<tr><td><div class="cli"><span class="cli__av">${esc(o.nombre[0].toUpperCase())}</span>${esc(o.nombre)}</div></td><td>${o.n}</td><td class="muted">${esc(fav)}</td><td class="muted">${ult}</td><td class="r">${pesos(o.total)}</td></tr>`;
    }).join('') : `<tr><td colspan="5" class="muted" style="text-align:center;padding:28px">${q ? 'Nadie con ese nombre.' : 'Aún no hay clientes. Anota el primer corte.'}</td></tr>`;
  }
  $('#cSearch').addEventListener('input', pintarClientes);

  /* ---------- navigation ---------- */
  const VISTAS = { agenda: ['Gestión', 'Agenda'], ganancias: ['Gestión', 'Ganancias'], clientes: ['Gestión', 'Clientes'], telegram: ['Ajustes', 'Telegram'] };
  function ir() {
    const v = VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'agenda';
    document.querySelectorAll('.view').forEach((el) => { el.hidden = el.dataset.view !== v; });
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('is-on', a.dataset.nav === v));
    $('#crumb').textContent = VISTAS[v][0];
    $('#pageTitle').textContent = VISTAS[v][1];
    document.title = `${VISTAS[v][1]} · Barber Chirino`;
    if (v === 'telegram') cargarTelegram();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', ir);
  document.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', () => abrirForm(null)));
  $('#wToday').addEventListener('click', () => { state.sel = state.hoy; state.semana = lunes(state.hoy); pintar(); });

  /* ---------- interactions ---------- */
  $('#wDays').addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    state.sel = b.dataset.d;
    pintar();
  });
  $('#wPrev').addEventListener('click', () => { state.semana = sumar(state.semana, -7); state.sel = state.semana; pintar(); });
  $('#wNext').addEventListener('click', () => { state.semana = sumar(state.semana, 7); state.sel = state.semana; pintar(); });
  const moverMes = (n) => { const [y, m] = state.mes.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); state.mes = d.toISOString().slice(0, 7); pintarMes(); };
  $('#mPrev').addEventListener('click', () => moverMes(-1));
  $('#mNext').addEventListener('click', () => moverMes(1));

  $('#list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id } = b.dataset;
    const cita = state.data.citas.find((c) => c.id === id);
    try {
      if (act === 'editar') return abrirForm(cita);
      if (act === 'borrar') {
        if (!confirm(`¿Borrar el corte de ${cita.nombre}? No se puede deshacer.`)) return;
        await accion({ accion: 'borrar', id });
        toast('Borrado');
      } else {
        await accion({ accion: 'estado', id, estado: act });
        toast(act === 'hecho' ? `🔥 +${pesos(cita.valor)}` : act === 'cancelado' ? 'Cancelado' : 'Vuelve a agendado');
      }
      await cargar();
    } catch (err) { toast(err.message); }
  });

  /* form */
  function llenarServicios() {
    const sel = $('#svcSel');
    sel.innerHTML = state.data.servicios.map((s) => `<option value="${esc(s.nombre)}" data-v="${s.valor}">${esc(s.nombre)} · ${pesos(s.valor)}</option>`).join('') + '<option value="__otro">Otro servicio…</option>';
  }
  $('#svcSel').addEventListener('change', (e) => {
    const opt = e.target.selectedOptions[0];
    const otro = e.target.value === '__otro';
    $('#otroWrap').hidden = !otro;
    if (!otro) $('#form').valor.value = opt.dataset.v;
    else $('#form').servicio.focus();
  });

  function abrirForm(cita) {
    const f = $('#form');
    f.reset();
    $('#formErr').textContent = '';
    state.editId = cita ? cita.id : null;
    $('#formTitle').textContent = cita ? 'Editar corte' : 'Nuevo corte';
    const conocido = cita && state.data.servicios.some((s) => s.nombre === cita.servicio);
    f.nombre.value = cita?.nombre || '';
    f.fecha.value = cita?.fecha || state.sel;
    f.hora.value = cita?.hora || '';
    f.svc.value = cita ? (conocido ? cita.servicio : '__otro') : state.data.servicios[0].nombre;
    $('#otroWrap').hidden = f.svc.value !== '__otro';
    f.servicio.value = cita && !conocido ? cita.servicio : '';
    f.valor.value = cita ? cita.valor : state.data.servicios[0].valor;
    f.nota.value = cita?.nota || '';
    $('#sheet').showModal();
    if (!cita) f.nombre.focus();
  }
  $('#cancelForm').addEventListener('click', () => $('#sheet').close());

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const servicio = f.svc.value === '__otro' ? f.servicio.value.trim() : f.svc.value;
    if (!servicio) { $('#formErr').textContent = 'Escribe el servicio.'; return; }
    try {
      await accion({ accion: state.editId ? 'editar' : 'crear', id: state.editId, nombre: f.nombre.value, fecha: f.fecha.value, hora: f.hora.value, servicio, valor: f.valor.value, nota: f.nota.value });
      $('#sheet').close();
      state.sel = f.fecha.value;
      state.semana = lunes(f.fecha.value);
      toast(state.editId ? 'Guardado' : '✂️ Agendado');
      if (location.hash !== '#agenda' && location.hash) location.hash = '#agenda';
      await cargar();
    } catch (err) { $('#formErr').textContent = err.message; }
  });

  /* CSV export (opens in Excel) */
  $('#csvBtn').addEventListener('click', () => {
    const rows = state.data.citas.filter((c) => c.fecha.startsWith(state.mes));
    const cab = ['Fecha', 'Hora', 'Cliente', 'Servicio', 'Valor', 'Estado', 'Nota', 'Origen'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lineas = [cab, ...rows.map((c) => [c.fecha.split('-').reverse().join('-'), c.hora, c.nombre, c.servicio, c.valor, c.estado, c.nota || '', c.origen || ''])].map((r) => r.map(q).join(';'));
    const blob = new Blob(['\ufeff' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `agenda-chirino-${state.mes}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  /* ---------- telegram linking ---------- */
  async function cargarTelegram() {
    try {
      const t = await api('/api/vincular');
      state.tg = t;
      if (!t.listo) $('#tgInfo').innerHTML = 'Falta crear el bot y poner <code>TELEGRAM_BOT_TOKEN</code> en Vercel. Puedes generar el código igual.';
      else if (t.bot) $('#tgInfo').innerHTML = `Bot: <b>@${esc(t.bot)}</b>. Anota así: <code>Matías mañana 15:30 corte</code>`;
      $('#navTg').textContent = t.cuentas.length || '';
      $('#tgList').innerHTML = t.cuentas.length ? t.cuentas.map((c) => `<li><div>✅ ${esc(c.nombre)}${c.usuario ? ` <span>@${esc(c.usuario)}</span>` : ''}<br><span>Conectado el ${new Date(c.desde).toLocaleDateString('es-CL')}</span></div><button type="button" data-unlink="${esc(c.id)}">Quitar</button></li>`).join('') : '<li class="muted">Todavía no hay cuentas conectadas.</li>';
      if (t.cuentas.length && !$('#tgCode').hidden && cargarTelegram.esperando < t.cuentas.length) {
        $('#tgCode').hidden = true;
        clearInterval(cargarTelegram.t);
        toast('✅ Telegram conectado');
      }
    } catch (e) { $('#tgInfo').textContent = e.message; }
  }

  $('#tgBtn').addEventListener('click', async () => {
    try {
      const r = await api('/api/vincular', { method: 'POST', body: '{}' });
      cargarTelegram.esperando = state.tg?.cuentas.length || 0;
      $('#tgNum').textContent = r.codigo.replace(/(\d{3})(\d{3})/, '$1 $2');
      $('#tgLink').hidden = !r.link;
      if (r.link) $('#tgLink').href = r.link;
      $('#tgCode').hidden = false;
      clearInterval(cargarTelegram.t);
      const tick = () => {
        const s = Math.max(0, Math.round((r.vence - Date.now()) / 1000));
        $('#tgTime').textContent = s ? `Vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Venció. Genera otro.';
        if (s % 5 === 0) cargarTelegram();
        if (!s) clearInterval(cargarTelegram.t);
      };
      tick();
      cargarTelegram.t = setInterval(tick, 1000);
    } catch (e) { toast(e.message); }
  });

  $('#tgList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unlink]');
    if (!b || !confirm('¿Quitar el acceso de esta cuenta de Telegram?')) return;
    try { await api(`/api/vincular?id=${encodeURIComponent(b.dataset.unlink)}`, { method: 'DELETE' }); toast('Acceso quitado'); cargarTelegram(); } catch (err) { toast(err.message); }
  });

  /* ---------- boot ---------- */
  api('/api/auth').then((cfg) => (cfg.email ? iniciar() : mostrarLogin(cfg))).catch(() => mostrarLogin({}));
})();
