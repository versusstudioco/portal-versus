/* ===========================================================
 Versus · Agente de contenido — Frontend
 =========================================================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

const state = { meta: null };

// Aviso breve tipo toast (el Team no tenía uno). Se usa, p. ej., al guardar un borrador.
function flash(msg) {
 try {
   let t = document.getElementById('vsFlash');
   if (!t) { t = document.createElement('div'); t.id = 'vsFlash'; t.className = 'vs-flash'; document.body.appendChild(t); }
   t.textContent = msg; t.classList.add('vs-flash--on');
   clearTimeout(flash._t); flash._t = setTimeout(() => { t.classList.remove('vs-flash--on'); }, 2200);
 } catch (_) {}
}

// ===== AVISO DE VERSIÓN =====
// El Team carga sus scripts con ?v=<build>. Este valor DEBE coincidir con el ?v= de team/index.html.
// Comprueba contra la versión desplegada y avisa si hay una nueva (sin recargar a la fuerza: el equipo
// puede estar escribiendo). El chip del sidebar confirma "estás en la última versión".
const VS_TEAM_BUILD = '20261110a';
(function () {
  let nueva = ''; // build nuevo detectado (si lo hay)
  const chip = () => document.getElementById('vsVerChip');
  const pintar = (estado) => {
    const el = chip(); if (!el) return;
    if (estado === 'nueva') {
      el.textContent = '🔄 Actualizar';
      el.title = 'Hay una versión nueva del portal (' + nueva + '). Toca para actualizar.';
      el.classList.add('vs-ver--nueva'); el.style.cursor = 'pointer';
    } else if (estado === 'aldia') {
      el.textContent = '✓ v' + VS_TEAM_BUILD;
      el.title = 'Estás en la última versión del portal.';
      el.classList.remove('vs-ver--nueva'); el.style.cursor = 'default';
    } else {
      el.textContent = 'v' + VS_TEAM_BUILD; el.title = 'Versión del portal';
    }
  };
  const actualizar = () => { try { location.replace(location.pathname + '?u=' + (nueva || Date.now())); } catch (_) { location.reload(); } };
  const revisar = () => {
    fetch('/team/index.html?cb=' + Date.now(), { cache: 'no-store' })
      .then(r => r.text())
      .then(t => {
        const m = t.match(/app\.js\?v=([0-9a-z]+)/i);
        if (m && m[1] && m[1] !== VS_TEAM_BUILD) {
          const yaAvisado = nueva === m[1];
          nueva = m[1]; pintar('nueva');
          if (!yaAvisado) flash('Hay una versión nueva del portal · toca "Actualizar" abajo a la izquierda');
        } else { pintar('aldia'); }
      })
      .catch(() => {});
  };
  document.addEventListener('DOMContentLoaded', () => {
    pintar('aldia');
    const el = chip();
    if (el) el.addEventListener('click', () => { if (nueva) actualizar(); });
    setTimeout(revisar, 4000);            // primera comprobación al entrar
    setInterval(revisar, 3 * 60 * 1000);  // y cada 3 minutos
    // Al volver a la pestaña, revisa de una.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); });
  });
})();

const PLATFORM_LABEL = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' };

async function api(path, opts = {}) {
 // Modo Firebase (estático, sin servidor): lo resuelve versus-fb.js
 if (window.VFB) return window.VFB.api(path, opts);
 const res = await fetch(path, {
 headers: { 'content-type': 'application/json' },
 ...opts,
 body: opts.body ? JSON.stringify(opts.body) : undefined
 });
 const data = await res.json().catch(() => ({}));
 return { ok: res.ok, status: res.status, data };
}

/* ---------------- Google Calendar (por persona, client-side) ---------------- */
const GCAL_CLIENT_ID = '90547953290-q0gafiktth5olu716budbg54iferfji3.apps.googleusercontent.com';
const GCAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const gcal = {
  token: null, expiry: 0, tokenClient: null, _cb: null,
  init() {
    if (this.tokenClient || !(window.google && google.accounts && google.accounts.oauth2)) return;
    this.tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GCAL_CLIENT_ID, scope: GCAL_SCOPE,
      callback: (resp) => {
        if (resp && resp.access_token) {
          this.token = resp.access_token; this.expiry = Date.now() + ((resp.expires_in || 3500) * 1000);
          try { sessionStorage.setItem('gcal_t', this.token); sessionStorage.setItem('gcal_e', this.expiry); } catch (e) {}
          const cb = this._cb; this._cb = null; if (cb) cb();
        }
      },
      error_callback: (err) => {
        this._cb = null;
        const t = (err && (err.type || err.message)) || '';
        if (String(t).indexOf('access_denied') >= 0 || String(t).indexOf('denied') >= 0) {
          alert('Esa cuenta de Google todavía no está autorizada para el portal.\n\nPara habilitarla: el admin debe entrar a Google Cloud → APIs y servicios → Pantalla de consentimiento OAuth → Usuarios de prueba, y agregar ese correo. Después vuelve a conectar aquí.');
        } else if (String(t).indexOf('popup') >= 0) {
          alert('Se cerró la ventana de Google antes de terminar. Inténtalo de nuevo y no cierres la ventana.');
        } else if (t) {
          alert('No se pudo conectar Google Calendar: ' + t);
        }
      }
    });
  },
  connected() {
    if (this.token && Date.now() < this.expiry - 60000) return true;
    try { const t = sessionStorage.getItem('gcal_t'), e = +sessionStorage.getItem('gcal_e'); if (t && e && Date.now() < e - 60000) { this.token = t; this.expiry = e; return true; } } catch (_) {}
    return false;
  },
  connect(cb, force) { this.init(); if (!this.tokenClient) { alert('Google aún no cargó. Recarga la página e inténtalo de nuevo.'); return; } this._cb = cb || null; if (force) { this.token = null; this.expiry = 0; try { sessionStorage.removeItem('gcal_t'); sessionStorage.removeItem('gcal_e'); } catch (_) {} } this.tokenClient.requestAccessToken({ prompt: force ? 'select_account consent' : (this.connected() ? '' : 'consent') }); },
  disconnect() { this.token = null; this.expiry = 0; try { sessionStorage.removeItem('gcal_t'); sessionStorage.removeItem('gcal_e'); } catch (_) {} },
  ensure(cb) { if (this.connected()) cb(); else this.connect(cb); },
  async apiCall(path, opts = {}) {
    const r = await fetch('https://www.googleapis.com/calendar/v3' + path, { ...opts, headers: { 'Authorization': 'Bearer ' + this.token, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    if (r.status === 401) { this.token = null; try { sessionStorage.removeItem('gcal_t'); } catch (_) {} throw new Error('Tu sesión de Google expiró, reconéctate.'); }
    return r.json();
  },
  today() { const s = new Date(); s.setHours(0, 0, 0, 0); const e = new Date(); e.setHours(23, 59, 59, 999); return this.apiCall('/calendars/primary/events?timeMin=' + s.toISOString() + '&timeMax=' + e.toISOString() + '&singleEvents=true&orderBy=startTime'); },
  crear(ev) { return this.apiCall('/calendars/primary/events?sendUpdates=all', { method: 'POST', body: JSON.stringify(ev) }); }
};
function renderAgenda() {
  const el = $('#mdAgenda'); if (!el) return;
  if (!gcal.connected()) {
    el.innerHTML = `<div class="md-list"><div class="md-row"><div class="md-row__t">Conecta tu Google Calendar<small>Para ver tu agenda, crear reuniones y bloquear tiempo</small></div><div class="md-row__r"><button class="md-gcal" id="gcalConnect">Conectar</button></div></div></div>`;
    const c = $('#gcalConnect'); if (c) c.onclick = () => gcal.connect(() => renderAgenda());
    return;
  }
  el.innerHTML = '<div class="md-empty">Cargando tu agenda…</div>';
  gcal.today().then(d => {
    const items = (d.items || []);
    el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;margin-bottom:.5rem"><button class="md-gcal" id="gcalSwitch" title="Conectar o cambiar a otra cuenta de Google">Cambiar cuenta</button><button class="btn btn--primary btn--sm" id="gcalNew">Nueva reunión / bloque</button></div>` +
      (items.length ? `<div class="md-list">${items.map(ev => { const hora = (ev.start && ev.start.dateTime) ? new Date(ev.start.dateTime).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) : 'Todo el día'; return `<div class="md-row"><div class="md-row__t">${esc(ev.summary || '(sin título)')}<small>${hora}</small></div><div class="md-row__r">${ev.htmlLink ? `<a class="md-gcal" href="${ev.htmlLink}" target="_blank" rel="noopener">Abrir</a>` : ''}</div></div>`; }).join('')}</div>` : '<div class="md-empty">Sin eventos en tu calendario hoy.</div>');
    const n = $('#gcalNew'); if (n) n.onclick = openNuevaReunion;
    const sw = $('#gcalSwitch'); if (sw) sw.onclick = () => gcal.connect(() => renderAgenda(), true);
  }).catch(e => {
    el.innerHTML = `<div class="md-empty">${esc(e.message || 'No se pudo leer el calendario')} <button class="md-gcal" id="gcalRe">Reconectar</button></div>`;
    const b = $('#gcalRe'); if (b) b.onclick = () => gcal.connect(() => renderAgenda());
  });
}
function openNuevaReunion() {
  const hoy = new Date().toISOString().slice(0, 10);
  const html = `<div class="g-modal" id="nrModal"><div class="g-modal__box glass">
    <h3>Nueva reunión / bloque</h3>
    <div class="form-grid" style="margin:.6rem 0">
      <label class="select select--grow"><span>Título</span><input id="nrTitle" placeholder="Editar Reel Persé / Reunión cliente"></label>
      <label class="select"><span>Fecha</span><input id="nrDate" type="date" value="${hoy}"></label>
      <label class="select"><span>Inicio</span><input id="nrHi" type="time" value="08:00"></label>
      <label class="select"><span>Fin</span><input id="nrHf" type="time" value="08:30"></label>
    </div>
    <label class="select" style="display:block;margin-bottom:.6rem"><span>Invitar (correos separados por coma, opcional)</span><input id="nrInv" placeholder="veronica@gmail.com, michelle@gmail.com"></label>
    <div class="g-modal__actions"><button class="btn btn--ghost btn--sm" id="nrCancel">Cancelar</button><button class="btn btn--primary btn--sm" id="nrSave">Crear en mi Calendar</button></div>
  </div></div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  const close = () => $('#nrModal').remove();
  $('#nrCancel').onclick = close; $('#nrModal').onclick = e => { if (e.target.id === 'nrModal') close(); };
  $('#nrSave').onclick = () => {
    const title = $('#nrTitle').value.trim(); if (!title) { $('#nrTitle').focus(); return; }
    const d = $('#nrDate').value, hi = $('#nrHi').value, hf = $('#nrHf').value;
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone) || 'America/Bogota';
    const ev = { summary: title, description: 'Creado desde Versus Portal', start: { dateTime: d + 'T' + hi + ':00', timeZone: tz }, end: { dateTime: d + 'T' + (hf || hi) + ':00', timeZone: tz } };
    const inv = $('#nrInv').value.split(',').map(s => s.trim()).filter(Boolean); if (inv.length) ev.attendees = inv.map(email => ({ email }));
    const btn = $('#nrSave'); btn.disabled = true; btn.textContent = 'Creando…';
    gcal.ensure(async () => { try { await gcal.crear(ev); close(); renderAgenda(); } catch (e) { btn.disabled = false; btn.textContent = 'Crear en mi Calendar'; alert(e.message || 'No se pudo crear'); } });
  };
}

/* ---------------- Tema (claro / oscuro) ---------------- */
function applyTheme(dark) {
 document.documentElement.classList.toggle('dark', dark);
 document.body.classList.toggle('dark', dark);
 try { localStorage.setItem('vs_team_theme', dark ? 'dark' : 'light'); } catch (e) {}
}
(function () { try { if (localStorage.getItem('vs_team_theme') === 'dark') { document.documentElement.classList.add('dark'); document.body.classList.add('dark'); } } catch (e) {} })();
function rerenderLogos() {
 const av = document.getElementById('view-archivos');
 if (av && !av.classList.contains('hidden')) {
 if (state.marcaActiva) openMarca(state.marcaActiva.marca, state.marcaActiva.sector);
 else if (state.hubMarcas) renderMarcasGrid();
 }
}
document.getElementById('themeTgl')?.addEventListener('click', () => { applyTheme(!document.body.classList.contains('dark')); rerenderLogos(); });

/* ---------------- Auth ---------------- */
async function checkSession() {
 const { ok, data } = await api('/api/me');
 if (ok && data.authenticated) {
 if (!data.esEquipo) {
 // Solo cuentas del equipo entran aquí. Cliente o cuenta sin registro => fuera.
 await api('/api/logout', { method: 'POST' });
 show('#login'); hide('#app');
 const err = $('#loginError');
 if (err) err.innerHTML = data.type === 'client'
 ? 'Esa cuenta es de <b>cliente</b>, no entra al panel del equipo. Entra por el <a href="/clientes/" style="color:#F90000;font-weight:700">Portal de Clientes</a>.'
 : 'Esta cuenta no está registrada en el equipo. Pídele al administrador que te cree un usuario de equipo.';
 return;
 }
 enterApp(data);
 } else {
 show('#login'); hide('#app');
 }
}

$('#loginForm').addEventListener('submit', async (e) => {
 e.preventDefault();
 const btn = $('#loginBtn');
 const err = $('#loginError');
 err.textContent = '';
 btn.disabled = true; btn.textContent = 'Entrando…';
 const { ok, data } = await api('/api/login', {
 method: 'POST',
 body: { username: $('#username').value, password: $('#password').value }
 });
 btn.disabled = false; btn.textContent = 'Entrar';
 if (ok) {
 await checkSession();
 } else {
 err.textContent = data.error || 'No se pudo iniciar sesión';
 }
});

$('#logoutBtn').addEventListener('click', async () => {
 await api('/api/logout', { method: 'POST' });
 location.reload();
});

async function enterApp(me) {
 hide('#login'); show('#app');
 state.me = me;
 $('#userName').textContent = (me.name || 'Versus') + (me.area ? ' · ' + me.area : '');
 $('.avatar').textContent = (me.name || 'V').trim().charAt(0).toUpperCase();
 $('#navConfig')?.classList.remove('hidden'); // Configuración: agenda personal (todos) + ajustes de admin
 if (me.role === 'admin') { $('#navEquipo').classList.remove('hidden'); }
 revelarWorkspaces(me); // Muestra el workspace de cada área (admin ve todos)
 const badge = $('#aiBadge');
 if (me.aiEnabled) { badge.textContent = '● IA activa' + (me.provider === 'gemini' ? ' · Gemini' : me.provider === 'claude' ? ' · Claude' : ''); badge.className = 'ai-badge on'; }
 else { badge.textContent = '● Modo demo'; badge.className = 'ai-badge demo'; }
 $('#viewTitle').textContent = VIEW_META.inicio[0];
 $('#viewSub').textContent = VIEW_META.inicio[1];
 loadInicio().catch(e => { const o = $('#inicioOut'); if (o) o.innerHTML = `<div class="md-none">No se pudo cargar tu día. <button class="btn btn--ghost btn--sm" onclick="loadInicio()">Reintentar</button></div>`; });
 loadMeta().catch(() => {}); // en segundo plano, para los selects de las demás vistas
 api('/api/team/people').then(r => { if (r.ok && r.data.people) state.teamPeople = r.data.people; }).catch(() => {}); // para el selector de Responsable
}

/* ---------------- Navegación por rol ---------------- */
// "Mi trabajo" es solo Mis tareas (el flujo diario vive en Flujo y en Mi día).
// "Estrategia · Radar" se muestra al área de Estrategia y al admin.
function esArea(me, needle) {
 return [].concat(me.areas || [], me.area || []).map(a => String(a).toLowerCase()).some(a => a.indexOf(needle) >= 0);
}
function revelarWorkspaces(me) {
 const esAdmin = me.role === 'admin';
 // Mi trabajo → Mis tareas (todo el equipo)
 const tareas = document.getElementById('nav_mistareas');
 if (tareas) tareas.classList.remove('hidden');
 const secW = document.getElementById('navWorkSec'); if (secW) secW.hidden = false;
 // Estrategia → Radar (Estrategia o admin)
 const verRadar = esAdmin || esArea(me, 'estrateg');
 const radar = document.getElementById('nav_radar');
 if (radar) radar.classList.toggle('hidden', !verRadar);
 const secE = document.getElementById('navEstSec'); if (secE) secE.hidden = !verRadar;
}

/* ---------------- Meta / selects ---------------- */
async function loadMeta() {
 const { data } = await api('/api/meta');
 state.meta = data;
 // Filtros de tendencias
 fillSelect('#fNiche', data.niches || [], 'slug', 'label', 'Todos');
 fillSelect('#fCountry', data.countries || [], 'code', 'label', 'Todos');
 fillSelect('#fPlatform', (data.platforms || []).map(p => ({ v: p, l: PLATFORM_LABEL[p] })), 'v', 'l', 'Todas');
 fillSelect('#fType', data.types || [], 'slug', 'label', 'Orgánico + Ads');
 // Selects de generadores (todos aceptan texto libre en el campo de tema)
 ['#rCountry', '#iCountry', '#hCountry'].forEach(id => fillSelect(id, data.countries, 'code', 'label'));
 ['#iCategory', '#hCategory'].forEach(id => fillSelect(id, data.contentCategories || [], 'slug', 'label', 'Sin tono específico'));
 fillSelect('#rCategory', data.contentCategories || [], 'slug', 'label', 'Sin tono específico');
 fillSelect('#cCountry', data.countries, 'code', 'label');
 fillSelect('#cCategory', data.contentCategories || [], 'slug', 'label', 'Sin tono específico');
 fillSelect('#cObjetivo', data.captionObjectives || [], 'slug', 'label');
 // Marcas (para contexto por cliente en captions)
 api('/api/marca/lista').then(({ data }) => {
 const sel = $('#cMarca');
 if (sel && data.marcas) { data.marcas.forEach(m => { const o = document.createElement('option'); o.value = m.marca; o.textContent = m.marca; sel.appendChild(o); }); }
 });
 initCaptionContext();
 // Chips de sugerencia: atajos, pero el campo acepta cualquier palabra.
 const chips = $('#rChips');
 chips.innerHTML = '<span class="chips__label">Sugerencias:</span>' +
 (data.niches || []).map(n => `<button class="chip" data-topic="${esc(n.label)}">${esc(n.label)}</button>`).join('');
 $$('#rChips .chip').forEach(c => c.addEventListener('click', () => {
 $('#rTopic').value = c.dataset.topic;
 loadRadar(false);
 }));
 ['#iPlatform', '#cPlatform', '#hPlatform'].forEach(id =>
 fillSelect(id, data.platforms.map(p => ({ v: p, l: PLATFORM_LABEL[p] })), 'v', 'l'));
}

function fillSelect(sel, items, valKey, labelKey, allLabel) {
 const el = $(sel);
 el.innerHTML = allLabel ? `<option value="">${allLabel}</option>` : '';
 items.forEach(it => {
 const o = document.createElement('option');
 o.value = it[valKey]; o.textContent = it[labelKey];
 el.appendChild(o);
 });
}

/* ---------------- Navegación ---------------- */
const VIEW_META = {
 inicio: ['Mi día', 'Tu guía de hoy'],
 calendario: ['Calendario', 'Qué sale cada día por marca — el cronograma del ciclo'],
 gestion: ['Gestión de marcas', 'Cómo va cada marca en su ciclo: metas, avance y qué falta programar'],
 flujo: ['Flujo de producción', 'Tablero de esta semana: arrastra cada pieza entre etapas (idea → publicada)'],
 metricas: [' Métricas', 'Rendimiento real por marca — leído del Portal de clientes (Firebase)'],
 archivos: ['Marcas', 'Cada marca es su universo: calendario, métricas, estrategia y archivos'],
 mistareas: [' Mis tareas', 'Tu día: tareas asignadas, por cliente y por estado'],
 equipo: [' Equipo', 'Administra personas, asigna tareas y revisa la ejecución'],
 altas: [' Formularios', 'Crea el typeform, comparte el link y revisa las respuestas de marcas nuevas'],
 config: [' Configuración', 'Tu agenda de Google Calendar, cuentas de cliente y ajustes'],
 radar: [' Estrategia · Radar', 'Análisis de tendencias en vivo por país y categoría'],
 ideas: [' Estrategia · Ideas y guiones', 'Ideas y estructura de creativos según lo que está en tendencia'],
 tendencias: [' Estrategia · Biblioteca', 'Estructuras ganadoras de referencia'],
 produccion: [' Producción', 'Qué grabar por marca — el material que alimenta a Creativa'],
 edicion: [' Creativa', 'Editar y diseñar: cola por prioridad'],
 community: [' Community', 'Calendario: qué publicar y cuándo, retrasos e historias'],
 captions: [' Community · Captions', 'Copys estratégicos por plataforma'],
 hashtags: [' Community · Hashtags', 'Mezcla estratégica de hashtags'],
 pauta: [' Pauta', 'Gasto por semana por marca, conectado al Portal de clientes']
};
$$('.nav__item').forEach(btn => {
 btn.addEventListener('click', () => {
 const view = btn.dataset.view;
 hideTopbarLogo(); // el logo de marca solo se muestra dentro de una marca
 $$('.nav__item').forEach(b => b.classList.toggle('active', b === btn));
 $$('.view').forEach(v => v.classList.add('hidden'));
 $('#view-' + view).classList.remove('hidden');
 $('#viewTitle').textContent = VIEW_META[view][0];
 $('#viewSub').textContent = VIEW_META[view][1];
 if (view === 'inicio') loadInicio();
 if (view === 'calendario') loadCalendario();
 if (view === 'pauta') loadPauta();
 if (view === 'flujo') loadFlujo();
 if (view === 'metricas' && !state.metricasLoaded) loadMetricas();
 if (view === 'archivos') loadArchivos();
 if (view === 'mistareas') loadMisTareas();
 if (view === 'equipo') loadEquipo();
 if (view === 'altas') loadAltas();
 if (view === 'config') loadConfig();
 if (view === 'produccion') loadProduccion();
 if (view === 'edicion') loadEdicion();
 if (view === 'community') loadCommunity();
 closeNav();
 });
});

/* ---------------- Menú móvil (drawer) ---------------- */
function closeNav() { document.getElementById('app')?.classList.remove('nav-open'); }
function toggleNav() { document.getElementById('app')?.classList.toggle('nav-open'); }
$('#hambBtn')?.addEventListener('click', toggleNav);
$('#navBackdrop')?.addEventListener('click', closeNav);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeNav(); });

// Utilidades compartidas (calendario, tarjetas, normalización).
function normStr(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
// Iconos de línea (estilo del menú lateral), pequeños, para las tarjetas del calendario.
const _svg = p => '<svg class="cal-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const TIPO_SVG = {
 Reel: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
 Video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
 Carrusel: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
 Post: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
 Banner: '<rect x="3" y="5" width="18" height="10" rx="1"/><path d="M12 15v4M8 19h8"/>',
 Historia: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M10.5 18h3"/>',
 Historias: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M10.5 18h3"/>',
 Pauta: '<path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 4-6"/>',
 Short: '<path d="M13 3L5 13h5l-1 8 8-11h-5z"/>'
};
function tipoIcon(t) { return _svg(TIPO_SVG[t] || '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>'); }
// Desplegable propio, compacto: cerrado ocupa una línea; abierto muestra icono + color y resalta al pasar el cursor.
// opts: [{v, label, color, icon}]. Genera el control + un <input hidden id=hiddenId> con el valor.
function pzDD(id, hiddenId, opts, cur) {
 const curO = opts.find(o => o.v === cur) || opts[0] || { v: '', label: '', color: '#6C00FF', icon: '' };
 const ar = '<svg class="pz-dd__ar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
 const optHTML = o => `<button type="button" class="pz-dd__opt${o.v === cur ? ' sel' : ''}" data-v="${esc(o.v)}" style="--c:${o.color}">${o.icon ? `<span class="pz-dd__ic">${o.icon}</span>` : ''}<span class="pz-dd__t">${esc(o.label)}</span></button>`;
 return `<div class="pz-dd" id="${id}" style="--c:${curO.color}">
   <button type="button" class="pz-dd__btn">${curO.icon ? `<span class="pz-dd__ic">${curO.icon}</span>` : ''}<span class="pz-dd__lbl">${esc(curO.label)}</span>${ar}</button>
   <div class="pz-dd__menu" hidden>${opts.map(optHTML).join('')}</div>
 </div><input type="hidden" id="${hiddenId}" value="${esc(cur)}">`;
}
function wireDD(id, opts, onChange) {
 const dd = document.getElementById(id); if (!dd) return;
 const btn = dd.querySelector('.pz-dd__btn'), menu = dd.querySelector('.pz-dd__menu'), hidden = dd.nextElementSibling;
 btn.addEventListener('click', e => { e.stopPropagation(); const wasOpen = !menu.hidden; document.querySelectorAll('.pz-dd__menu:not([hidden])').forEach(m => m.hidden = true); menu.hidden = wasOpen; });
 menu.querySelectorAll('.pz-dd__opt').forEach(o => o.addEventListener('click', () => {
   const v = o.dataset.v, sel = opts.find(x => x.v === v) || {};
   hidden.value = v;
   dd.style.setProperty('--c', sel.color || '#6C00FF');
   const bic = btn.querySelector('.pz-dd__ic'); if (bic) bic.innerHTML = sel.icon || ''; else if (sel.icon) btn.insertAdjacentHTML('afterbegin', `<span class="pz-dd__ic">${sel.icon}</span>`);
   btn.querySelector('.pz-dd__lbl').textContent = sel.label || v;
   menu.querySelectorAll('.pz-dd__opt').forEach(x => x.classList.toggle('sel', x === o));
   menu.hidden = true;
   hidden.dispatchEvent(new Event('change'));
   if (onChange) onChange(v);
 }));
}
// Un solo listener global: cerrar cualquier desplegable propio al hacer clic afuera.
document.addEventListener('click', e => { document.querySelectorAll('.pz-dd__menu:not([hidden])').forEach(m => { const dd = m.closest('.pz-dd'); if (dd && !dd.contains(e.target)) m.hidden = true; }); });
// Icono propio de cada marca (para seleccionarla en contenido; NO es el logo).
const BRAND_SVG = {
 robot: '<rect x="5" y="9" width="14" height="9" rx="2"/><path d="M12 9V5M12 5a1.4 1.4 0 1 0 0-2.8A1.4 1.4 0 0 0 12 5z"/><circle cx="9.5" cy="13.5" r="1"/><circle cx="14.5" cy="13.5" r="1"/><path d="M3 12v3M21 12v3"/>',
 wave: '<path d="M3 13c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2"/><path d="M3 17c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2"/>',
 box: '<path d="M3 7.5l9-4.5 9 4.5v9L12 21 3 16.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
 person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
 doctor: '<path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M5 3h2M13 3h2"/><circle cx="18" cy="15" r="2.5"/><path d="M18 12.5V9a5 5 0 0 1-8 0"/>',
 house: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
 bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10c.7.8 1 1.6 1 2.6h6c0-1 .3-1.8 1-2.6A6 6 0 0 0 12 3z"/>',
 coffee: '<path d="M4 8h13v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 9h2a2 2 0 0 1 0 4h-2"/><path d="M8 2v2M11 2v2"/>',
 gavel: '<path d="M14 4l6 6M17 7l-8 8"/><path d="M4 20h7M6 15l4 4"/><path d="M12 3l4 4-2 2-4-4z"/>',
 phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
 notebook: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18M5 8h4M5 12h4M5 16h4"/>',
 bolt: '<path d="M13 3L5 13h5l-1 8 8-11h-5z"/>'
};
function _brandKey(m) {
 const k = normStr(m).replace(/[^a-z0-9]/g, '');
 if (!k) return null;
 if (k.includes('aqua')) return 'wave';
 if (k.includes('agora')) return 'robot';
 if (k.includes('logybox')) return 'box';
 if (k.includes('daniela')) return 'person';
 if (k === 'ml' || k.includes('mauriciolinares') || k.includes('linares')) return 'doctor';
 if (k.includes('comprocasa')) return 'house';
 if (k.includes('contacto') || k.includes('contact')) return 'bulb';
 if (k.includes('perse')) return 'coffee';
 if (k.includes('referencia')) return 'gavel';
 if (k.includes('unlulo')) return 'phone';
 if (k.includes('versuslab')) return 'notebook';
 if (k.includes('versus')) return 'bolt';
 return null;
}
function marcaIcon(m) { const key = _brandKey(m); return key ? _svg(BRAND_SVG[key]) : _svg('<path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-6h6v6"/>'); }
// Color estable por marca (para que su desplegable se vea como el de categorías).
const BRAND_PALETTE = ['#6C00FF', '#16a34a', '#2563eb', '#d97706', '#db2777', '#0891b2', '#7c3aed', '#dc2626', '#059669', '#ea580c'];
function marcaColor(m) { const k = normStr(m).replace(/[^a-z0-9]/g, ''); if (!k) return '#8a8a8a'; let h = 0; for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return BRAND_PALETTE[h % BRAND_PALETTE.length]; }
const ESTADO_INFO = {
 retrasado: { label: 'Retrasado', cls: 'st-red' },
 en_proceso: { label: 'En proceso', cls: 'st-blue' },
 al_dia: { label: 'Al día', cls: 'st-green' }
};

/* ---------------- Flujo de piezas (tablero por etapa) ---------------- */
const ETAPA_CLS = { idea: '', aprobada: 'st-blue', grabada: 'st-blue', editada: 'st-blue', publicada: 'st-green' };
function flPieceCard(p) {
  const hoy = new Date().toISOString().slice(0, 10);
  const late = p.fechaEntrega && p.etapa !== 'publicada' && p.fechaEntrega < hoy;
  const cls = late ? ' fl-piece--late' : '';
  return `<div class="fl-piece${cls}${p.origenCliente ? ' fl-piece--cli' : ''}" draggable="true" data-id="${p.id}">
    <div class="fl-piece__marca">${esc(p.marca)}${p.origenCliente ? '<span class="fl-cli">Idea del cliente</span>' : ''}</div>
    <div class="fl-piece__idea">${esc(p.idea)}</div>
    <div class="fl-piece__foot"><span class="tag">${esc(p.tipo)}</span>${p.fechaEntrega ? `<span class="fl-piece__d">entrega ${esc(p.fechaEntrega.slice(5))}</span>` : ''}${p.responsable ? `<span class="fl-piece__resp">${esc(p.responsable)}</span>` : ''}</div>
  </div>`;
}
function boardHTML(data) {
  return `<div class="fl-top">
      <span class="topbar__sub">${data.total || 0} piezas${data.semana ? ' esta semana' : ''} · <b>arrastra</b> una tarjeta a otra columna para cambiar su etapa</span>
      <button class="btn btn--primary btn--sm" id="flNueva">+ Nueva pieza</button>
    </div>
    <div class="fl-hint-mobile">Desliza de lado para ver las etapas · toca una pieza para abrirla y cambiar su etapa.</div>
    <div class="fl-board">` + data.etapas.map(e => {
    const items = data.columnas[e.slug] || [];
    return `<div class="fl-col">
        <div class="fl-col__head"><span class="fl-col__name">${esc(e.label)}</span><span class="fl-col__n">${items.length}</span></div>
        <div class="fl-col__area">${esc(e.area)}</div>
        <div class="fl-col__body" data-etapa="${e.slug}">${items.map(flPieceCard).join('') || '<div class="fl-empty">—</div>'}</div>
      </div>`;
  }).join('') + '</div>';
}
function flColCount(scope) {
  scope.querySelectorAll('.fl-col').forEach(col => {
    const body = col.querySelector('.fl-col__body'); const n = col.querySelector('.fl-col__n');
    if (body && n) n.textContent = body.querySelectorAll('.fl-piece').length;
    if (body && !body.querySelector('.fl-piece') && !body.querySelector('.fl-empty')) body.innerHTML = '<div class="fl-empty">—</div>';
  });
}
function bindBoard(scope, reload) {
  scope.querySelectorAll('.fl-piece').forEach(el => {
    el.addEventListener('click', () => { if (!el._drag) openPieza(el.dataset.id); });
    el.addEventListener('dragstart', e => { el._drag = true; e.dataTransfer.setData('text/plain', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => el.classList.add('dragging'), 0); });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); setTimeout(() => el._drag = false, 60); });
  });
  // TODA la columna recibe la tarjeta (no solo la parte de arriba), y el cambio es instantáneo.
  scope.querySelectorAll('.fl-col').forEach(col => {
    const body = col.querySelector('.fl-col__body'); if (!body) return;
    col.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.classList.add('fl-over'); });
    col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('fl-over'); });
    col.addEventListener('drop', e => {
      e.preventDefault(); col.classList.remove('fl-over');
      const id = e.dataTransfer.getData('text/plain'), etapa = body.dataset.etapa;
      if (!id || !etapa) return;
      const p = state.piezas[id]; if (p && p.etapa === etapa) return;
      // Mover la tarjeta al instante (arrastre fluido, sin recargar el tablero).
      const card = scope.querySelector('.fl-piece[data-id="' + id + '"]');
      const emptyMark = body.querySelector('.fl-empty'); if (emptyMark) emptyMark.remove();
      if (card) { card.classList.remove('dragging'); body.appendChild(card); }
      if (p) p.etapa = etapa;
      flColCount(scope);
      // Persistir en segundo plano; solo si falla, recargamos para resincronizar.
      api('/api/piezas/etapa', { method: 'POST', body: { id, etapa } })
        .then(r => { if (!r || !r.ok) reload && reload(); })
        .catch(() => reload && reload());
    });
  });
  const nueva = scope.querySelector('#flNueva'); if (nueva) nueva.addEventListener('click', () => openPieza(null));
}
async function renderFlujo() {
  const cont = $('#gFlujo');
  if (!cont) return; // Flujo ya no vive dentro de Gestión; es su propia vista (loadFlujo).
  cont.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando flujo…</div>';
  const { data } = await api('/api/piezas');
  state.piezas = {}; (Object.values(data.columnas || {}).flat()).forEach(p => state.piezas[p.id] = p);
  cont.innerHTML = boardHTML(data);
  bindBoard(cont, renderFlujo);
}

function pendientesHTML(all) {
  const hoy = new Date().toISOString().slice(0, 10);
  const porEntregar = all.filter(p => p.fechaEntrega && p.etapa !== 'publicada' && p.fechaEntrega < hoy);
  const atrasadas = all.filter(p => p.fecha && p.etapa !== 'publicada' && p.fecha < hoy);
  if (!porEntregar.length && !atrasadas.length) return '<div class="pend pend--ok">Todo al día. No hay pendientes.</div>';
  const row = (p) => `<div class="pend-row" data-open="${p.id}">
      <div class="pend-row__main"><b>${esc(p.marca)}</b> · ${esc(p.idea || '')}</div>
      <div class="pend-row__meta">${p.fechaEntrega ? 'entrega ' + esc(p.fechaEntrega.slice(5)) : (p.fecha ? 'publica ' + esc(p.fecha.slice(5)) : '')}</div>
    </div>`;
  const grupo = (titulo, arr, cls) => arr.length ? `<div class="pend-group ${cls}"><div class="pend-group__h">${titulo} <span>${arr.length}</span></div>${arr.map(row).join('')}</div>` : '';
  return `<div class="pend">
    ${grupo('Entrega vencida (falta terminar la pieza)', porEntregar, 'pend-group--amber')}
    ${grupo('Atrasadas (pasó la publicación)', atrasadas, 'pend-group--red')}
  </div>`;
}
function bindPendientes(scope) {
  scope.querySelectorAll('.pend-row').forEach(r => r.addEventListener('click', () => openPieza(r.dataset.open)));
}
// Piezas de ESTA semana (por fecha de publicación o de entrega). Las sin fecha se muestran (backlog por programar).
function piezasSemana(columnas) {
  const ws = startOfWeek(new Date()); const we = new Date(ws); we.setDate(ws.getDate() + 6);
  const wsISO = ws.toISOString().slice(0, 10), weISO = we.toISOString().slice(0, 10);
  const dentro = p => { const f = p.fecha || p.fechaEntrega; if (!f) return true; return f >= wsISO && f <= weISO; };
  const out = {}; let total = 0;
  Object.keys(columnas || {}).forEach(k => { out[k] = (columnas[k] || []).filter(dentro); total += out[k].length; });
  return { columnas: out, total };
}
async function loadFlujo(silent) {
  const out = $('#flujoOut');
  if (!silent || !out.innerHTML.trim()) out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando flujo…</div>';
  const { data } = await api('/api/piezas');
  const all = Object.values(data.columnas || {}).flat();
  state.piezas = {}; all.forEach(p => state.piezas[p.id] = p);
  const sem = piezasSemana(data.columnas);
  const dataSemana = { etapas: data.etapas, columnas: sem.columnas, total: sem.total, semana: true };
  out.innerHTML = '<div id="flBoard"></div>';
  const bd = $('#flBoard'); bd.innerHTML = boardHTML(dataSemana); bindBoard(bd, loadFlujo);
}
function refreshPiezaView(silent) {
 // Recarga SOLO la vista que está visible (antes ignoraba el calendario general).
 // silent = refresco sin parpadeo (deja lo que hay hasta que llega lo nuevo).
 const vis = id => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); };
 if (vis('view-archivos') && state.marcaActiva) marcaCalendario(state.marcaActiva.marca, silent);
 else if (vis('view-calendario')) loadCalendario(silent);
 else if (vis('view-flujo')) loadFlujo(silent);
 else if (vis('view-inicio')) loadInicio(silent);
 else if (vis('view-gestion')) { /* no depende de piezas directamente */ }
}
function metricsFromMet(met) {
 const names = { ig: 'Instagram', tiktok: 'TikTok', linkedin: 'LinkedIn' };
 let out = '';
 Object.keys(met || {}).forEach(pl => {
 const m = met[pl] || {}; const parts = [];
 if (m.views) parts.push('Vistas ' + (+m.views).toLocaleString('es-CO'));
 if (m.likes) parts.push('Likes ' + (+m.likes).toLocaleString('es-CO'));
 if (m.comments) parts.push('Coment. ' + (+m.comments).toLocaleString('es-CO'));
 if (m.saved) parts.push('Guard. ' + (+m.saved).toLocaleString('es-CO'));
 if (m.shared) parts.push('Comp. ' + (+m.shared).toLocaleString('es-CO'));
 if (parts.length) out += `<div class="pz-hist__met"><b>${names[pl] || pl}:</b> ${parts.join(' &nbsp; ')}</div>`;
 });
 return out;
}
function openPiezaHistorico(p) {
 // Publicación histórica del cliente (db/publications) — EDITABLE desde el Team.
 const realId = String(p.id || '').replace(/^pub_/, '');
 const m = (p.met && p.met.ig) || {};
 const cats = ['Post', 'Reel', 'Carrusel', 'Historia', 'Banner', 'Video', 'Short'];
 const vv = (a, b) => (a != null && a !== '') ? a : (b != null ? b : '');
 const html = `<div class="g-modal" id="pzModal"><div class="g-modal__box glass pz-box">
 <button type="button" class="g-close" id="phX" aria-label="Cerrar">✕</button>
 <div class="pz-hist__head"><span class="g-status st-green">Publicado</span></div>
 <input id="phIdea" class="pz-idea" value="${esc(p.idea || '')}" placeholder="Título de la publicación">
 <div class="form-grid" style="margin:.6rem 0">
 <label class="select"><span>Categoría</span><select id="phTipo">${cats.map(t => `<option ${p.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}${cats.includes(p.tipo) ? '' : `<option selected>${esc(p.tipo || '')}</option>`}</select></label>
 <label class="select"><span>Fecha de publicación</span><input id="phFecha" type="date" value="${esc(p.fecha || '')}"></label>
 <label class="select"><span>Plataforma</span><input id="phPlat" value="${esc(p.plataforma || '')}" placeholder="Instagram"></label>
 <label class="select select--grow"><span>Link</span><input id="phLink" value="${esc(p.link || '')}" placeholder="Link de la publicación"></label>
 <label class="select select--grow"><span>Pertenece al ciclo <em style="font-weight:400;color:var(--ink-40)">(no depende de la fecha)</em></span><select id="phCycle"><option value="${esc(p.cycle || '')}">Cargando ciclos…</option></select></label>
 </div>
 <div class="hub-hint" style="margin:-.2rem 0 .2rem">Si se publicó en otro mes pero es de este ciclo (ej. pieza de agosto que salió en septiembre), elige aquí el ciclo correcto: así cuenta en las métricas del ciclo al que pertenece, sin importar la fecha.</div>
 <div class="pz-field"><span>Métricas</span>
 <div class="pz-metgrid">
 <label class="select"><span>Vistas</span><input id="phViews" type="number" min="0" value="${esc(vv(m.views, p.mViews))}"></label>
 <label class="select"><span>Likes</span><input id="phLikes" type="number" min="0" value="${esc(vv(m.likes, p.mLikes))}"></label>
 <label class="select"><span>Coment.</span><input id="phComments" type="number" min="0" value="${esc(vv(m.comments, p.mComments))}"></label>
 <label class="select"><span>Guard.</span><input id="phSaved" type="number" min="0" value="${esc(vv(m.saved, p.mSaved))}"></label>
 <label class="select"><span>Comp.</span><input id="phShares" type="number" min="0" value="${esc(vv(m.shared, p.mShared))}"></label>
 </div>
 </div>
 <div class="hub-hint" style="margin-top:.4rem">Es una publicación del histórico del cliente. Al guardar, el cambio se refleja en su portal.</div>
 <div class="g-modal__actions">
 ${p.link ? `<a class="btn btn--ghost btn--sm" href="${esc(p.link)}" target="_blank" rel="noopener">Ver</a>` : ''}
 <button class="btn btn--ghost btn--sm" id="phClose">Cerrar</button>
 <button class="btn btn--primary btn--sm" id="phSave">Guardar</button>
 </div>
 </div></div>`;
 document.body.insertAdjacentHTML('beforeend', html);
 const close = () => $('#pzModal').remove();
 $('#phClose').addEventListener('click', close);
 $('#phX').addEventListener('click', close);
 $('#pzModal').addEventListener('click', e => { if (e.target.id === 'pzModal') close(); });
 // Cargar los ciclos de la marca para poder asignar la publicación al ciclo correcto (independiente de la fecha).
 if (p.marca) getCiclos(p.marca).then(r => {
 const sel = $('#phCycle'); if (!sel || !document.getElementById('pzModal')) return;
 const cycles = (r.ok && r.data.cycles) || [];
 const fD = s => { if (!s) return ''; const [y, mm, d] = s.split('-'); return d + '/' + mm; };
 const opts = ['<option value="">Sin ciclo asignado</option>'].concat(cycles.map(c =>
 `<option value="${esc(c.id)}" ${p.cycle === c.id ? 'selected' : ''}>${esc(c.name)}${c.start ? ' (' + fD(c.start) + '–' + fD(c.end) + ')' : ''}${c.activo ? ' · activo' : ''}</option>`));
 // Si el ciclo actual de la pub no está en la lista, consérvalo como opción.
 if (p.cycle && !cycles.some(c => c.id === p.cycle)) opts.push(`<option value="${esc(p.cycle)}" selected>${esc(p.cycle)} (actual)</option>`);
 sel.innerHTML = opts.join('');
 }).catch(() => { const sel = $('#phCycle'); if (sel) sel.innerHTML = '<option value="' + esc(p.cycle || '') + '">No se pudieron cargar los ciclos</option>'; });
 $('#phSave').addEventListener('click', async () => {
 const body = { id: realId, desc: $('#phIdea').value, type: $('#phTipo').value, date: $('#phFecha').value, platform: $('#phPlat').value, link: $('#phLink').value, cycle: ($('#phCycle') && $('#phCycle').value) || '', views: $('#phViews').value, likes: $('#phLikes').value, comments: $('#phComments').value, saved: $('#phSaved').value, shares: $('#phShares').value };
 const btn = $('#phSave'); btn.disabled = true; btn.textContent = 'Guardando…';
 const r = await api('/api/publicacion', { method: 'POST', body });
 btn.disabled = false; btn.textContent = 'Guardar';
 if (r.ok) { close(); refreshPiezaView(); } else alert((r.data && r.data.error) || 'No se pudo');
 });
}
const CATEGORIAS_PIEZA = ['Post', 'Reel', 'Carrusel', 'Historia', 'Banner'];
function openPieza(id, prefill) {
 const et = [['idea', 'Idea'], ['aprobada', 'Aprobada'], ['grabada', 'Grabada'], ['editada', 'Editada'], ['publicada', 'Publicada']];
 const p = id ? ((state.piezas && state.piezas[id]) || null) : Object.assign({ id: '', marca: '', idea: '', tipo: 'Reel', guion: '', caracteristicas: '', etapa: 'idea', responsable: '', numero: '', comentarios: [] }, prefill || {});
 if (!p) return; // el item ya no está en memoria (recargó); evita romper
 if (p && p.historico) return openPiezaHistorico(p);
 let people = ((state.teamPeople && state.teamPeople.length ? state.teamPeople : state.equipoPeople) || []).map(x => x.name);
 if (!people.length) people = ['Michelle', 'Vero'];
 // Responsable por defecto: YO (quien está creando). Se puede cambiar en el selector.
 const _yo = (state.me && (state.me.name || state.me.username)) || '';
 if (!id && !p.responsable && _yo) p.responsable = _yo;
 // Conteo POR CICLO (no histórico): solo piezas dentro del rango del ciclo activo de la marca.
 let cr = (state._cicloRange && state._cicloRange.marca === p.marca) ? state._cicloRange : null;
 const enCiclo = x => { if (!cr || !(cr.inicio || cr.fin)) return true; const f = x.fecha || x.fechaEntrega; if (!f) return true; return (!cr.inicio || f >= cr.inicio) && (!cr.fin || f <= cr.fin); };
 const contar = () => { const dela = Object.values(state.piezas || {}).filter(x => x.marca === p.marca && x.id !== p.id && enCiclo(x)); return { c: dela.filter(x => x.tipo !== 'Historia').length, h: dela.filter(x => x.tipo === 'Historia').length }; };
 let _cc = contar(), nCreativos = _cc.c, nHistorias = _cc.h;
 if (!id && !p.numero) p.numero = String((p.tipo === 'Historia' ? nHistorias : nCreativos) + 1);
 const PLATS = [['ig', 'Instagram'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn']];
 const MET_KEYS = [['views', 'Vistas'], ['likes', 'Likes'], ['comments', 'Coment.'], ['saved', 'Guard.'], ['shared', 'Comp.']];
 const metVal = (plat, k) => {
 const m = (p.met && p.met[plat]) || {};
 if (m[k] != null && m[k] !== '') return m[k];
 if (plat === 'ig') { const legacy = { views: p.mViews, likes: p.mLikes, saved: p.mSaved, shared: p.mShared }; return legacy[k] || ''; }
 return '';
 };
 const platLink = { ig: p.linkIg || p.link || '', tiktok: p.linkTiktok || '', linkedin: p.linkLinkedin || '' };
 const linkId = { ig: 'pzLinkIg', tiktok: 'pzLinkTiktok', linkedin: 'pzLinkLinkedin' };
 const linkPh = { ig: 'Pega el link de Instagram', tiktok: 'Pega el link de TikTok', linkedin: 'Pega el link de LinkedIn' };
 const platHasData = pk => {
 const m = (p.met && p.met[pk]) || {};
 const legacy = pk === 'ig' && (p.mViews || p.mLikes || p.mSaved || p.mShared);
 return !!(platLink[pk] || Object.values(m).some(v => v) || legacy);
 };
 const platPanel = pk => `<div class="pz-platpanel__p" data-panel="${pk}"${pk !== 'ig' ? ' hidden' : ''}>
 <label class="select" style="margin-bottom:.6rem"><span>Link de la publicación</span><input id="${linkId[pk]}" placeholder="${linkPh[pk]}" value="${esc(platLink[pk])}"></label>
 <div class="pz-metgrid">${MET_KEYS.map(([k, l]) => `<label class="select"><span>${l}</span><input class="pzm" data-plat="${pk}" data-k="${k}" type="number" min="0" value="${esc(metVal(pk, k))}"></label>`).join('')}</div>
 </div>`;
 const pubSection = `<div class="pz-plattabs">${PLATS.map(([pk, pl], i) => `<button type="button" class="pz-plattab${i === 0 ? ' active' : ''}${platHasData(pk) ? ' has' : ''}" data-plattab="${pk}">${pl}</button>`).join('')}</div>
 <div class="pz-platpanel">${PLATS.map(([pk]) => platPanel(pk)).join('')}</div>`;
 // Estado con color, iconos de responsable y lista de marcas (para agregar desde el calendario general).
 const ETAPA_COL = { idea: ['#8a8a8a', 'rgba(138,138,138,.12)'], aprobada: ['#16a34a', 'rgba(22,163,74,.12)'], grabada: ['#2563eb', 'rgba(37,99,235,.12)'], editada: ['#d97706', 'rgba(217,119,6,.14)'], publicada: ['#6C00FF', 'rgba(108,0,255,.12)'] };
 const etapaStyle = e => { const v = ETAPA_COL[e] || ETAPA_COL.idea; return 'color:' + v[0] + ';border-color:' + v[0] + ';background:' + v[1] + ';font-weight:700'; };
 const TIPO_COL = { Post: '#16a34a', Reel: '#6C00FF', Carrusel: '#2563eb', Historia: '#d97706', Banner: '#db2777' };
 const _dot = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>';
 const ETAPA_OPTS = et.map(([v, l]) => ({ v, label: l, color: (ETAPA_COL[v] || ETAPA_COL.idea)[0], icon: _dot }));
 const TIPO_OPTS = CATEGORIAS_PIEZA.map(t => ({ v: t, label: t, color: TIPO_COL[t] || '#6C00FF', icon: tipoIcon(t) }));
 const _PERSON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
 const _CLIENT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-6h6v6"/></svg>';
 const respIcon = r => !r ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>' : (r === 'Cliente' ? _CLIENT_SVG : _PERSON_SVG);
 const marcasList = (function () { const s = new Set(); if (state.gestion && state.gestion.marcas) state.gestion.marcas.forEach(x => { if (x && x.marca) s.add(x.marca); }); Object.values(state.piezas || {}).forEach(x => { if (x && x.marca) s.add(x.marca); }); return Array.from(s).sort((a, b) => a.localeCompare(b)); })();
 const marcaOptsArr = (function () {
   const cur = p.marca || '', set = new Set(marcasList), arr = [];
   if (!cur) arr.push({ v: '', label: 'Elige marca', color: '#8a8a8a', icon: marcaIcon('') });
   if (cur && !set.has(cur)) arr.push({ v: cur, label: cur, color: marcaColor(cur), icon: marcaIcon(cur) });
   marcasList.forEach(m => arr.push({ v: m, label: m, color: marcaColor(m), icon: marcaIcon(m) }));
   return arr;
 })();
 const html = `<div class="g-modal" id="pzModal"><div class="g-modal__box glass pz-box">
 <button type="button" class="g-close" id="pzX" aria-label="Cerrar">✕</button>
 <div class="pz-head">
 <div id="pzMarcaWrap" class="pz-marcawrap">${pzDD('pzMarcaDD', 'pzMarca', marcaOptsArr, p.marca || '')}</div>
 ${pzDD('pzEtapaDD', 'pzEtapa', ETAPA_OPTS, p.etapa)}
 </div>
 ${p.origenCliente ? '<div class="pz-cli-banner">🟢 <b>Idea propuesta por el cliente.</b> Por ahora es solo para su parrilla y <b>no cuenta</b> en las metas. Si la tomamos, apruébala como contenido de Versus y entra al flujo normal.<div style="margin-top:.5rem"><button type="button" class="btn btn--primary btn--sm" id="pzAprobarVersus">✓ Aprobar como contenido de Versus</button></div></div>' : ''}
 <input id="pzIdea" class="pz-idea" placeholder="La idea / título" value="${esc(p.idea)}">
 <div class="pz-row3" style="margin:.6rem 0">
 <label class="select"><span>Categoría</span>${pzDD('pzTipoDD', 'pzTipo', TIPO_OPTS, p.tipo)}</label>
 <label class="select"><span>N.º de publicación</span><input id="pzNum" type="text" value="${esc(p.numero || '')}" placeholder="1"><div class="pz-numfoot"><span id="pzNumFijo" class="pz-num-fijo"${p.numeroManual ? '' : ' hidden'}>📌 fijo · <a href="#" id="pzNumAuto">auto</a></span></div></label>
 <label class="select"><span>Responsable</span><div class="pz-iconsel"><span class="pz-iconsel__ic" id="pzRespIcon">${respIcon(p.responsable)}</span><select id="pzResp">${_yo ? `<option value="${esc(_yo)}" ${p.responsable === _yo ? 'selected' : ''}>${esc(_yo)}</option>` : ''}${people.filter(n => n !== _yo).map(n => `<option ${p.responsable === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="Cliente" ${p.responsable === 'Cliente' ? 'selected' : ''}>Cliente</option>${(p.responsable && !people.includes(p.responsable) && p.responsable !== 'Cliente' && p.responsable !== _yo) ? `<option selected>${esc(p.responsable)}</option>` : ''}</select></div></label>
 </div>
 <div class="pz-row3" style="margin:.7rem 0">
 <label class="select"><span>Fecha de entrega</span><input id="pzFechaEntrega" type="date" value="${esc(p.fechaEntrega || '')}"></label>
 <label class="select"><span>Fecha de publicación</span><input id="pzFecha" type="date" value="${esc(p.fecha || '')}"></label>
 <label class="select"><span>Ciclo</span><select id="pzCycle"><option value="${esc(p.cycle || '')}">${p.cycle ? 'Cargando…' : 'Automático'}</option></select></label>
 </div>
 <div class="pz-field"><span>Guion</span>
        ${rteBarHTML()}
        <div id="pzGuion" class="rte" contenteditable="true" data-ph="El guion del contenido…">${p.guion || ''}</div>
      </div>
 <label class="pz-field"><span>Links de referencia</span><textarea id="pzRefLinks" rows="2" placeholder="https://…">${esc(p.refLinks || '')}</textarea></label>
 <div class="pz-field"><span>Fotos / adjuntos</span>
 <div id="pzFotos" class="pz-fotos">${id ? '<div class="gw-none">Cargando…</div>' : '<div class="gw-none">Guarda la pieza para poder adjuntar fotos.</div>'}</div>
 ${id ? '<label class="hub-up pz-foto-add"><input type="file" id="pzFotoInput" accept="image/*" multiple hidden><span>+ Adjuntar foto</span></label>' : ''}
 </div>
 <div class="pz-field pz-pub"><span>Publicación y métricas</span>
 ${pubSection}
 </div>
 ${id ? `<div class="pz-field"><span>Comentarios</span>
 <div class="pz-comments">${(p.comentarios || []).filter(c => c && !c.sistema).map(c => `<div class="pz-comment"><b>${esc(c.autor)}</b> ${esc(c.texto)}</div>`).join('') || '<div class="gw-none">Sin comentarios</div>'}</div>
 <div class="pz-addc"><input id="pzC" placeholder="Escribe un comentario…"><button class="btn btn--ghost btn--sm" id="pzCadd">Comentar</button></div></div>` : ''}
 <div class="g-modal__actions">
 ${id ? '<button class="btn btn--ghost btn--sm" id="pzDel">Eliminar</button>' : ''}
 <button class="btn btn--ghost btn--sm" id="pzCancel">Cerrar</button>
 <button class="btn btn--primary btn--sm" id="pzSave">Guardar</button>
 </div>
 </div></div>`;
 document.body.insertAdjacentHTML('beforeend', html);
 // Número FIJADO a mano: si el usuario escribe un N.º, se respeta y el renumerado automático no lo toca.
 let numFijado = !!p.numeroManual;
 // Arma el cuerpo de la pieza desde el formulario (se reusa para guardar y para el borrador).
 const buildPiezaBody = () => {
   const body = { id, marca: $('#pzMarca').value, idea: $('#pzIdea').value, tipo: $('#pzTipo').value, responsable: $('#pzResp').value, numero: $('#pzNum').value, numeroManual: numFijado, cycle: (($('#pzCycle') && $('#pzCycle').value) || _pzCicloActivo || ''), guion: ($('#pzGuion').innerHTML || '').trim(),
     fecha: $('#pzFecha').value || null, fechaEntrega: $('#pzFechaEntrega').value || null,
     refLinks: ($('#pzRefLinks') && $('#pzRefLinks').value) || '',
     linkIg: $('#pzLinkIg').value, linkTiktok: $('#pzLinkTiktok').value, linkLinkedin: $('#pzLinkLinkedin').value };
   const met = {}; $$('.pzm').forEach(inp => { if (inp.value !== '') { const pl = inp.dataset.plat, k = inp.dataset.k; (met[pl] || (met[pl] = {}))[k] = +inp.value || 0; } });
   body.met = met;
   body.mViews = (met.ig && met.ig.views) || ''; body.mLikes = (met.ig && met.ig.likes) || ''; body.mSaved = (met.ig && met.ig.saved) || ''; body.mShared = (met.ig && met.ig.shared) || '';
   return body;
 };
 const pzTieneContenido = b => !!((b.idea && b.idea.trim()) || (b.guion && b.guion.replace(/<[^>]*>/g, '').trim()) || (b.caracteristicas && b.caracteristicas.trim()) || b.fecha || b.fechaEntrega || (b.refLinks && b.refLinks.trim()) || b.linkIg || b.linkTiktok || b.linkLinkedin);
 let pzGuardado = false;
 // Al cerrar una pieza NUEVA sin guardar: si escribiste algo, se guarda solo como BORRADOR (sin asignar) para no perderlo.
 const close = () => {
   const modal = $('#pzModal'); if (!modal) return;
   if (!id && !pzGuardado) {
     const b = buildPiezaBody();
     if (pzTieneContenido(b)) {
       pzGuardado = true;
       api('/api/piezas/crear', { method: 'POST', body: b }).then(() => { refreshPiezaView(); }).catch(() => {});
       flash('Guardado como borrador ✓');
     }
   }
   modal.remove();
 };
 $('#pzCancel').addEventListener('click', close);
 $('#pzX').addEventListener('click', close);
 // Cerrar SOLO si el clic empieza y termina en el fondo (no cuando arrastras texto y sueltas fuera).
 let downOnBackdrop = false;
 $('#pzModal').addEventListener('mousedown', e => { downOnBackdrop = (e.target.id === 'pzModal'); });
 $('#pzModal').addEventListener('click', e => { if (e.target.id === 'pzModal' && downOnBackdrop) close(); downOnBackdrop = false; });
 wireRte($('#pzGuion'));
 const pzNum = $('#pzNum'), pzTipo = $('#pzTipo'), pzCount = $('#pzModal .pz-count');
 const pzNumFijoUI = () => { const el = $('#pzNumFijo'); if (el) el.hidden = !numFijado; };
 // Si el usuario escribe un número, queda FIJADO (el renumerado por fecha ya no lo cambia).
 if (pzNum) pzNum.addEventListener('input', () => { pzNum._touched = true; numFijado = true; pzNumFijoUI(); });
 const pzNumAuto = $('#pzNumAuto');
 if (pzNumAuto) pzNumAuto.addEventListener('click', e => { e.preventDefault(); numFijado = false; if (pzNum) pzNum._touched = false; pzNumFijoUI(); sugerirNum(); });
 const sugerirNum = () => { if (!pzNum || pzNum._touched) return; pzNum.value = String(((pzTipo && pzTipo.value === 'Historia') ? nHistorias : nCreativos) + 1); if (pzCount) pzCount.innerHTML = `En este ciclo de <b>${esc(($('#pzMarca') && $('#pzMarca').value) || p.marca || 'la marca')}</b>: ${nCreativos} creativo(s) · ${nHistorias} historia(s) — esta sería la #${esc(pzNum.value)}`; };
 if (!id && pzTipo && pzNum) pzTipo.addEventListener('change', sugerirNum);
 // Novedad "Adicional": cuando el consecutivo del creativo supera lo pactado.
 const CRE_TIPOS = ['Reel', 'Carrusel', 'Post', 'Banner', 'Pauta'];
 let metaCre = (state._cicloMeta && state._cicloMeta.marca === p.marca) ? state._cicloMeta.creativos : null;
 const calcExtra = () => {
   const el = $('#pzExtraBadge'); if (!el) return;
   const isC = CRE_TIPOS.includes((pzTipo && pzTipo.value) || p.tipo);
   const n = Number(pzNum && pzNum.value) || 0;
   el.hidden = true; // badge "Adicional" retirado por pedido
 };
 if (pzNum) pzNum.addEventListener('input', calcExtra);
 if (pzTipo) pzTipo.addEventListener('change', calcExtra);
 // Desplegables propios de Estado y Categoría (icono + color, compactos).
 wireDD('pzEtapaDD', ETAPA_OPTS);
 wireDD('pzTipoDD', TIPO_OPTS);
 const _pzResp = $('#pzResp'), _pzRespIc = $('#pzRespIcon');
 if (_pzResp && _pzRespIc) _pzResp.addEventListener('change', () => { _pzRespIc.innerHTML = respIcon(_pzResp.value); });
 // Marca: desplegable propio (icono + color), igual que Categoría.
 wireDD('pzMarcaDD', marcaOptsArr);
 // Si la lista no estaba cargada (p. ej. desde el calendario general), tráela y reconstruye el desplegable.
 if (!marcasList.length) {
   const cur = p.marca || '';
   api('/api/gestion').then(g => {
     const wrap = $('#pzMarcaWrap'); if (!wrap || !document.getElementById('pzModal')) return;
     const ms = ((g.data && g.data.marcas) || []).map(x => x.marca);
     if (!ms.length) return;
     const set = new Set(ms), arr = [];
     if (!cur) arr.push({ v: '', label: 'Elige marca', color: '#8a8a8a', icon: marcaIcon('') });
     if (cur && !set.has(cur)) arr.push({ v: cur, label: cur, color: marcaColor(cur), icon: marcaIcon(cur) });
     ms.forEach(m => arr.push({ v: m, label: m, color: marcaColor(m), icon: marcaIcon(m) }));
     wrap.innerHTML = pzDD('pzMarcaDD', 'pzMarca', arr, cur);
     wireDD('pzMarcaDD', arr);
   }).catch(() => {});
 }
 // UNA sola llamada al ciclo: rango (para el #) + metas (para "adicional"). Antes eran dos → lentitud.
 if (p.marca && (metaCre == null || !cr)) {
   api('/api/marca/ciclo?marca=' + encodeURIComponent(p.marca)).then(r => {
     if (!r.ok || !document.getElementById('pzModal')) return;
     if (!cr) { cr = { marca: p.marca, inicio: r.data.inicio || '', fin: r.data.fin || '' }; state._cicloRange = cr; const cc = contar(); nCreativos = cc.c; nHistorias = cc.h; if (!id) sugerirNum(); }
     const pa = r.data.pactado || {}; metaCre = (+pa.reels || 0) + (+pa.carruseles || 0) + (+pa.posts || 0);
     state._cicloMeta = { marca: p.marca, creativos: metaCre }; calcExtra();
   }).catch(() => {});
 } else calcExtra();
 // Selector de CICLO: a qué ciclo pertenece (manda la etiqueta, no la fecha — los ciclos se extienden).
 // Guardamos el ciclo activo para que "automático" quede fijado a un ciclo real al guardar.
 let _pzCicloActivo = '';
 if (p.marca) getCiclos(p.marca).then(r => {
   const sel = $('#pzCycle'); if (!sel || !document.getElementById('pzModal')) return;
   const cycles = (r.ok && r.data.cycles) || [];
   const act = cycles.find(c => c.activo); _pzCicloActivo = act ? act.id : '';
   const opts = ['<option value="">Ciclo activo (automático)</option>'].concat(cycles.map(c =>
     `<option value="${esc(c.id)}" ${p.cycle === c.id ? 'selected' : ''}>${esc(c.name)}${c.activo ? ' · activo' : ''}</option>`));
   if (p.cycle && !cycles.some(c => c.id === p.cycle)) opts.push(`<option value="${esc(p.cycle)}" selected>${esc(p.cycle)}</option>`);
   sel.innerHTML = opts.join('');
 }).catch(() => {});
 $$('.pz-plattab').forEach(t => t.addEventListener('click', () => {
 const pk = t.dataset.plattab;
 $$('.pz-plattab').forEach(x => x.classList.toggle('active', x === t));
 $$('.pz-platpanel__p').forEach(pp => { pp.hidden = pp.dataset.panel !== pk; });
 }));
 (function(){ const pzF = $('#pzFecha'), pzE = $('#pzFechaEntrega'); if (pzF && pzE) pzF.addEventListener('change', () => { if (pzF.value && !pzE.value) { const d = new Date(pzF.value + 'T00:00:00'); d.setDate(d.getDate() - 2); pzE.value = d.toISOString().slice(0, 10); } }); })();
 $('#pzSave').addEventListener('click', () => {
 pzGuardado = true; // evita que close() cree además un borrador
 const body = buildPiezaBody();
 const etapaSel = $('#pzEtapa').value;
 // Cierra al instante; guarda en segundo plano (se siente inmediato).
 close();
 (async () => {
   try {
     if (!id) { const r = await api('/api/piezas/crear', { method: 'POST', body }); if (r.data && r.data.ok && etapaSel !== 'idea') await api('/api/piezas/etapa', { method: 'POST', body: { id: r.data.pieza.id, etapa: etapaSel } }); }
     else { await api('/api/piezas/update', { method: 'POST', body }); if (etapaSel !== p.etapa) await api('/api/piezas/etapa', { method: 'POST', body: { id, etapa: etapaSel } }); }
     refreshPiezaView(true); // la pieza ya está guardada → muéstrala YA (sin parpadeo)
     // El renumerado por fecha corre después, sin bloquear; refresca en silencio al terminar.
     if (body.marca) api('/api/marca/renumerar', { method: 'POST', body: { marca: body.marca } }).then(() => refreshPiezaView(true)).catch(() => {});
   } catch (_) { alert('No se pudo guardar la pieza (revisa tu conexión).'); }
 })();
 });
 const btnAV = $('#pzAprobarVersus');
 if (btnAV) btnAV.addEventListener('click', async () => {
   btnAV.disabled = true; btnAV.textContent = 'Aprobando…';
   const r = await api('/api/piezas/update', { method: 'POST', body: { id, origenCliente: false } });
   if (r.ok && !(r.data && r.data.error)) {
     if (state.piezas[id]) state.piezas[id].origenCliente = false;
     flash('Aprobada como contenido de Versus ✓ · ya cuenta y sigue el flujo');
     close(); refreshPiezaView();
   } else { btnAV.disabled = false; btnAV.textContent = '✓ Aprobar como contenido de Versus'; alert((r.data && r.data.error) || 'No se pudo aprobar'); }
 });
 if (id) {
 pzCargarFotos(id); // fotos adjuntas (nodo aparte, no pesa el tablero)
 const fin = $('#pzFotoInput');
 if (fin) fin.addEventListener('change', async () => {
 const files = Array.from(fin.files || []); fin.value = '';
 for (const f of files) {
 if (!/^image\//.test(f.type)) continue;
 try {
 const dataBase64 = await compressImage(f);
 const r = await api('/api/pieza/foto', { method: 'POST', body: { id, name: f.name, dataBase64 } });
 if (!r.ok || (r.data && r.data.error)) alert((r.data && r.data.error) || 'No se pudo subir la foto');
 } catch (_) { alert('No se pudo procesar la imagen.'); }
 }
 pzCargarFotos(id);
 });
 $('#pzDel').addEventListener('click', async () => {
 if (!confirm('¿Eliminar esta pieza?')) return;
 await api('/api/piezas/remove', { method: 'POST', body: { id } });
 close(); refreshPiezaView();
 });
 $('#pzCadd').addEventListener('click', async () => {
 const t = $('#pzC').value.trim(); if (!t) return;
 const { data } = await api('/api/piezas/comentario', { method: 'POST', body: { id, texto: t } });
 if (data.ok) { state.piezas[id] = data.pieza; close(); openPieza(id); }
 });
 }
}

// Comprime una imagen en el navegador a JPEG (máx ~1000px) para que quepa y no pese el tablero.
function compressImage(file, max, q, mime) {
 max = max || 1000; q = q || 0.72;
 // Si el archivo original es PNG y no se pide otro formato, se CONSERVA PNG (mantiene la transparencia — clave en logos).
 const outMime = mime || ((file && /png$/i.test(file.type)) ? 'image/png' : 'image/jpeg');
 return new Promise((res, rej) => {
 const rd = new FileReader();
 rd.onload = () => { const img = new Image(); img.onload = () => {
 let w = img.width, h = img.height;
 if (w > h && w > max) { h = Math.round(h * max / w); w = max; } else if (h > max) { w = Math.round(w * max / h); h = max; }
 const c = document.createElement('canvas'); c.width = w; c.height = h;
 c.getContext('2d').drawImage(img, 0, 0, w, h); // canvas transparente por defecto → PNG mantiene el alfa
 res(c.toDataURL(outMime, q));
 }; img.onerror = rej; img.src = rd.result; };
 rd.onerror = rej; rd.readAsDataURL(file);
 });
}
async function pzCargarFotos(id) {
 const box = document.getElementById('pzFotos'); if (!box) return;
 const r = await api('/api/pieza/fotos?id=' + encodeURIComponent(id));
 const fotos = (r.ok && r.data.fotos) || [];
 if (!fotos.length) { box.innerHTML = '<div class="gw-none">Sin fotos aún.</div>'; return; }
 box.innerHTML = fotos.map(f => `<div class="pz-foto"><a href="${f.data}" target="_blank" rel="noopener"><img src="${f.data}" alt="${esc(f.name)}"></a><button type="button" class="pz-foto__del" data-fid="${f.id}" title="Quitar">✕</button></div>`).join('');
 box.querySelectorAll('.pz-foto__del').forEach(b => b.addEventListener('click', async () => {
 if (!confirm('¿Quitar esta foto?')) return;
 await api('/api/pieza/foto/remove', { method: 'POST', body: { id, fid: b.dataset.fid } });
 pzCargarFotos(id);
 }));
}

// ===== Editor de texto enriquecido reutilizable (guion, tarjetas de estrategia) =====
// Barra: negrita/cursiva/subrayado, tamaño, color, lista, INSERTAR FOTO y TAMAÑO de la foto.
function rteBarHTML() {
 return `<div class="rte-bar">
   <button type="button" class="rte-b" data-cmd="bold" title="Negrita"><b>B</b></button>
   <button type="button" class="rte-b" data-cmd="italic" title="Cursiva"><i>I</i></button>
   <button type="button" class="rte-b" data-cmd="underline" title="Subrayado" style="text-decoration:underline">U</button>
   <select class="rte-sel" title="Tamaño del texto"><option value="">Tamaño</option><option value="2">12</option><option value="3">14</option><option value="4">16</option><option value="5">18</option><option value="6">24</option><option value="7">32</option></select>
   <input type="color" class="rte-color" value="#111111" title="Color del texto">
   <button type="button" class="rte-b" data-cmd="insertUnorderedList" title="Lista">• Lista</button>
   <span class="rte-sep"></span>
   <button type="button" class="rte-img-add" title="Insertar foto">🖼 Foto</button>
   <span class="rte-imghint" hidden>Arrastra la esquina ↘ para el tamaño</span>
   <input type="file" class="rte-img-file" accept="image/*" hidden>
 </div>`;
}
// Enlaza una barra .rte-bar con su editor .rte hermano. Maneja formato, insertar foto y REDIMENSIONAR la foto (S/M/L/Full).
function wireRte(rte) {
 if (!rte) return;
 const bar = rte.parentElement && rte.parentElement.querySelector('.rte-bar');
 if (!bar) return;
 bar.querySelectorAll('.rte-b').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); rte.focus(); document.execCommand(b.dataset.cmd, false, null); }));
 const sel = bar.querySelector('.rte-sel');
 if (sel) sel.addEventListener('change', () => { if (sel.value) { rte.focus(); document.execCommand('fontSize', false, sel.value); sel.value = ''; } });
 const col = bar.querySelector('.rte-color');
 if (col) col.addEventListener('input', () => { rte.focus(); document.execCommand('foreColor', false, col.value); });
 // Insertar foto (comprimida) en el punto del cursor.
 const add = bar.querySelector('.rte-img-add'), file = bar.querySelector('.rte-img-file');
 if (add && file) {
   add.addEventListener('mousedown', e => e.preventDefault());
   add.addEventListener('click', () => file.click());
   file.addEventListener('change', async () => {
     const f = file.files && file.files[0]; file.value = '';
     if (!f || !/^image\//.test(f.type)) return;
     try { const d = await compressImage(f, 900, 0.62); rte.focus(); document.execCommand('insertHTML', false, '<img class="rte-img" style="width:60%" src="' + d + '">'); }
     catch (_) { alert('No se pudo insertar la imagen.'); }
   });
 }
 // Redimensionar la foto MANUALMENTE: se selecciona al tocarla y se arrastra su esquina inferior derecha.
 const hint = bar.querySelector('.rte-imghint');
 let imgSel = null, rz = null;
 const onMove = e => {
   if (!rz) return;
   const w = Math.max(40, Math.min(rz.startW + (e.clientX - rz.startX), rz.parentW || (rz.startW + 9999)));
   rz.img.style.width = Math.round(w / (rz.parentW || w) * 100) + '%'; rz.img.style.height = 'auto';
 };
 const onUp = () => { if (rz) { rz = null; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); } };
 rte.addEventListener('click', e => {
   if (e.target && e.target.tagName === 'IMG') {
     if (imgSel) imgSel.classList.remove('rte-img--sel');
     imgSel = e.target; imgSel.classList.add('rte-img--sel'); if (hint) hint.hidden = false;
   } else {
     if (imgSel) imgSel.classList.remove('rte-img--sel');
     imgSel = null; if (hint) hint.hidden = true;
   }
 });
 rte.addEventListener('mousedown', e => {
   if (!e.target || e.target.tagName !== 'IMG') return;
   const img = e.target, r = img.getBoundingClientRect();
   if (e.clientX >= r.right - 26 && e.clientY >= r.bottom - 26) { // esquina inferior derecha
     e.preventDefault();
     rz = { img, startX: e.clientX, startW: r.width, parentW: (img.parentElement && img.parentElement.getBoundingClientRect().width) || r.width };
     document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp);
   }
 });
}


/* ---------------- Rol: Edición ---------------- */
async function loadEdicion() {
 const out = $('#edicionOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando cola de edición…</div>';
 const { data } = await api('/api/gestion/edicion');
 if (!data.total) { out.innerHTML = '<div class="empty">No hay piezas en producción ahora mismo. Cuando una pieza pase a "Grabada", aparece aquí para editar.</div>'; return; }
 out.innerHTML = '<div class="g-flow">' + data.orden.map(col => {
 const items = data.columnas[col] || [];
 return `<div class="g-col">
 <div class="g-col__head"><div class="g-col__area">${esc(col)}</div><div class="g-col__dias">${items.length}</div></div>
 ${items.length ? items.map(it => `
 <div class="ed-item">
 <div class="ed-item__top"><b>${esc(it.marca)}</b><span class="tag tag--red">${esc(it.tipo)}</span></div>
 ${it.publicaEl ? `<div class="ed-item__date"> publica ${esc(it.publicaEl)}</div>` : ''}
 <details><summary>Checklist de edición</summary><ul class="ed-check">${it.checklist.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>
 </div>`).join('') : '<div class="ed-empty">Vacío</div>'}
 </div>`;
 }).join('') + '</div>';
}

/* ---------------- Rol: Community ---------------- */
async function loadCommunity() {
 const out = $('#communityOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando calendario…</div>';
 const { data } = await api('/api/gestion/community');
 const marcasR = (state.hubMarcas && state.hubMarcas.length) ? { marcas: state.hubMarcas } : ((await api('/api/marca/lista')).data || { marcas: [] });
 const cwMarcas = marcasR.marcas || [];
 let html = `<div class="glass panel form-panel">
 <h3 class="live-h3" style="margin-top:0"> Seguidores y visualizaciones por semana</h3>
 <p class="hub-hint" style="margin:.1rem 0 .8rem">Community registra el crecimiento de cada marca — alimenta las métricas del cliente.</p>
 <div class="form-grid">
 <label class="select"><span>Marca</span><select id="cwMarca">${cwMarcas.map(m => `<option value="${esc(m.marca)}">${esc(m.marca)}</option>`).join('')}</select></label>
 <label class="select"><span>Semana · fecha de inicio</span><input id="cwWeek" type="date"></label>
 <label class="select"><span>Seguidores (total al cierre)</span><input id="cwFollowers" type="number" min="0" placeholder="ej: 12500"></label>
 <label class="select"><span>Visualizaciones (total de la semana)</span><input id="cwViews" type="number" min="0" placeholder="ej: 84000"></label>
 </div>
 <button class="btn btn--primary" id="cwSave">Guardar semana</button>
 <div id="cwList" style="margin-top:1rem"></div>
 </div>`;
 if ((data.retrasos || []).length) {
 html += `<div class="result-card" style="margin-bottom:1rem;border-color:rgba(249,0,0,.3)">
 <h3>⏰ Retrasos (${data.retrasos.length}) — publicar ya</h3>
 <div class="reddit-list">${data.retrasos.map(r => `
 <div class="reddit-item"><span class="reddit-t"><b>${esc(r.marca)}</b> · ${esc(r.tipo)}</span><span class="reddit-sub">${esc(r.fecha || r.estado)}</span></div>`).join('')}</div></div>`;
 }
 html += `<h3 class="live-h3"> Agenda de publicación</h3>`;
 if ((data.agenda || []).length) {
 html += '<div class="reddit-list">' + data.agenda.map(a => `
 <div class="reddit-item">
 <span class="reddit-up">${esc(a.fecha || '')}</span>
 <span class="reddit-t"><b>${esc(a.marca)}</b> · ${esc(a.tipo)}</span>
 <span class="tag ${a.estado === 'Publicada' ? '' : 'tag--red'}">${esc(a.estado)}</span>
 </div>`).join('') + '</div>';
 } else html += '<div class="empty">Sin fechas de publicación cargadas todavía.</div>';

 html += `<h3 class="live-h3"> Historias por marca (meta ${'≥'}15/ciclo)</h3><div class="g-grid">`;
 html += (data.historias || []).map(h => `
 <div class="g-card">
 <div class="g-card__top"><div class="g-card__name">${esc(h.marca)}</div>
 <div class="g-ciclo"><div class="g-ciclo__pct">${h.hechas || 0}/${h.meta || 0}</div><span>publicadas</span></div></div>
 <div class="g-chips"><span class="g-chip"> ${h.enBanco || 0} en banco</span></div>
 </div>`).join('') + '</div>';
 out.innerHTML = html;
 // Semanal (seguidores/views) por marca
 const cwLoad = async () => {
 const marca = $('#cwMarca') && $('#cwMarca').value; if (!marca) { $('#cwList').innerHTML = ''; return; }
 const r = await api('/api/marca/semanas?marca=' + encodeURIComponent(marca));
 const sem = (r.ok && r.data.semanas) || [];
 $('#cwList').innerHTML = sem.length ? `<div class="eq-list">${sem.map(s => `
 <div class="eq-row"><div class="eq-row__id"><div class="eq-person__name">${esc(semanaLabel(s.semana))}</div></div>
 <div class="eq-person__tags"><span class="tag"> ${(+s.seguidores || 0).toLocaleString('es-CO')} seguidores</span><span class="tag">Vistas ${(+s.views || 0).toLocaleString('es-CO')} views</span></div></div>`).join('')}</div>`
 : '<div class="empty">Aún no hay semanas registradas para esta marca.</div>';
 };
 if ($('#cwMarca')) { $('#cwMarca').addEventListener('change', cwLoad); cwLoad(); }
 (function(){ const l = startOfWeek(new Date()); const el2 = $('#cwWeek'); if (el2 && !el2.value) el2.value = l.getFullYear() + '-' + String(l.getMonth() + 1).padStart(2, '0') + '-' + String(l.getDate()).padStart(2, '0'); })();
 if ($('#cwSave')) $('#cwSave').addEventListener('click', async () => {
 const body = { marca: $('#cwMarca').value, semana: $('#cwWeek').value, seguidores: $('#cwFollowers').value, views: $('#cwViews').value };
 if (!body.semana) { alert('Elige la semana.'); return; }
 const btn = $('#cwSave'); btn.disabled = true; btn.textContent = 'Guardando…';
 const r = await api('/api/marca/semana', { method: 'POST', body });
 btn.disabled = false; btn.textContent = 'Guardar semana';
 if (r.ok) { $('#cwFollowers').value = ''; $('#cwViews').value = ''; cwLoad(); } else alert(r.data.error || 'No se pudo');
 });
}

/* ---------------- Mis tareas ---------------- */
const TASK_STATE = { pendiente: 'Pendiente', en_curso: 'En curso', hecho: 'Hecho' };
const PRIO_CLS = { alta: 'st-red', media: 'st-blue', baja: '' };
async function loadMisTareas(silent) {
 const out = $('#mistareasOut');
 if (!silent || !out.innerHTML.trim()) out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando tus tareas…</div>';
 const { data } = await api('/api/team/mytasks');
 const tasks = data.tasks || [];
 const cols = { pendiente: [], en_curso: [], hecho: [] };
 // Las tareas "Hecho" se muestran solo 1 día; luego desaparecen del tablero (siguen en el histórico).
 const DONE_MS = 24 * 60 * 60 * 1000, ahoraMs = Date.now();
 tasks.forEach(t => {
   if (t.status === 'hecho') {
     const done = t.completedAt ? Date.parse(t.completedAt) : 0;
     if (!done || (ahoraMs - done) > DONE_MS) return; // hecha hace más de 1 día → se oculta
   }
   cols[t.status] && cols[t.status].push(t);
 });
 const atras = tasks.filter(t => t.overdue).length;
 let html = `<div class="g-stats">
 <div class="g-stat"><b>${tasks.length}</b><span>tareas</span></div>
 <div class="g-stat"><b>${cols.pendiente.length}</b><span>pendientes</span></div>
 <div class="g-stat g-stat--red"><b>${atras}</b><span>atrasadas</span></div>
 <div class="g-stat-note">${esc(data.me.name)} · ${esc(data.me.area || '')}</div>
 </div>`;
 if (!tasks.length) { out.innerHTML = html + '<div class="empty">No tienes tareas asignadas todavía.</div>'; return; }
 html += '<div class="g-flow">' + ['pendiente', 'en_curso', 'hecho'].map(st => `
 <div class="g-col">
 <div class="g-col__head"><div class="g-col__area">${TASK_STATE[st]}</div><div class="g-col__dias">${cols[st].length}</div></div>
 ${cols[st].map(t => taskCard(t, true)).join('') || '<div class="ed-empty">—</div>'}
 </div>`).join('') + '</div>';
 out.innerHTML = html;
 bindTaskActions();
}
function gcalUrl(t) {
  if (!t.dueDate) return '';
  const d = t.dueDate.replace(/-/g, '');
  let dates;
  if (t.horaInicio) {
    const hi = t.horaInicio.replace(':', '') + '00';
    const hf = (t.horaFin || t.horaInicio).replace(':', '') + '00';
    dates = d + 'T' + hi + '/' + d + 'T' + hf;
  } else {
    const nd = new Date(t.dueDate + 'T00:00:00'); nd.setDate(nd.getDate() + 1);
    dates = d + '/' + nd.toISOString().slice(0, 10).replace(/-/g, '');
  }
  const text = encodeURIComponent(t.title || 'Tarea');
  const det = encodeURIComponent([t.categoria, t.cliente, t.area].filter(Boolean).join(' · ') + ' — Versus');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + text + '&dates=' + dates + '&details=' + det;
}
function horaTxt(t) { return t.horaInicio ? (t.horaInicio + (t.horaFin ? '–' + t.horaFin : '')) : ''; }
function taskCard(t, withActions) {
 return `<div class="ed-item ${t.overdue ? 'ed-item--late' : ''}">
 <div class="ed-item__top"><b>${esc(t.title)}</b><span class="g-status ${PRIO_CLS[t.priority] || ''}">${esc(t.priority)}</span></div>
 <div class="ed-item__date">${t.categoria && t.categoria !== 'General' ? '<span class="tag tag--cat">' + esc(t.categoria) + '</span> ' : ''}${t.cliente ? esc(t.cliente) + ' · ' : ''}${esc(t.area || '')}${t.dueDate ? ' · ' + esc(t.dueDate) : ''}${t.overdue ? ' · atrasada' : ''}</div>
 ${t.desc ? `<div class="ed-item__date">${esc(t.desc)}</div>` : ''}
 ${withActions ? `<div class="arch-folder__actions" style="margin-top:.5rem">
 ${t.status !== 'en_curso' ? `<button class="btn btn--ghost btn--sm t-st" data-id="${t.id}" data-st="en_curso">▶ En curso</button>` : ''}
 ${t.status !== 'hecho' ? `<button class="btn btn--ghost btn--sm t-st" data-id="${t.id}" data-st="hecho">✓ Hecho</button>` : ''}
 ${t.status !== 'pendiente' ? `<button class="btn btn--ghost btn--sm t-st" data-id="${t.id}" data-st="pendiente">↺</button>` : ''}
 </div>` : ''}
 </div>`;
}
function bindTaskActions(reload) {
 $$('.t-st').forEach(b => b.addEventListener('click', async () => {
 b.disabled = true;
 await api('/api/team/task-status', { method: 'POST', body: { id: b.dataset.id, status: b.dataset.st } });
 (reload || (() => loadMisTareas(true)))();
 }));
}

/* ---------------- Equipo (admin) ---------------- */
/* ---------------- Formularios (typeforms) ---------------- */
const DEFAULT_ONB = {
 id: 'onboarding', name: 'Alta de marca', title: 'Cuéntanos de tu marca', subtitle: '', banner: '', accent: '#F90000',
 questions: [
 { id: 'marca', label: '¿Cuál es tu marca?', hint: 'El nombre con el que te conocen.', type: 'text', required: true, name: true },
 { id: 'hacen', label: '¿Qué hacen?', hint: 'En pocas líneas, a qué se dedica tu marca.', type: 'area', required: true },
 { id: 'clientes', label: '¿Cuáles son tus clientes?', hint: 'A quién le vendes o le hablas.', type: 'area' },
 { id: 'tresPalabras', label: 'Describe en 3 palabras tu marca.', hint: 'Las 3 que mejor la definen.', type: 'text' },
 { id: 'inspiran', label: '¿Qué marcas te inspiran y por qué?', hint: 'Referentes que admiras.', type: 'area' },
 { id: 'redes', label: 'Copia tus redes sociales.', hint: 'Instagram, TikTok, web… pega los links.', type: 'area' },
 { id: 'esperan', label: '¿Qué esperas de Versus como tu equipo?', hint: 'Qué te gustaría lograr con nosotros.', type: 'area' },
 { id: 'manual', label: '¿Tienes manual de marca?', hint: 'Si sí, pega el link o súbelo.', type: 'manual' }
 ]
};
const TIPOS = { text: 'Texto corto', area: 'Texto largo', choice: 'Opciones', manual: 'Sí/No + adjunto' };
function isAdmin() { return state.me && state.me.role === 'admin'; }
// Cambiar la contraseña de un cliente: lo puede hacer el admin, Michelle y Vero (con el código 2020).
function puedeCambiarClave() {
 if (isAdmin()) return true;
 const n = normStr((state.me && (state.me.name || state.me.username)) || '');
 return /michelle|vero/.test(n);
}
function esEstrategia() {
 const m = state.me || {};
 if (m.role === 'admin') return true;
 const ar = [].concat(m.areas || [], m.area || []);
 return ar.map(x => String(x).toLowerCase()).some(x => x.indexOf('estrateg') >= 0);
}
function formBase() { return location.origin + '/alta-marca.html'; }

async function loadAltas() {
 const out = $('#altasOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando…</div>';
 const [fr, ar] = await Promise.all([api('/api/formConfig'), api('/api/onboarding')]);
 state.forms = (fr.ok && fr.data.forms) ? fr.data.forms.slice() : [];
 if (!state.forms.some(f => f.id === 'onboarding')) state.forms.unshift(Object.assign({ _virtual: true }, DEFAULT_ONB));
 state.altas = (ar.ok && ar.data.altas) ? ar.data.altas : [];
 state.formTab = state.formTab || 'respuestas';
 state.formEdit = null;
 renderFormsView();
}
function renderFormsView() {
 const out = $('#altasOut');
 out.innerHTML = `<div class="seg formseg">
 <button class="seg__btn ${state.formTab === 'respuestas' ? 'active' : ''}" data-ftab="respuestas">Respuestas</button>
 <button class="seg__btn ${state.formTab === 'formularios' ? 'active' : ''}" data-ftab="formularios">Formularios</button>
 </div><div id="formBody"></div>`;
 $$('.formseg .seg__btn').forEach(b => b.onclick = () => { state.formTab = b.dataset.ftab; state.formEdit = null; renderFormsView(); });
 if (state.formTab === 'respuestas') renderRespuestas();
 else if (state.formEdit) renderFormEditor();
 else renderFormsList();
}
function renderRespuestas() {
 const body = $('#formBody');
 const altas = state.altas || [];
 if (!altas.length) { body.innerHTML = `<div class="empty">Aún no hay respuestas.<br><small>Comparte un formulario desde la pestaña <b>Formularios</b>.</small></div>`; return; }
 body.innerHTML = altas.map(a => {
 const items = (a.items || []).filter(it => it.value).map(it => `<div class="alta-row"><span class="alta-lbl">${esc(it.label)}</span><span class="alta-val">${esc(it.value)}</span></div>`).join('');
 let manual = '';
 if (a.manual) {
 let v = a.manual.tiene === 'si' ? 'Sí' : 'No aún';
 if (a.manual.link) v += ` · <a href="${esc(a.manual.link)}" target="_blank" rel="noopener">ver link</a>`;
 if (a.manual.data) v += ` · <a href="${a.manual.data}" download="${esc(a.manual.nombre || 'manual')}">descargar ${esc(a.manual.nombre || 'archivo')}</a>`;
 manual = `<div class="alta-row"><span class="alta-lbl">Manual de marca</span><span class="alta-val">${v}</span></div>`;
 }
 return `<div class="glass alta-card">
 <div class="alta-head"><h3>${esc(a.marca || 'Sin nombre')}</h3>
 <div class="alta-meta">${a.formName ? `<span class="alta-tag">${esc(a.formName)}</span>` : ''}<span class="alta-when">${a.at ? new Date(a.at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}</span><button class="alta-del" data-del="${esc(a.id)}" title="Eliminar">✕</button></div>
 </div>${items}${manual}
 </div>`;
 }).join('');
 body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
 if (!confirm('¿Eliminar esta respuesta? No se puede deshacer.')) return;
 b.disabled = true;
 const r = await api('/api/onboarding/remove', { method: 'POST', body: { id: b.dataset.del } });
 if (r.ok) { state.altas = state.altas.filter(x => x.id !== b.dataset.del); renderRespuestas(); }
 else { alert(r.data.error || 'No se pudo eliminar'); b.disabled = false; }
 });
}
function renderFormsList() {
 const body = $('#formBody');
 const forms = state.forms || [];
 let html = `<div class="alta-hint">${isAdmin() ? 'Crea o edita el typeform, comparte el link y las respuestas llegan a la pestaña «Respuestas».' : 'Estos son los formularios activos. Solo el admin los edita.'}</div>`;
 if (isAdmin()) html += `<button class="btn btn--primary" id="newForm" style="margin-bottom:14px">+ Nuevo formulario</button>`;
 html += forms.map(f => {
 const url = formBase() + '?f=' + encodeURIComponent(f.id);
 return `<div class="glass alta-card">
 <div class="alta-head"><h3>${esc(f.name || f.id)}${f._virtual ? ' <span class="alta-tag">predeterminado</span>' : ''}</h3><span class="alta-when">${(f.questions || []).length} preguntas</span></div>
 <div class="alta-row"><span class="alta-lbl">Link para compartir</span><span class="alta-val"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a> · <button class="mini" data-copy="${esc(url)}">copiar</button></span></div>
 <div class="form-actions">
 <button class="btn btn--ghost btn--sm" data-preview="${esc(f.id)}">Ver preguntas</button>
 ${isAdmin() ? `<button class="btn btn--ghost btn--sm" data-edit="${esc(f.id)}">Editar</button>${f._virtual ? '' : `<button class="btn btn--ghost btn--sm" data-delform="${esc(f.id)}">Eliminar</button>`}` : ''}
 </div>
 <div class="form-preview hidden" id="prev-${esc(f.id)}"></div>
 </div>`;
 }).join('');
 body.innerHTML = html;
 const nf = document.getElementById('newForm'); if (nf) nf.onclick = () => { state.formEdit = { id: '', name: '', title: '', subtitle: '', banner: '', accent: '#F90000', questions: [{ id: 'q1', label: '', hint: '', type: 'text', required: true, name: true }] }; renderFormsView(); };
 body.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copy); b.textContent = '¡copiado!'; setTimeout(() => b.textContent = 'copiar', 1400); });
 body.querySelectorAll('[data-preview]').forEach(b => b.onclick = () => {
 const f = forms.find(x => x.id === b.dataset.preview); const el = document.getElementById('prev-' + b.dataset.preview);
 if (!el.classList.contains('hidden')) { el.classList.add('hidden'); return; }
 el.innerHTML = (f.questions || []).map((q, n) => `<div class="pv-q"><span class="pv-n">${n + 1}</span><div><b>${esc(q.label || '(sin texto)')}</b>${q.hint ? `<div class="pv-h">${esc(q.hint)}</div>` : ''}<span class="pv-t">${TIPOS[q.type] || q.type}${q.required ? ' · obligatoria' : ''}</span></div></div>`).join('');
 el.classList.remove('hidden');
 });
 body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { const f = forms.find(x => x.id === b.dataset.edit); state.formEdit = JSON.parse(JSON.stringify(f)); delete state.formEdit._virtual; renderFormsView(); });
 body.querySelectorAll('[data-delform]').forEach(b => b.onclick = async () => {
 if (!confirm('¿Eliminar este formulario? Las respuestas ya recibidas se conservan.')) return;
 const r = await api('/api/formConfig/remove', { method: 'POST', body: { id: b.dataset.delform } });
 if (r.ok) loadAltas(); else alert(r.data.error || 'No se pudo');
 });
}
function syncEditorFromDOM() {
 const fe = state.formEdit; if (!fe) return;
 fe.name = $('#feName')?.value || ''; fe.title = $('#feTitle')?.value || ''; fe.subtitle = $('#feSub')?.value || '';
 fe.accent = $('#feAccent')?.value || '#F90000'; const bl = $('#feBannerUrl'); if (bl && bl.value.trim()) fe.banner = bl.value.trim();
 $$('.fe-q').forEach((el, n) => {
 const q = fe.questions[n]; if (!q) return;
 q.label = el.querySelector('.feq-label').value; q.hint = el.querySelector('.feq-hint').value;
 q.type = el.querySelector('.feq-type').value; q.required = el.querySelector('.feq-req').checked;
 const opt = el.querySelector('.feq-opts'); if (opt) q.options = opt.value.split('\n').map(s => s.trim()).filter(Boolean);
 });
}
function renderFormEditor() {
 const body = $('#formBody'); const fe = state.formEdit;
 const q = fe.questions.map((qq, n) => `<div class="fe-q" data-n="${n}">
 <div class="fe-q-top"><span class="fe-q-n">Pregunta ${n + 1}</span>
 <div class="fe-q-move"><button class="mini" data-up="${n}" ${n === 0 ? 'disabled' : ''}>↑</button><button class="mini" data-down="${n}" ${n === fe.questions.length - 1 ? 'disabled' : ''}>↓</button><button class="mini mini--del" data-rmq="${n}">✕</button></div>
 </div>
 <input class="fe-in feq-label" placeholder="Texto de la pregunta" value="${esc(qq.label || '')}">
 <input class="fe-in feq-hint" placeholder="Ayuda / aclaración (opcional)" value="${esc(qq.hint || '')}">
 <div class="fe-q-row">
 <select class="fe-in feq-type">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${qq.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
 <label class="fe-chk"><input type="checkbox" class="feq-req" ${qq.required ? 'checked' : ''}> Obligatoria</label>
 <label class="fe-chk"><input type="radio" name="feName" class="feq-name" ${qq.name ? 'checked' : ''}> Es el nombre de la marca</label>
 </div>
 ${qq.type === 'choice' ? `<textarea class="fe-in feq-opts" placeholder="Una opción por línea">${esc((qq.options || []).join('\n'))}</textarea>` : ''}
 </div>`).join('');
 body.innerHTML = `<div class="glass fe-card">
 <div class="fe-head"><h3>${fe.id ? 'Editar formulario' : 'Nuevo formulario'}</h3></div>
 <label class="fe-lbl">Nombre interno</label><input class="fe-in" id="feName" placeholder="Ej: Alta de marca" value="${esc(fe.name || '')}">
 <label class="fe-lbl">Título (lo ve la marca)</label><input class="fe-in" id="feTitle" placeholder="Ej: Cuéntanos de tu marca" value="${esc(fe.title || '')}">
 <label class="fe-lbl">Subtítulo (opcional)</label><input class="fe-in" id="feSub" placeholder="Una línea de contexto" value="${esc(fe.subtitle || '')}">
 <div class="fe-q-row">
 <div style="flex:1"><label class="fe-lbl">Color de acento</label><input class="fe-in" id="feAccent" type="color" value="${esc(fe.accent || '#F90000')}" style="height:44px;padding:4px"></div>
 <div style="flex:2"><label class="fe-lbl">Banner / imagen</label><div class="fe-banner-row"><label class="filebtn"> Subir imagen<input type="file" id="feBannerFile" accept="image/*" hidden></label><input class="fe-in" id="feBannerUrl" placeholder="…o pega un link de imagen" value="${esc((fe.banner || '').startsWith('data:') ? '' : (fe.banner || ''))}" style="flex:1"></div><div id="feBannerPrev">${fe.banner ? `<img src="${fe.banner}" class="fe-banner-img">` : ''}</div></div>
 </div>
 <label class="fe-lbl" style="margin-top:16px">Preguntas</label>
 <div id="feQs">${q}</div>
 <button class="btn btn--ghost btn--sm" id="addQ" style="margin-top:8px">+ Agregar pregunta</button>
 <div class="fe-actions"><button class="btn btn--ghost" id="feCancel">Cancelar</button><button class="btn btn--primary" id="feSave">Guardar</button></div>
 </div>`;
 // marca-name radios
 body.querySelectorAll('.feq-name').forEach((r, n) => r.onchange = () => { fe.questions.forEach((qq, m) => qq.name = (m === n)); });
 $('#addQ').onclick = () => { syncEditorFromDOM(); fe.questions.push({ id: 'q' + (fe.questions.length + 1), label: '', hint: '', type: 'text', required: false }); renderFormEditor(); };
 body.querySelectorAll('[data-rmq]').forEach(b => b.onclick = () => { syncEditorFromDOM(); fe.questions.splice(+b.dataset.rmq, 1); if (!fe.questions.length) fe.questions.push({ id: 'q1', label: '', hint: '', type: 'text', required: true, name: true }); renderFormEditor(); });
 body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { syncEditorFromDOM(); const n = +b.dataset.up; [fe.questions[n - 1], fe.questions[n]] = [fe.questions[n], fe.questions[n - 1]]; renderFormEditor(); });
 body.querySelectorAll('[data-down]').forEach(b => b.onclick = () => { syncEditorFromDOM(); const n = +b.dataset.down; [fe.questions[n + 1], fe.questions[n]] = [fe.questions[n], fe.questions[n + 1]]; renderFormEditor(); });
 body.querySelectorAll('.feq-type').forEach((s, n) => s.onchange = () => { syncEditorFromDOM(); renderFormEditor(); });
 const bf = $('#feBannerFile'); bf.onchange = () => { const file = bf.files[0]; if (!file) return; if (file.size > 500 * 1024) { alert('Imagen muy pesada (máx 500KB). Mejor usa un link.'); bf.value = ''; return; } const rd = new FileReader(); rd.onload = () => { fe.banner = rd.result; $('#feBannerUrl').value = ''; $('#feBannerPrev').innerHTML = `<img src="${fe.banner}" class="fe-banner-img">`; }; rd.readAsDataURL(file); };
 $('#feBannerUrl').onchange = () => { const v = $('#feBannerUrl').value.trim(); if (v) { fe.banner = v; $('#feBannerPrev').innerHTML = `<img src="${fe.banner}" class="fe-banner-img">`; } };
 $('#feCancel').onclick = () => { state.formEdit = null; renderFormsView(); };
 $('#feSave').onclick = async () => {
 syncEditorFromDOM();
 if (!fe.name.trim()) { alert('Ponle un nombre al formulario.'); return; }
 if (!fe.questions.some(q => q.label.trim())) { alert('Agrega al menos una pregunta con texto.'); return; }
 if (!fe.questions.some(q => q.name)) fe.questions[0].name = true;
 const btn = $('#feSave'); btn.disabled = true; btn.textContent = 'Guardando…';
 const r = await api('/api/formConfig/save', { method: 'POST', body: { form: fe } });
 if (r.ok) { state.formEdit = null; loadAltas(); } else { alert(r.data.error || 'No se pudo guardar'); btn.disabled = false; btn.textContent = 'Guardar'; }
 };
}

/* ---------------- Configuración (admin): cuentas de cliente ---------------- */
const AGENDA_PANEL = `
 <div class="glass panel form-panel">
 <h3 class="live-h3" style="margin-top:0">Mi agenda · Google Calendar</h3>
 <p class="hub-hint" style="margin:.1rem 0 .8rem">Conecta tu calendario para ver tu día, crear reuniones y bloquear tiempo. Puedes cambiar de cuenta cuando quieras.</p>
 <div id="mdAgenda"></div>
 </div>`;
async function loadConfig() {
 const out = $('#configOut');
 if (!isAdmin()) { out.innerHTML = AGENDA_PANEL; renderAgenda(); return; }
 out.innerHTML = AGENDA_PANEL + `
 <div class="glass panel form-panel">
 <h3 class="live-h3" style="margin-top:0">⚙️ Configuración del equipo</h3>
 <p class="hub-hint" style="margin:.1rem 0 .8rem">Todo lo de cada marca (calendario, ciclos, métricas y pauta, estrategia, archivos, acceso y contraseña del cliente) vive ahora dentro de la marca, en <b>Marcas → (marca) → Configuración</b>.</p>
 <ul style="margin:.2rem 0 0 1.1rem;color:var(--ink-60);font-size:.9rem;line-height:1.7">
 <li><b>Usuarios del equipo:</b> se crean y editan en <b>Equipo (admin) → Personas</b>.</li>
 <li><b>Crear o eliminar una marca:</b> en <b>Marcas → + Agregar marca</b>.</li>
 <li><b>Acceso y contraseña de un cliente:</b> entra a <b>Marcas → la marca → Configuración</b>. Ahí se crea el portal o se cambia su contraseña (pide un código).</li>
 </ul>
 <button class="btn btn--ghost btn--sm" id="cfgLimpiar" style="margin-top:.6rem">Limpiar piezas de ejemplo</button>
 <p class="hub-hint" style="margin-top:.4rem">Elimina las piezas placeholder ("Contenido de…") que quedaron de la carga inicial, para dejar solo el contenido real.</p>
 </div>
 <div class="glass panel form-panel" id="notifPanel" style="margin-top:1.2rem"><div class="loading"><div class="spinner"></div>Cargando notificaciones…</div></div>`;
 const lp = $('#cfgLimpiar'); if (lp) lp.addEventListener('click', async () => {
   if (!confirm('¿Eliminar las piezas de ejemplo ("Contenido de…")? No toca las piezas reales ni el histórico.')) return;
   lp.disabled = true; lp.textContent = 'Limpiando…';
   const r = await api('/api/piezas/limpiar-placeholder', { method: 'POST' });
   lp.disabled = false; lp.textContent = 'Limpiar piezas de ejemplo';
   alert(r.ok ? ('Listo. Eliminadas: ' + (r.data.eliminadas || 0)) : (r.data.error || 'No se pudo'));
 });
 renderNotifPanel();
 renderAgenda();
}
const NOTIF_EVENTOS = [
 ['listoPublicar', 'Contenido listo para publicar', 'cuando una pieza pasa a "Editada"'],
 ['publicado', 'Contenido publicado', 'cuando una pieza pasa a "Publicada"'],
 ['tareaNueva', 'Tarea asignada', 'cuando le asignas una tarea a alguien']
];
async function renderNotifPanel() {
 const el = $('#notifPanel'); if (!el) return;
 const { ok, data } = await api('/api/notif-config');
 if (!ok) { el.innerHTML = '<div class="empty">Solo el administrador.</div>'; return; }
 const cfg = data.cfg || {};
 const on = k => cfg[k] !== false; // por defecto activado
 el.innerHTML = `
 <h3 class="live-h3" style="margin-top:0">Notificaciones por WhatsApp</h3>
 <p class="hub-hint" style="margin:.1rem 0 .8rem">${data.conectado
   ? '<b style="color:#1e8e3e">● Conectado</b> — los avisos se envían al número configurado en el Worker.'
   : '<b style="color:#F90000">● Sin conectar</b> — falta pegar la URL del Worker de WhatsApp en el código (te guío). Puedes dejar elegidos los avisos desde ya.'}</p>
 <label class="np-chk" style="margin-bottom:.6rem"><input type="checkbox" id="ntActivo" ${cfg.activo === false ? '' : 'checked'}> <b>Activar notificaciones</b></label>
 <div class="np-areas__grid" style="margin-top:.3rem">
 ${NOTIF_EVENTOS.map(([k, l, h]) => `<label class="np-chk" title="${esc(h)}"><input type="checkbox" class="ntEv" value="${k}" ${on(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
 </div>
 <p class="hub-hint" style="margin:.7rem 0 0">Los avisos del <b>cliente</b> (aprobó, pidió cambios o comentó) se envían siempre que esté conectado.</p>
 <button class="btn btn--primary btn--sm" id="ntSave" style="margin-top:.8rem">Guardar</button>`;
 $('#ntSave').addEventListener('click', async () => {
 const nuevo = { activo: $('#ntActivo').checked };
 NOTIF_EVENTOS.forEach(([k]) => { nuevo[k] = false; });
 $$('.ntEv').forEach(c => { if (c.checked) nuevo[c.value] = true; });
 const b = $('#ntSave'); b.disabled = true; b.textContent = 'Guardando…';
 await api('/api/notif-config', { method: 'POST', body: { cfg: nuevo } });
 b.disabled = false; b.textContent = 'Guardado ✓';
 setTimeout(() => { if ($('#ntSave')) $('#ntSave').textContent = 'Guardar'; }, 1500);
 });
}

function renderTeamMetrics(m) {
 if (!m) return '';
 const r = m.resumen || {}, dias = m.dias || [], pers = m.porPersona || [];
 const cumpl = (r.aTiempo + r.tarde) ? Math.round(r.aTiempo / (r.aTiempo + r.tarde) * 100) : null;
 const maxDia = Math.max(1, ...dias.map(d => d.n));
 const DOW = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
 const barras = dias.map(d => `<div class="tm-bar"><div class="tm-bar__fill" style="height:${Math.round(d.n / maxDia * 100)}%" title="${d.n} completadas"></div><span class="tm-bar__n">${d.n}</span><span class="tm-bar__l">${DOW[d.dow]}</span></div>`).join('');
 const filas = pers.map(p => {
 const pc = (p.aTiempo + p.tarde) ? Math.round(p.aTiempo / (p.aTiempo + p.tarde) * 100) : null;
 return `<tr><td><b>${esc(p.name)}</b></td><td>${p.total}</td><td>${p.hechas}</td><td class="${p.atrasadas ? 'tm-red' : ''}">${p.atrasadas}</td><td>${pc == null ? '—' : pc + '%'}</td></tr>`;
 }).join('');
 return `<div class="tm">
   <div class="tm-cards">
     <div class="tm-stat"><b>${r.total || 0}</b><span>tareas totales</span></div>
     <div class="tm-stat"><b>${r.hechas || 0}</b><span>completadas</span></div>
     <div class="tm-stat tm-stat--red"><b>${r.atrasadas || 0}</b><span>atrasadas hoy</span></div>
     <div class="tm-stat tm-stat--green"><b>${cumpl == null ? '—' : cumpl + '%'}</b><span>a tiempo</span></div>
   </div>
   <div class="tm-grid">
     <div class="tm-panel"><div class="tm-panel__h">Completadas por día · últimos 7</div><div class="tm-chart">${barras}</div></div>
     <div class="tm-panel"><div class="tm-panel__h">Por persona</div>
       <table class="tm-table"><thead><tr><th>Persona</th><th>Total</th><th>Hechas</th><th>Atrasadas</th><th>A tiempo</th></tr></thead><tbody>${filas || '<tr><td colspan="5" class="tm-none">Sin datos aún</td></tr>'}</tbody></table>
     </div>
   </div>
 </div>`;
}
async function loadEquipo() {
 const out = $('#equipoOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando equipo…</div>';
 const [rep, ppl, met] = await Promise.all([api('/api/team/admin/report'), api('/api/team/admin/people'), api('/api/team/metrics')]);
 if (!rep.ok) { out.innerHTML = `<div class="empty">${esc(rep.data.error || 'Sin acceso')}</div>`; return; }
 const d = rep.data, people = ppl.data.people || [], areas = ppl.data.areas || [];
 state.equipoAreas = areas; state.equipoPeople = people;
 let html = `<h3 class="live-h3" style="margin-top:0">Métricas del equipo</h3>
 ${met.ok ? renderTeamMetrics(met.data) : ''}
 <h3 class="live-h3">Personas y tareas</h3>
 <div class="g-stats">
 <div class="g-stat"><b>${(d.resumen || {}).personas || 0}</b><span>personas</span></div>
 <div class="g-stat"><b>${(d.resumen || {}).tareas || 0}</b><span>tareas</span></div>
 <div class="g-stat g-stat--red"><b>${(d.resumen || {}).atrasadas || 0}</b><span>atrasadas</span></div>
 <div class="g-stat"><b>${(d.resumen || {}).hechas || 0}</b><span>hechas</span></div>
 </div>
 <div class="seg" id="eqMode">
 <button class="seg__btn active" data-eq="personas">Personas</button>
 <button class="seg__btn" data-eq="tareas">Tareas</button>
 <button class="seg__btn" data-eq="ejecucion">Ejecución</button>
 </div>
 <div id="eqPersonas"></div><div id="eqTareas" class="hidden"></div><div id="eqEjec" class="hidden"></div>`;
 out.innerHTML = html;

 // Personas
 $('#eqPersonas').innerHTML = `
 <div class="glass panel form-panel">
 <div class="form-grid">
 <label class="select"><span>Nombre</span><input id="npName" placeholder="Verónica"></label>
 <label class="select"><span>Usuario</span><input id="npUser" placeholder="veronica"></label>
 <label class="select"><span>Contraseña</span><input id="npPass" placeholder="(deja vacío para no cambiar)"></label>
 <label class="select"><span>Rol</span><select id="npRole"><option value="miembro">Miembro</option><option value="admin">Admin</option></select></label>
 </div>
 <div class="np-areas"><span class="np-areas__lbl">Áreas (elige una o varias)</span>
 <div class="np-areas__grid">${areas.map(a => `<label class="np-chk"><input type="checkbox" class="npAreaChk" value="${esc(a)}"> ${esc(a)}</label>`).join('')}</div>
 </div>
 <button class="btn btn--primary" id="npSave">Guardar persona</button>
 </div>
 <div class="eq-list">${people.map(p => `
 <div class="eq-person">
 <div class="eq-av">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</div>
 <div class="eq-person__id"><div class="eq-person__name">${esc(p.name)}</div><div class="eq-person__user">@${esc(p.username)}</div></div>
 <div class="eq-person__tags">${((p.areas && p.areas.length) ? p.areas : [p.area]).filter(Boolean).map(a => `<span class="tag">${esc(a)}</span>`).join('')}<span class="tag ${p.role === 'admin' ? 'tag--red' : ''}">${esc(p.role)}</span></div>
 <div class="eq-person__actions"><button class="eq-mini p-edit" data-id="${p.id}">Editar</button>${p.username !== 'versus_admin' ? `<button class="eq-del p-del" data-id="${p.id}" title="Quitar">✕</button>` : ''}</div>
 </div>`).join('')}</div>`;
 let editando = null;
 const resetForm = () => { editando = null; $('#npName').value = ''; $('#npUser').value = ''; $('#npUser').readOnly = false; $('#npPass').value = ''; $('#npRole').value = 'miembro'; $$('.npAreaChk').forEach(c => c.checked = false); $('#npSave').textContent = 'Guardar persona'; };
 $('#npSave').addEventListener('click', async () => {
 const chk = $$('.npAreaChk').filter(c => c.checked).map(c => c.value);
 const body = { name: $('#npName').value, username: $('#npUser').value, password: $('#npPass').value, areas: chk, area: chk[0] || '', role: $('#npRole').value };
 const { data } = await api('/api/team/admin/person', { method: 'POST', body });
 if (data.ok) loadEquipo(); else alert(data.error || 'Error');
 });
 $$('.p-edit').forEach(b => b.addEventListener('click', () => {
 const p = (state.equipoPeople || []).find(x => x.id === b.dataset.id || x.username === b.dataset.id); if (!p) return;
 editando = p.username;
 $('#npName').value = p.name || ''; $('#npUser').value = p.username || ''; $('#npUser').readOnly = true; $('#npPass').value = '';
 $('#npRole').value = p.role === 'admin' ? 'admin' : 'miembro';
 const set = new Set(((p.areas && p.areas.length) ? p.areas : [p.area]).filter(Boolean));
 $$('.npAreaChk').forEach(c => c.checked = set.has(c.value));
 $('#npSave').textContent = 'Actualizar persona';
 $('#npName').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#npName').focus();
 }));
 $$('.p-del').forEach(b => b.addEventListener('click', async () => { if (confirm('¿Quitar persona?')) { await api('/api/team/admin/person-remove', { method: 'POST', body: { id: b.dataset.id } }); loadEquipo(); } }));

 // Tareas (crear + lista)
 $('#eqTareas').innerHTML = `
 <div class="glass panel form-panel">
 <div class="form-grid">
 <label class="select select--grow"><span>Tarea</span><input id="ntTitle" placeholder="Guionizar 8 creativos de Persé"></label>
 <label class="select"><span>Asignar a</span><select id="ntWho">${people.map(p => `<option value="${esc(p.username)}">${esc(p.name)}</option>`).join('')}</select></label>
 <label class="select"><span>Área</span><select id="ntArea">${areas.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
 <label class="select"><span>Categoría</span><select id="ntCat"><option>General</option><option>Contenido</option><option>Administrativa</option><option>Reunión</option><option>Pauta</option></select></label>
 <label class="select"><span>Cliente (opcional)</span><input id="ntCli" placeholder="Persé"></label>
 <label class="select"><span>Fecha</span><input id="ntDue" type="date"></label>
 <label class="select"><span>Hora inicio</span><input id="ntHi" type="time"></label>
 <label class="select"><span>Hora fin</span><input id="ntHf" type="time"></label>
 <label class="select"><span>Prioridad</span><select id="ntPrio"><option value="media">Media</option><option value="alta">Alta</option><option value="baja">Baja</option></select></label>
 </div>
 <button class="btn btn--primary" id="ntSave">Crear y asignar</button>
 </div>
 <div class="stack">${d.tasks.map(t => `<div class="result-card">${taskCard(t, false)}<div class="ed-item__date">${esc((people.find(p => p.username === t.assignedTo) || {}).name || t.assignedTo)}${horaTxt(t) ? ' · ' + horaTxt(t) : ''} · <span class="tag">${TASK_STATE[t.status]}</span>${t.dueDate ? ` · <a href="${gcalUrl(t)}" target="_blank" rel="noopener" class="md-gcal">Google Calendar</a>` : ''}<button class="btn btn--ghost btn--sm t-del" data-id="${t.id}">✕</button></div></div>`).join('') || '<div class="empty">Sin tareas aún.</div>'}</div>`;
 $('#ntSave').addEventListener('click', async () => {
 const body = { title: $('#ntTitle').value, assignedTo: $('#ntWho').value, area: $('#ntArea').value, categoria: $('#ntCat').value, cliente: $('#ntCli').value, dueDate: $('#ntDue').value, horaInicio: $('#ntHi').value, horaFin: $('#ntHf').value, priority: $('#ntPrio').value };
 const { data } = await api('/api/team/admin/task', { method: 'POST', body });
 if (data.ok) loadEquipo(); else alert(data.error || 'Error');
 });
 $$('.t-del').forEach(b => b.addEventListener('click', async () => { await api('/api/team/admin/task-remove', { method: 'POST', body: { id: b.dataset.id } }); loadEquipo(); }));

 // Ejecución (informe por persona y área)
 $('#eqEjec').innerHTML = `
 <h3 class="live-h3">Por persona</h3>
 <div class="eq-list">${d.porPersona.map(p => `
 <div class="eq-row"><div class="eq-row__id"><div class="eq-av eq-av--sm">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</div><div><div class="eq-person__name">${esc(p.name)}</div><div class="eq-person__user">${esc(p.area)}</div></div></div>
 <div class="eq-person__tags"><span class="tag">${p.hechas || 0}/${p.total || 0} hechas</span>${p.atrasadas ? `<span class="tag tag--red">${p.atrasadas} atrasadas</span>` : ''}</div></div>`).join('')}</div>
 <h3 class="live-h3">Por área</h3>
 <div class="eq-list">${d.porArea.map(a => `
 <div class="eq-row"><div class="eq-row__id"><div class="eq-person__name">${esc(a.area)}</div></div>
 <div class="eq-person__tags"><span class="tag">${a.personas || 0} personas</span><span class="tag">${a.tareas || 0} tareas</span>${a.atrasadas ? `<span class="tag tag--red">${a.atrasadas} atrasadas</span>` : ''}</div></div>`).join('')}</div>`;

 $$('#eqMode .seg__btn').forEach(btn => btn.addEventListener('click', () => {
 $$('#eqMode .seg__btn').forEach(x => x.classList.toggle('active', x === btn));
 const m = btn.dataset.eq;
 $('#eqPersonas').classList.toggle('hidden', m !== 'personas');
 $('#eqTareas').classList.toggle('hidden', m !== 'tareas');
 $('#eqEjec').classList.toggle('hidden', m !== 'ejecucion');
 }));
 bindTaskActions();
}

/* ---------------- Marcas: cada marca es su universo ---------------- */
function normKey(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''); }
function fileToBase64(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); }); }
async function refreshLogos() {
  const lg = await api('/api/marca/logos');
  if (lg.ok) { const arr = lg.data.logos || []; state.logoSlugs = arr.map(x => x.slug); state.logoData = {}; arr.forEach(x => { state.logoData[x.slug] = { light: x.light || null, dark: x.dark || null }; }); }
}

const LOGO_ALIAS = { perse: 'drinkperse', ml: 'mauriciolinares' };
function logoSlugFor(marca) {
 const slugs = state.logoSlugs || []; const k = normKey(marca);
 if (LOGO_ALIAS[k] && slugs.includes(LOGO_ALIAS[k])) return LOGO_ALIAS[k];
 // Coincidencia EXACTA por clave normalizada (sin difuso: eso mezclaba logos entre marcas).
 return slugs.find(s => normKey(s) === k) || null;
}
function isDarkTheme() { return document.documentElement.classList.contains('dark') || document.body.classList.contains('dark'); }
function marcaLogoHTML(marca, cls) {
 const slug = logoSlugFor(marca);
 const d = slug && state.logoData ? state.logoData[slug] : null;
 // Cada fondo usa SU logo: fondo claro → logoLight; fondo oscuro → logoDark. Si falta, muestra la inicial.
 const src = d ? (isDarkTheme() ? d.dark : d.light) : null;
 return src
 ? `<div class="${cls} ${cls}--img"><img src="${src}" alt="${esc(marca)}"></div>`
 : `<div class="${cls}">${esc((marca.trim()[0] || '?').toUpperCase())}</div>`;
}
function hideTopbarLogo() { const tl = $('#topbarLogo'); if (tl) { tl.hidden = true; tl.innerHTML = ''; } }
// Actualiza el consecutivo (#n) de las tarjetas visibles sin recargar el calendario (arrastre fluido).
function aplicarNumeros(scope, mapa) {
 if (!scope || !mapa) return;
 Object.keys(mapa).forEach(id => {
   if (state.piezas && state.piezas[id]) state.piezas[id].numero = mapa[id];
   const item = scope.querySelector('.cal-pz[data-id="' + id + '"]');
   const p = state.piezas && state.piezas[id];
   if (!item || !p) return;
   const numEl = item.querySelector('.cal__pnum');
   if (numEl) {
     numEl.textContent = p.numero ? '#' + p.numero + ' ' : '';
   } else { // tarjeta vieja sin el span: reconstruye el texto
     const card = item.querySelector('.cal__txt');
     if (card) card.textContent = (p.numero ? '#' + p.numero + ' ' : '') + (p.tipo || '');
   }
 });
}
// Ya no forzamos fondo oscuro: cada fondo usa su propio logo (claro/oscuro), así que no hace falta.
function fitLogoBg(img) { /* sin fondo automático */ }
function bindLogoFit(scope) {
 (scope || document).querySelectorAll('.marca-card__logo--img img, .marca-uni-logo--img img, .bcard-av--img img, .tb-logo--img img').forEach(img => {
 if (img.complete && img.naturalWidth) fitLogoBg(img);
 else img.addEventListener('load', () => fitLogoBg(img));
 });
}
async function loadArchivos() {
 state.marcaActiva = null;
 const out = $('#archivosOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando marcas…</div>';
 const [{ data }, lg, hd] = await Promise.all([api('/api/archivos'), api('/api/marca/logos'), api('/api/marca/handles').catch(() => ({}))]);
 state.hubMarcas = data.marcas || [];
 const logosArr = (lg.ok ? lg.data.logos : []) || [];
 state.logoSlugs = logosArr.map(x => x.slug);
 state.logoData = {}; logosArr.forEach(x => { state.logoData[x.slug] = { light: x.light || null, dark: x.dark || null }; });
 state.marcaHandles = (hd && hd.data && hd.data.items) || [];
 renderMarcasGrid();
}
function renderMarcasGrid() {
 const out = $('#archivosOut');
 const admin = (state.me || {}).role === 'admin';
 hideTopbarLogo(); // volvimos a la grilla de marcas: sin logo en el título
 $('#viewTitle').textContent = 'Marcas';
 $('#viewSub').textContent = 'Cada marca es su universo: calendario, métricas, estrategia y archivos';
 // @ real de Instagram (si está guardado); si no hay, no inventamos un @.
 const igOf = marca => { const km = normStr(marca).replace(/[^a-z0-9]/g, ''); const it = (state.marcaHandles || []).find(h => { const u = normStr(h.user).replace(/[^a-z0-9]/g, ''), n = normStr(h.name).replace(/[^a-z0-9]/g, ''); return h.instagram && (u === km || n === km || (km && n.indexOf(km) >= 0) || (km && km.indexOf(n) >= 0)); }); return it ? '@' + it.instagram.replace(/^@/, '') : ''; };
 out.innerHTML = `<div class="marca-grid-head"><p class="topbar__sub" style="margin:0 .2rem">Toca una marca para gestionar todo lo suyo: calendario, métricas, estrategia y archivos.</p>${admin ? '<button class="btn btn--primary btn--sm" id="addMarca">+ Agregar marca</button>' : ''}</div>
 <div class="marca-grid">` + state.hubMarcas.map(m => `
 <div class="marca-cell">
 <button class="bcard marca-card" data-marca="${esc(m.marca)}" data-sector="${esc(m.sector || '')}">
 <div class="bcard-head"><div class="bcard-id">
 ${marcaLogoHTML(m.marca, 'bcard-av')}
 <div style="min-width:0"><div class="bcard-name">${esc(m.marca)}</div>${igOf(m.marca) ? `<div class="bcard-user">${esc(igOf(m.marca))}</div>` : ''}</div>
 </div></div>
 <div class="bcard-chips">
 ${m.sector ? `<span class="bchip">${esc(m.sector)}</span>` : ''}
 <span class="bchip bchip--on">Activo</span>
 </div>
 <div class="bcard-foot">Gestionar marca</div>
 </button>
 ${admin ? `<button class="marca-del" data-delmarca="${esc(m.marca)}" title="Eliminar marca">✕</button>` : ''}
 </div>`).join('') + '</div>';
 $$('.marca-card').forEach(c => c.addEventListener('click', (e) => { e.preventDefault(); const el = e.currentTarget; const mk = el.dataset.marca; if (mk) openMarca(mk, el.dataset.sector); }));
 const am = $('#addMarca'); if (am) am.addEventListener('click', addMarcaPrompt);
 $$('[data-delmarca]').forEach(b => b.addEventListener('click', async (e) => {
 e.stopPropagation();
 const marca = b.dataset.delmarca;
 if (!confirm(`¿Quitar «${marca}» de la lista de marcas?\n\nSe oculta del portal (no se borra su historial en la base de datos) y la puedes volver a agregar cuando quieras.`)) return;
 b.disabled = true;
 const r = await api('/api/marca/remove', { method: 'POST', body: { marca } });
 if (r.ok) { state.hubMarcas = state.hubMarcas.filter(x => x.marca !== marca); renderMarcasGrid(); }
 else { alert(r.data.error || 'No se pudo'); b.disabled = false; }
 }));
 bindLogoFit(out);
}
async function addMarcaPrompt() {
 const nombre = prompt('Nombre de la nueva marca:');
 if (!nombre || !nombre.trim()) return;
 const sector = prompt('Sector / rubro (opcional):') || '';
 const r = await api('/api/marca/add', { method: 'POST', body: { marca: nombre.trim(), sector: sector.trim() } });
 if (r.ok) loadArchivos(); else alert(r.data.error || 'No se pudo agregar');
}
function openMarca(marca, sector) {
 state.marcaActiva = { marca, sector };
 state.marcaCalYM = null;
 state._marcaCiclos = null; state._marcaCicloSel = null; // reset selección de ciclo al cambiar de marca
 const out = $('#archivosOut');
 $('#viewTitle').textContent = marca;
 $('#viewSub').textContent = (sector || '') + ' · su universo completo';
 // Logo junto al título de arriba (sin repetir el nombre abajo).
 const _tl = $('#topbarLogo'); if (_tl) { _tl.innerHTML = marcaLogoHTML(marca, 'tb-logo'); _tl.hidden = false; bindLogoFit(_tl); }
 out.innerHTML = `<button class="marca-back" id="marcaBack">← Todas las marcas</button>
 <div class="hub-tabs">
 <button class="hub-tab active" data-tab="calendario"> Calendario</button>
 <button class="hub-tab" data-tab="ciclo"> Ciclo</button>
 <button class="hub-tab" data-tab="metricas"> Métricas</button>
 <button class="hub-tab" data-tab="estrategia"> Estrategia</button>
 <button class="hub-tab" data-tab="archivos"> Archivos</button>
 <button class="hub-tab" data-tab="config"> Configuración</button>
 </div>
 <div class="hub-pane" id="marcaPane"></div>`;
 bindLogoFit(out);
 $('#marcaBack').addEventListener('click', () => { state.marcaActiva = null; renderMarcasGrid(); });
 const tabs = out.querySelectorAll('.hub-tab');
 tabs.forEach(t => t.addEventListener('click', () => { tabs.forEach(x => x.classList.toggle('active', x === t)); marcaTab(t.dataset.tab); }));
 marcaTab('calendario');
}
function marcaTab(tab) {
 const marca = state.marcaActiva.marca;
 state._mtab = tab; // pestaña activa: evita que un render async lento sobrescriba a otra pestaña
 if (tab === 'calendario') return marcaCalendario(marca);
 if (tab === 'ciclo') return marcaCiclo(marca);
 if (tab === 'metricas') return marcaMetricas(marca);
 if (tab === 'estrategia') return marcaEstrategia(marca);
 if (tab === 'archivos') return marcaArchivos(marca);
 if (tab === 'config') return marcaConfig(marca);
}

/* --- Ciclo: configuración (pactado) + Pactado vs. Realizado (automático) --- */
const CICLO_TIPOS = [['reels', 'Reels'], ['carruseles', 'Carruseles'], ['posts', 'Posts'], ['banners', 'Banners'], ['historias', 'Historias']];
function cicFD(s) { if (!s) return '—'; const [y, m, d] = s.split('-'); return d + '/' + m + '/' + String(y).slice(2); }
function cicBadge(c) {
 return c.activo ? '<span class="cic-badge cic-badge--act">Activo</span>'
   : (c.end && c.end < new Date().toISOString().slice(0, 10) ? '<span class="cic-badge cic-badge--past">Terminado</span>' : '<span class="cic-badge cic-badge--fut">Próximo</span>');
}
// Caché corta de los ciclos por marca: evita releer publicaciones/weekMetrics en cada apertura.
function getCiclos(marca, force) {
 state._ciclosCache = state._ciclosCache || {};
 const c = state._ciclosCache[marca];
 if (!force && c && (Date.now() - c.at < 30000)) return Promise.resolve({ ok: true, data: c.data });
 return api('/api/marca/ciclos?marca=' + encodeURIComponent(marca)).then(r => { if (r.ok && r.data) state._ciclosCache[marca] = { at: Date.now(), data: r.data }; return r; });
}
function bustCiclos(marca) { if (state._ciclosCache) delete state._ciclosCache[marca]; }
function cicloCardsHTML(cycles) {
 if (!cycles || !cycles.length) return '';
 state._marcaCiclos = cycles;
 if (!state._marcaCicloSel || !cycles.find(c => c.id === state._marcaCicloSel)) state._marcaCicloSel = cycles[0].id; // el activo/primero
 const cards = cycles.map(c => `<div class="cic-card ${c.id === state._marcaCicloSel ? 'cic-card--sel' : ''} ${c.activo ? 'cic-card--act' : ''}" data-cid="${esc(c.id)}" onclick="pickMarcaCiclo('${esc(c.id)}')">
   <div class="cic-card__top"><b>${esc(c.name)}</b>${cicBadge(c)}</div>
   <div class="cic-card__dates">${cicFD(c.start)} – ${cicFD(c.end)}</div>
   <div class="cic-card__bar"><div class="cic-card__fill" style="width:${c.pct}%"></div></div>
   <div class="cic-card__meta">${c.creativosPub}/${c.metaCreativos || '—'} creativos${c.metaHist ? ` · ${c.histPub}/${c.metaHist} historias` : (c.histPub ? ` · ${c.histPub} historias` : '')}</div>
 </div>`).join('');
 return `<div class="est-ctx" style="margin-bottom:1rem"><h4> Ciclos de la marca <span class="hub-hint" style="display:inline;margin:0">— toca un ciclo para ver su detalle</span></h4>
   <div class="cic-cards">${cards}</div>
   <div id="cicDetalle">${cicloDetalleHTML(state._marcaCicloSel)}</div></div>`;
}
function cicloDetalleHTML(id) {
 const c = (state._marcaCiclos || []).find(x => x.id === id); if (!c) return '';
 const barra = (val, meta, lbl) => {
 const pct = meta ? Math.min(100, Math.round(val / meta * 100)) : (val ? 100 : 0);
 return `<div class="ciclo-row"><div class="ciclo-row__top"><b>${lbl}</b><span>${val} / ${meta || '—'}</span></div>
   <div class="ciclo-bar"><div class="ciclo-bar__fill ${meta && val >= meta ? 'ciclo-bar__fill--done' : ''}" style="width:${pct}%"></div></div></div>`;
 };
 return `<div class="cic-detalle">
   <div class="cic-detalle__head"><b>${esc(c.name)}</b> ${cicBadge(c)} <span class="hub-hint" style="display:inline;margin:0">${cicFD(c.start)} – ${cicFD(c.end)}</span>
   ${esEstrategia() ? `<button class="btn btn--ghost btn--sm" style="margin-left:auto" onclick="editarMarcaCiclo('${esc(c.id)}')">Editar ciclo</button>` : ''}</div>
   ${barra(c.creativosPub, c.metaCreativos, 'Creativos publicados')}
   ${(c.metaCreativos > 0 && c.creativosPub > c.metaCreativos) ? '<div class="cic-extra">🎉 Meta cumplida · +' + (c.creativosPub - c.metaCreativos) + ' adicional' + (c.creativosPub - c.metaCreativos > 1 ? 'es' : '') + ' sobre lo pactado</div>' : ''}
   ${(c.metaHist || c.histPub) ? barra(c.histPub, c.metaHist, 'Historias') : ''}
   ${(c.metaHist > 0 && c.histPub > c.metaHist) ? '<div class="cic-extra">🎉 +' + (c.histPub - c.metaHist) + ' historia' + (c.histPub - c.metaHist > 1 ? 's' : '') + ' adicional' + (c.histPub - c.metaHist > 1 ? 'es' : '') + '</div>' : ''}
   <p class="hub-hint" style="margin-top:.5rem">El ciclo lo define la <b>etiqueta</b>, no la fecha: una pieza publicada fuera del mes igual cuenta aquí. Lo que supera lo pactado se marca como <b>adicional</b>.</p>
 </div>`;
}
function editarMarcaCiclo(id) {
 const c = (state._marcaCiclos || []).find(x => x.id === id); if (!c) return;
 const det = $('#cicDetalle'); if (!det) return;
 const num = (v) => v == null ? '' : v;
 det.innerHTML = `<div class="cic-detalle">
   <div class="cic-detalle__head"><b>Editar ${esc(c.name)}</b></div>
   <div class="est-ctx-alert" style="margin:.2rem 0 .6rem">El ciclo NO es un mes de calendario: puede cruzar meses (ej. 7 ago → 6 sep). Las fechas mandan; las semanas se calculan desde ellas.</div>
   <div class="est-ctx-grid">
     <label class="select"><span>Nombre / periodo</span><input id="ecName" value="${esc(c.name || '')}" placeholder="Agosto"></label>
     <label class="select"><span>Inicio</span><input id="ecStart" type="date" value="${esc(c.start || '')}"></label>
     <label class="select"><span>Fin</span><input id="ecEnd" type="date" value="${esc(c.end || '')}"></label>
   </div>
   <div class="ciclo-pactado" style="margin-top:.6rem">
     <label class="select"><span>Reels</span><input id="ecReels" type="number" min="0" value="${num(c.reels)}" placeholder="0"></label>
     <label class="select"><span>Carruseles</span><input id="ecCarr" type="number" min="0" value="${num(c.carruseles)}" placeholder="0"></label>
     <label class="select"><span>Posts</span><input id="ecPosts" type="number" min="0" value="${num(c.posts)}" placeholder="0"></label>
     <label class="select"><span>Historias</span><input id="ecHist" type="number" min="0" value="${num(c.metaHist)}" placeholder="0"></label>
   </div>
   <div style="display:flex;gap:.5rem;margin-top:.7rem;align-items:center">
     <button class="btn btn--primary btn--sm" id="ecSave">Guardar ciclo</button>
     <button class="btn btn--ghost btn--sm" id="ecCancel">Cancelar</button>
     <button class="btn btn--ghost btn--sm" id="ecDel" style="margin-left:auto;color:#c0392b">Eliminar ciclo</button>
   </div></div>`;
 $('#ecCancel').addEventListener('click', () => { det.innerHTML = cicloDetalleHTML(id); });
 $('#ecDel').addEventListener('click', async () => {
   if (!confirm('¿Eliminar el ciclo "' + (c.name || '') + '"? Esto lo quita del portal del cliente. Las piezas no se borran, pero quedan sin este ciclo. No se puede deshacer.')) return;
   const marca = state.marcaActiva && state.marcaActiva.marca;
   const btn = $('#ecDel'); btn.disabled = true; btn.textContent = 'Eliminando…';
   const r = await api('/api/marca/ciclo/eliminar', { method: 'POST', body: { marca, id } });
   if (!r.ok || (r.data && r.data.error)) { btn.disabled = false; btn.textContent = 'Eliminar ciclo'; alert((r.data && r.data.error) || 'No se pudo eliminar'); return; }
   bustCiclos(marca);
   state._marcaCicloSel = null;
   marcaCiclo(marca); // recarga con el ciclo eliminado
 });
 $('#ecSave').addEventListener('click', async () => {
 const marca = state.marcaActiva && state.marcaActiva.marca;
 const start = $('#ecStart').value, end = $('#ecEnd').value;
 if (start && end && start > end) { alert('La fecha de inicio no puede ser posterior a la de fin.'); return; }
 const btn = $('#ecSave'); btn.disabled = true; btn.textContent = 'Guardando…';
 const r = await api('/api/marca/ciclo/guardar', { method: 'POST', body: {
 marca, id, name: $('#ecName').value, start, end,
 reels: $('#ecReels').value, carruseles: $('#ecCarr').value, posts: $('#ecPosts').value, historias: $('#ecHist').value
 } });
 if (!r.ok || (r.data && r.data.error)) { btn.disabled = false; btn.textContent = 'Guardar ciclo'; alert((r.data && r.data.error) || 'No se pudo guardar'); return; }
 bustCiclos(marca);
 marcaCiclo(marca); // recarga las tarjetas con los datos nuevos
 });
}
function pickMarcaCiclo(id) {
 state._marcaCicloSel = id;
 document.querySelectorAll('.cic-card').forEach(el => el.classList.toggle('cic-card--sel', el.dataset.cid === id));
 const det = $('#cicDetalle'); if (det) det.innerHTML = cicloDetalleHTML(id);
}
async function marcaCiclo(marca) {
 const pane = $('#marcaPane');
 pane.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando ciclo…</div>';
 const [{ data }, cicR] = await Promise.all([
 api('/api/marca/ciclo?marca=' + encodeURIComponent(marca)),
 getCiclos(marca)
 ]);
 const cardsHTML = cicloCardsHTML((cicR.data && cicR.data.cycles) || []);
 const pac = data.pactado || {}, real = data.realizado || {};
 const isAdmin = esEstrategia(); // Admin o Estrategia pueden editar el ciclo/fechas
 const totalPac = CICLO_TIPOS.reduce((s, [k]) => s + (+pac[k] || 0), 0);
 const totalReal = CICLO_TIPOS.reduce((s, [k]) => s + (+real[k] || 0), 0);
 const configAdmin = `
 <div class="est-ctx">
 <h4> Configuración del ciclo <span class="hub-hint" style="display:inline;margin:0">— lo pactado con el cliente</span></h4>
 <div class="est-ctx-grid">
 <label class="select"><span>Periodo</span><input id="clPeriodo" value="${esc(data.periodo || '')}" placeholder="Septiembre 2026"></label>
 <label class="select"><span>Inicio</span><input id="clInicio" type="date" value="${esc(data.inicio || '')}"></label>
 <label class="select"><span>Fin</span><input id="clFin" type="date" value="${esc(data.fin || '')}"></label>
 </div>
 <div class="ciclo-pactado">${CICLO_TIPOS.map(([k, l]) => `
 <label class="select"><span>${l}</span><input id="cl_${k}" type="number" min="0" value="${esc(pac[k] || 0)}"></label>`).join('')}</div>
 <button class="btn btn--ghost btn--sm" id="clSave" style="margin-top:.7rem">Guardar ciclo</button>
 </div>`;
 const configLectura = `
 <div class="est-ctx">
 <h4> Ciclo <span class="hub-hint" style="display:inline;margin:0">— configurado por el admin</span></h4>
 <div class="ciclo-ro">
 <div><span>Periodo</span><b>${esc(data.periodo || '—')}</b></div>
 <div><span>Inicio</span><b>${esc(data.inicio || '—')}</b></div>
 <div><span>Fin</span><b>${esc(data.fin || '—')}</b></div>
 ${CICLO_TIPOS.map(([k, l]) => `<div><span>${l} pactados</span><b>${esc(pac[k] || 0)}</b></div>`).join('')}
 </div>
 <p class="hub-hint" style="margin-top:.5rem">Solo el administrador puede editar ciclos, fechas y cantidades.</p>
 </div>`;
 if (state._mtab !== 'ciclo') return;
 pane.innerHTML = cardsHTML + (isAdmin ? configAdmin : configLectura) + `
 <div class="ciclo-vs">
 <div class="ciclo-vs__head"><h4>Pactado vs. Realizado</h4><span class="g-card__meta">${totalReal}/${totalPac} del ciclo</span></div>
 ${CICLO_TIPOS.filter(([k]) => (+pac[k] || 0) > 0 || (+real[k] || 0) > 0).map(([k, l]) => {
 const p = +pac[k] || 0, r = +real[k] || 0, pct = p ? Math.min(100, Math.round(r / p * 100)) : (r ? 100 : 0);
 const done = p && r >= p;
 return `<div class="ciclo-row">
 <div class="ciclo-row__top"><b>${l}</b><span>${r} / ${p || '—'} ${done ? '' : ''}</span></div>
 <div class="ciclo-bar"><div class="ciclo-bar__fill ${done ? 'ciclo-bar__fill--done' : ''}" style="width:${pct}%"></div></div>
 </div>`;
 }).join('') || '<div class="hub-empty">Define lo pactado arriba para ver el avance.</div>'}
 <p class="hub-hint" style="margin-top:.6rem">El "realizado" se cuenta solo: cada pieza que llega a <b>Publicada</b> suma aquí. No se digita.</p>
 </div>${isAdmin ? `
 <div class="est-ctx" style="margin-top:1rem;border-color:rgba(249,0,0,.25)">
   <h4>🧹 Limpiar métricas viejas <span class="hub-hint" style="display:inline;margin:0">— borra ciclos anteriores a una fecha (irreversible)</span></h4>
   <div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;margin-top:.4rem">
     <label class="select" style="min-width:170px"><span>Conservar desde</span><input id="cmFecha" type="date" value="2026-09-01"></label>
     <button class="btn btn--ghost btn--sm" id="cmPrev" style="color:#c0392b">Ver qué se borraría</button>
   </div>
   <div id="cmOut" class="hub-hint" style="margin-top:.5rem"></div>
 </div>` : ''}`;
 // Limpieza de métricas viejas (admin): vista previa obligatoria antes de borrar.
 const cmPrev = $('#cmPrev');
 if (cmPrev) cmPrev.addEventListener('click', async () => {
   const cutoff = $('#cmFecha').value || '2026-09-01';
   const out = $('#cmOut'); out.textContent = 'Revisando…';
   const r = await api('/api/marca/limpiar-ciclos?marca=' + encodeURIComponent(marca) + '&cutoff=' + cutoff);
   if (!r.ok || (r.data && r.data.error)) { out.textContent = (r.data && r.data.error) || 'No se pudo'; return; }
   const d = r.data;
   if (!d.ciclos.length) { out.innerHTML = '<b>Nada que borrar</b> antes de ' + esc(cutoff) + '. Todo lo que hay es de esa fecha en adelante.'; return; }
   const lista = d.ciclos.map(c => '• ' + esc(c.name || c.id) + (c.start ? ' (' + esc(c.start) + '–' + esc(c.end || '') + ')' : '')).join('<br>');
   out.innerHTML = `Se borrarían <b>${d.ciclos.length} ciclo(s)</b>, <b>${d.publicaciones}</b> publicación(es) y <b>${d.semanas}</b> registro(s) de semanas:<br>${lista}<br><button class="btn btn--sm" id="cmGo" style="margin-top:.6rem;background:#c0392b;color:#fff;border-color:#c0392b">Sí, borrar definitivamente</button>`;
   const go = $('#cmGo'); if (go) go.addEventListener('click', async () => {
     if (!confirm('Esto BORRA para siempre esos ciclos y sus métricas de ' + marca + '. ¿Continuar?')) return;
     go.disabled = true; go.textContent = 'Borrando…';
     const rr = await api('/api/marca/limpiar-ciclos', { method: 'POST', body: { marca, cutoff, confirm: true } });
     if (!rr.ok || (rr.data && rr.data.error)) { go.disabled = false; go.textContent = 'Sí, borrar definitivamente'; alert((rr.data && rr.data.error) || 'No se pudo'); return; }
     flash('Métricas viejas eliminadas ✓'); bustCiclos(marca); marcaCiclo(marca);
   });
 });
 const clSave = $('#clSave');
 if (clSave) clSave.addEventListener('click', async () => {
 const body = { marca, periodo: $('#clPeriodo').value, inicio: $('#clInicio').value, fin: $('#clFin').value };
 CICLO_TIPOS.forEach(([k]) => body[k] = $('#cl_' + k).value);
 const { ok, data } = await api('/api/marca/ciclo', { method: 'POST', body });
 if (!ok || data.error) { alert(data.error || 'No se pudo guardar'); return; }
 bustCiclos(marca);
 if (data.avisoCliente) alert('⚠ ' + data.avisoCliente);
 else if (data.cliente) alert('Ciclo guardado y activado en el portal del cliente ✓');
 marcaCiclo(marca);
 });
}

/* --- Festivos de Colombia (se calculan para cualquier año; algunos se trasladan al lunes, otros dependen de Semana Santa) --- */
const _festCache = {};
function festivosColombia(year) {
 if (_festCache[year]) return _festCache[year];
 const pad = n => String(n).padStart(2, '0');
 const iso = (y, mo, d) => `${y}-${pad(mo)}-${pad(d)}`;
 // Ley Emiliani: si no cae lunes, se traslada al lunes siguiente.
 const aLunes = (mo, d) => { const dt = new Date(year, mo - 1, d); const dow = dt.getDay(); const add = dow === 1 ? 0 : (dow === 0 ? 1 : 8 - dow); dt.setDate(dt.getDate() + add); return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); };
 // Pascua (algoritmo de Computus) → base para los festivos móviles.
 const a = year % 19, b = Math.floor(year / 100), c = year % 100, d2 = Math.floor(b / 4), e = b % 4,
   f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d2 - g + 15) % 30,
   i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451),
   emes = Math.floor((h + l - 7 * mm + 114) / 31), edia = ((h + l - 7 * mm + 114) % 31) + 1;
 const pascua = new Date(year, emes - 1, edia);
 const masPascua = n => { const dt = new Date(pascua); dt.setDate(dt.getDate() + n); return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); };
 const H = {};
 H[iso(year, 1, 1)] = 'Año Nuevo';
 H[aLunes(1, 6)] = 'Reyes Magos';
 H[aLunes(3, 19)] = 'San José';
 H[masPascua(-3)] = 'Jueves Santo';
 H[masPascua(-2)] = 'Viernes Santo';
 H[iso(year, 5, 1)] = 'Día del Trabajo';
 H[masPascua(43)] = 'Ascensión del Señor';
 H[masPascua(64)] = 'Corpus Christi';
 H[masPascua(71)] = 'Sagrado Corazón';
 H[aLunes(6, 29)] = 'San Pedro y San Pablo';
 H[iso(year, 7, 20)] = 'Día de la Independencia';
 H[iso(year, 8, 7)] = 'Batalla de Boyacá';
 H[aLunes(8, 15)] = 'Asunción de la Virgen';
 H[aLunes(10, 12)] = 'Día de la Raza';
 H[aLunes(11, 1)] = 'Todos los Santos';
 H[aLunes(11, 11)] = 'Independencia de Cartagena';
 H[iso(year, 12, 8)] = 'Inmaculada Concepción';
 H[iso(year, 12, 25)] = 'Navidad';
 _festCache[year] = H;
 return H;
}
function festivoDe(isoDate) { const y = +isoDate.slice(0, 4); return festivosColombia(y)[isoDate] || ''; }

// La ubicación por FECHA DE ENTREGA (mientras se trabaja) y por FECHA DE PUBLICACIÓN (cuando está
// Editada/Publicada) SOLO aplica al rol de Diseñador. Los demás roles ven el calendario como antes.
function esDisenador() {
 const m = state.me || {};
 const ar = [].concat(m.areas || [], m.area || []);
 return ar.map(x => String(x).toLowerCase()).some(x => x.indexOf('dise') >= 0 || x.indexOf('creativ') >= 0);
}
function piezaLista(p) { return p && (p.etapa === 'editada' || p.etapa === 'publicada'); }
function fechaCalendario(p) {
 if (!p) return '';
 if (esDisenador()) return piezaLista(p) ? (p.fecha || p.fechaEntrega || '') : (p.fechaEntrega || p.fecha || '');
 return p.fecha || p.fechaEntrega || ''; // otros roles: como siempre (publicación primero)
}
function cuandoLbl(p) { return piezaLista(p) ? 'publica' : 'entrega'; }

/* --- Calendario de la marca (grid mensual) + Agregar creativo --- */
const TIPOS_CREATIVO = ['Post', 'Carrusel', 'Reel', 'Banner', 'Historia'];
function buildMonthGrid(piezas, refISO) {
 const [y, m] = refISO.split('-').map(Number);
 const ym = `${y}-${String(m).padStart(2, '0')}`;
 const soyDis = esDisenador(); // solo el diseñador ve la etiqueta entrega/publica
 const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
 const dias = new Date(y, m, 0).getDate();
 const porDia = {};
 piezas.forEach(p => { const f = fechaCalendario(p); if (!f) return; if (f.slice(0, 7) === ym) (porDia[f] || (porDia[f] = [])).push(p); });
 const hoyISO = new Date().toISOString().slice(0, 10);
 let celdas = '';
 DIAS_SEM.forEach(d => celdas += `<div class="cal__dow">${d}</div>`);
 for (let i = 0; i < offset; i++) celdas += '<div class="cal__cell cal__cell--empty"></div>';
 for (let d = 1; d <= dias; d++) {
 const iso = `${ym}-${String(d).padStart(2, '0')}`;
 const items = porDia[iso] || [];
 const fest = festivoDe(iso);
 celdas += `<div class="cal__cell ${iso === hoyISO ? 'cal__cell--hoy' : ''}${fest ? ' cal__cell--festivo' : ''}" data-iso="${iso}"${fest ? ` title="Festivo: ${esc(fest)}"` : ''}>
 <div class="cal__num">${d}</div>
 ${fest ? `<div class="cal__fest">🇨🇴 ${esc(fest)}</div>` : ''}
 ${items.map(p => `<div class="cal__item cal-pz${soyDis ? ' cal-pz--' + cuandoLbl(p) : ''}" draggable="true" data-id="${p.id}" title="${esc(p.idea || '')} · ${esc(p.tipo || '')} · ${esc(p.etapa || '')}${soyDis ? ' — ' + (piezaLista(p) ? 'se publica' : 'se entrega') + ' este día' : ''} (arrastra para cambiarlo)"><span class="cal__dot cal__dot--${esc(p.etapa)}"></span>${tipoIcon(p.tipo)}<span class="cal__txt"><span class="cal__pnum">${p.numero ? '#' + esc(p.numero) + ' ' : ''}</span>${esc(p.tipo || '')}</span>${soyDis ? `<span class="cal__when cal__when--${cuandoLbl(p)}" title="${piezaLista(p) ? 'Publicación' : 'Entrega'}">${piezaLista(p) ? 'P' : 'E'}</span>` : ''}</div>`).join('')}
 </div>`;
 }
 return { label: `${CAL_MESES[m - 1]} ${y}`, html: `<div class="cal">${celdas}</div>` };
}
async function marcaCalendario(marca, silent) {
 const pane = $('#marcaPane');
 // silent = refresco sin parpadeo: deja lo que hay hasta que llegue lo nuevo (p. ej. tras guardar una pieza).
 if (!silent || !pane.innerHTML.trim()) pane.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando calendario…</div>';
 const [board, histR, cicR] = await Promise.all([api('/api/piezas'), api('/api/marca/publicaciones?marca=' + encodeURIComponent(marca)), api('/api/marca/ciclo?marca=' + encodeURIComponent(marca))]);
 // Guardar el rango del ciclo activo para numerar por ciclo (no por histórico).
 if (cicR.ok) state._cicloRange = { marca, inicio: cicR.data.inicio || '', fin: cicR.data.fin || '' };
 const data = board.data; state.hubBoard = data;
 const mine = Object.values(data.columnas || {}).flat().filter(p => p.marca === marca);
 const hist = (histR.ok && histR.data.items) || [];
 hist.forEach(h => { if (!mine.some(x => x.id === h.id)) mine.push(h); });
 state.piezas = state.piezas || {}; mine.forEach(p => state.piezas[p.id] = p);
 // Número por ciclo + fecha, calculado aquí con las piezas ya cargadas de ESTA marca.
 // Es la fuente de verdad del tablero: siempre coincide con lo que se ve y no depende del servidor.
 (() => {
   const esH = t => t === 'Historia' || t === 'Historias';
   // Ordena por la MISMA fecha con la que el calendario ubica cada tarjeta (fechaCalendario:
   // entrega o publicación según el rol/etapa). Así el número coincide con la posición visual.
   const kd = x => (fechaCalendario(x) || '9999-12-31') + '|' + String(x.createdAt || '');
   const grupos = {};
   mine.forEach(x => { const g = x.cycle || ''; (grupos[g] || (grupos[g] = [])).push(x); });
   Object.keys(grupos).forEach(g => {
     const arr = grupos[g];
     const cre = arr.filter(x => !esH(x.tipo)).sort((a, b) => kd(a).localeCompare(kd(b)));
     const his = arr.filter(x => esH(x.tipo)).sort((a, b) => kd(a).localeCompare(kd(b)));
     cre.forEach((x, i) => { x.numero = String(i + 1); });
     his.forEach((x, i) => { x.numero = String(i + 1); });
   });
 })();
 const creativos = mine.filter(p => p.tipo !== 'Historia').length;
 const historias = mine.filter(p => p.tipo === 'Historia').length;
 // El calendario de la marca muestra TODO (creativos e historias). Se ubica por entrega o publicación según la etapa.
 const conFecha = mine.filter(p => fechaCalendario(p)).sort((a, b) => fechaCalendario(a).localeCompare(fechaCalendario(b)));
 const sinFecha = mine.filter(p => !fechaCalendario(p));
 if (!state.marcaCalYM) {
 const ref = (conFecha.length ? fechaCalendario(conFecha[conFecha.length - 1]) : new Date().toISOString().slice(0, 10));
 const [ry, rm] = ref.split('-'); state.marcaCalYM = { y: +ry, m: +rm };
 }
 const render = () => {
 const ym = state.marcaCalYM;
 const refISO = `${ym.y}-${String(ym.m).padStart(2, '0')}-01`;
 const cal = buildMonthGrid(conFecha, refISO);
 let html = `<div class="marca-cal-top">
 <div class="marca-cal-counts">
 <span class="mc-count"><b>${creativos}</b> creativos</span>
 <span class="mc-count mc-count--hist"><b>${historias}</b> historias</span>
 </div>
 <div class="marca-cal-actions">
 <button class="btn btn--primary btn--sm" id="addCreativo">+ Agregar creativo</button>
 <button class="btn btn--ghost btn--sm" id="addEstrategia">+ Estrategia</button>
 </div>
 </div>`;
 const _calLeg = esDisenador() ? `<div class="cal-legend"><span class="cal-legend__it"><span class="cal-legend__dot cal-legend__dot--e"></span>Entrega <em>se produce ese día</em></span><span class="cal-legend__it"><span class="cal-legend__dot cal-legend__dot--p"></span>Publica <em>sale al feed</em></span></div>` : '';
 html += `<div class="marca-cal-nav"><button class="btn btn--ghost btn--sm" id="mcPrev">Anterior</button><div class="marca-cal-month">${cal.label}</div><button class="btn btn--ghost btn--sm" id="mcNext">Siguiente</button></div>` + _calLeg + cal.html;
 if (sinFecha.length) {
 html += `<h4 class="marca-cal-sub">Sin fecha asignada</h4><div class="hub-cal">` + sinFecha.map(p => `
 <button class="hub-cal__item hub-pieza" data-id="${p.id}">
 <span class="hub-cal__tipo">${esc(p.tipo || '')}</span>
 <span class="hub-cal__idea">${esc(p.idea || '(sin título)')}</span>
 <span class="hub-cal__etapa">${esc(p.etapa || '')}</span>
 </button>`).join('') + `</div>`;
 }
 if (state._mtab !== 'calendario') return; // ya cambiaron de pestaña mientras cargaba
 pane.innerHTML = html;
 const addC = $('#addCreativo'); if (addC) addC.addEventListener('click', () => openAgregarCreativo(marca));
 const addE = $('#addEstrategia'); if (addE) addE.addEventListener('click', () => openEstrategiaModal(marca));
 const mcPrev = $('#mcPrev'); if (mcPrev) mcPrev.addEventListener('click', () => { let { y, m } = state.marcaCalYM; m--; if (m < 1) { m = 12; y--; } state.marcaCalYM = { y, m }; render(); });
 const mcNext = $('#mcNext'); if (mcNext) mcNext.addEventListener('click', () => { let { y, m } = state.marcaCalYM; m++; if (m > 12) { m = 1; y++; } state.marcaCalYM = { y, m }; render(); });
 pane.querySelectorAll('.cal-pz, .hub-pieza').forEach(el => el.addEventListener('click', () => { if (!el._drag) openPieza(el.dataset.id); }));
 // Arrastrar para cambiar la fecha (se sincroniza con el calendario general y con el portal del cliente).
 pane.querySelectorAll('.cal-pz').forEach(el => {
 el.addEventListener('dragstart', e => { el._drag = true; e.dataTransfer.setData('text/plain', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => el.classList.add('dragging'), 0); });
 el.addEventListener('dragend', () => { el.classList.remove('dragging'); setTimeout(() => el._drag = false, 60); });
 });
 pane.querySelectorAll('.cal__cell[data-iso]').forEach(cell => {
 cell.addEventListener('dragover', e => { e.preventDefault(); cell.classList.add('cal__cell--over'); });
 cell.addEventListener('dragleave', () => cell.classList.remove('cal__cell--over'));
 cell.addEventListener('drop', e => {
 e.preventDefault(); cell.classList.remove('cal__cell--over');
 const id = e.dataTransfer.getData('text/plain'), iso = cell.dataset.iso;
 if (!id || !iso) return;
 const p = state.piezas[id]; if (p && fechaCalendario(p) === iso) return;
 const card = pane.querySelector('.cal-pz[data-id="' + id + '"]');
 if (card) { card.classList.remove('dragging'); cell.appendChild(card); } // movimiento instantáneo
 // Diseñador: en progreso mueve la ENTREGA; lista mueve la PUBLICACIÓN. Otros roles: siempre publicación.
 const campo = (esDisenador() && !piezaLista(p)) ? 'fechaEntrega' : 'fecha';
 if (p) p[campo] = iso;
 // Se sincroniza en todos lados guardando en la fuente correcta según el tipo de tarjeta:
 //  · pieza del equipo → gestor/piezas (calendario general, de marca y flujo)
 //  · publicación ya publicada → db/publications (portal del cliente y métricas)
 const esPub = (p && p.historico) || String(id).indexOf('pub_') === 0;
 if (esPub) {
 api('/api/publicacion', { method: 'POST', body: { id: String(id).replace(/^pub_/, ''), date: iso } })
 .then(r => { if (!r || !r.ok) { alert('No se pudo mover la tarjeta: ' + ((r && r.data && r.data.error) || 'intenta de nuevo')); marcaCalendario(marca); } })
 .catch(() => { alert('No se pudo mover la tarjeta (revisa tu conexión).'); marcaCalendario(marca); });
 } else {
 api('/api/piezas/update', { method: 'POST', body: Object.assign({ id }, { [campo]: iso }) })
 .then(r => {
 if (!r || !r.ok) { alert('No se pudo mover la tarjeta: ' + ((r && r.data && r.data.error) || 'intenta de nuevo')); marcaCalendario(marca); return; }
 // Renumera por fecha y actualiza SOLO los números en su lugar (sin recargar → fluido).
 api('/api/marca/renumerar', { method: 'POST', body: { marca } }).then(rr => { if (rr && rr.ok && rr.data && rr.data.numeros) aplicarNumeros(pane, rr.data.numeros); }).catch(() => {});
 })
 .catch(() => { alert('No se pudo mover la tarjeta (revisa tu conexión).'); marcaCalendario(marca); });
 }
 });
 });
 };
 render();
 // Persistir en segundo plano la numeración por ciclo+fecha (el display ya quedó calculado arriba).
 api('/api/marca/renumerar', { method: 'POST', body: { marca } }).catch(() => {});
}
function openAgregarCreativo(marca, fecha) {
 // Abre el editor COMPLETO (mismo de una tarjeta), con la marca ya puesta.
 openPieza(null, { marca, fecha: fecha || null });
}

// Agregar una TARJETA DE ESTRATEGIA rápido desde el calendario (Título + Fecha + Texto con formato/fotos).
// Si no se pasa marca (calendario general), muestra un selector de marca.
async function openEstrategiaModal(marca, fecha) {
 let marcas = [];
 if (!marca) {
   if (state.gestion && state.gestion.marcas) marcas = state.gestion.marcas.map(x => x.marca);
   else { const g = await api('/api/gestion').catch(() => null); marcas = ((g && g.data && g.data.marcas) || []).map(x => x.marca); }
 }
 const html = `<div class="g-modal" id="estModal"><div class="g-modal__box glass pz-box">
   <button type="button" class="g-close" id="estX" aria-label="Cerrar">✕</button>
   <div class="pz-idea" style="font-weight:800;font-size:1.15rem;margin-bottom:.4rem">📌 Agregar estrategia</div>
   <div class="form-grid" style="margin:.6rem 0">
     ${marca ? `<input type="hidden" id="estMarca" value="${esc(marca)}">` : `<label class="select"><span>Marca</span><select id="estMarca"><option value="">Elige marca</option>${marcas.map(m => `<option>${esc(m)}</option>`).join('')}</select></label>`}
     <label class="select"><span>Título</span><input id="estTit" placeholder="Estudio de mercado, Estrategia Q4…"></label>
     <label class="select"><span>Fecha <em style="font-weight:400;color:var(--ink-40)">(día en el calendario del cliente)</em></span><input id="estFecha" type="date" value="${esc(fecha || '')}"></label>
   </div>
   <div class="pz-field"><span>Contenido</span>
     ${rteBarHTML()}
     <div id="estRte" class="rte" contenteditable="true" data-ph="Texto con formato y fotos (estudio de mercado, estrategia, notas…)"></div>
   </div>
   <label class="est-card-vis" style="margin-top:.5rem"><input type="checkbox" id="estCli" checked> Visible para el cliente <em>(aparece en su calendario)</em></label>
   <div class="g-modal__actions">
     <button class="btn btn--ghost btn--sm" id="estCancel">Cancelar</button>
     <button class="btn btn--primary btn--sm" id="estSave">Guardar estrategia</button>
   </div>
 </div></div>`;
 document.body.insertAdjacentHTML('beforeend', html);
 wireRte($('#estRte'));
 const close = () => { const m = $('#estModal'); if (m) m.remove(); };
 $('#estX').addEventListener('click', close);
 $('#estCancel').addEventListener('click', close);
 $('#estModal').addEventListener('mousedown', e => { if (e.target.id === 'estModal') e.currentTarget._bg = true; else e.currentTarget._bg = false; });
 $('#estModal').addEventListener('click', e => { if (e.target.id === 'estModal' && e.currentTarget._bg) close(); });
 $('#estSave').addEventListener('click', async () => {
   const mk = $('#estMarca').value;
   const rte = $('#estRte'); const body = (rte.innerHTML || '').trim();
   if (!mk) { alert('Elige una marca'); return; }
   if (!body || (!rte.textContent.trim() && !rte.querySelector('img'))) { flash('Escribe algo o agrega una foto'); return; }
   const btn = $('#estSave'); btn.disabled = true; btn.textContent = 'Guardando…';
   const r = await api('/api/marca/estnota', { method: 'POST', body: { marca: mk, html: body, titulo: $('#estTit').value, fecha: $('#estFecha').value, cliente: $('#estCli').checked } });
   if (!r.ok || (r.data && r.data.error)) { btn.disabled = false; btn.textContent = 'Guardar estrategia'; alert((r.data && r.data.error) || 'No se pudo guardar'); return; }
   close(); flash('Estrategia agregada ✓');
 });
}

/* --- Métricas de la marca --- */
async function marcaMetricas(marca) {
 const pane = $('#marcaPane');
 pane.innerHTML = '<div class="loading"><div class="spinner"></div>Leyendo métricas…</div>';
 const [, cicR] = await Promise.all([
 (async () => { if (!state.metricas) { const r = await api('/api/metricas'); if (r.ok) state.metricas = r.data; } })(),
 getCiclos(marca)
 ]);
 const key = normKey(marca);
 const m = (state.metricas && state.metricas.marcas || []).find(x => normKey(x.marca) === key || normKey(x.marca).includes(key) || key.includes(normKey(x.marca)));
 const idx = m ? state.metricas.marcas.indexOf(m) : -1;
 const medV = m ? m.medianaViews : 0;
 const balanceCard = cicloBalanceHTML((cicR.data && cicR.data.cycles) || []);
 const semanalCard = `<div class="est-ctx" id="wmCard"><div class="loading"><div class="spinner"></div>Cargando métricas por semana…</div></div>`;
 const pubCard = m ? `<div class="est-ctx" style="margin-top:1rem">
 <div class="m-head">
 <h4 style="margin:0"> Rendimiento del contenido <span class="hub-hint" style="display:inline;margin:0">— toca una tarjeta para ver por qué funcionó o no</span></h4>
 <div class="m-head__stats"><span><b>${m.total || 0}</b> publicaciones</span><span><b>${fmtViews(m.medianaViews)}</b> mediana de vistas</span></div>
 </div>
 <div class="m-group">
 <div class="m-group__label m-group__label--ok"><span class="m-dot"></span> Lo que más funcionó</div>
 ${(m.mejores || []).map((p, i) => metricCard(p, medV, 'top', i + 1)).join('') || '<div class="hub-empty">Aún sin datos.</div>'}
 </div>
 <div class="m-group">
 <div class="m-group__label m-group__label--no"><span class="m-dot"></span> Lo que menos funcionó</div>
 ${(m.peores || []).map((p, i) => metricCard(p, medV, 'low', i + 1)).join('') || '<div class="hub-empty">Aún sin datos.</div>'}
 </div>
 <button class="btn btn--primary btn--sm m-ia" data-i="${idx}" style="margin-top:.6rem">✨ Análisis con IA</button>
 <div class="m-ia-out" id="mia-${idx}"></div>
 </div>`
 : '<div class="est-ctx" style="margin-top:1rem"><div class="hub-empty">Aún no hay métricas de publicaciones del Portal de clientes para esta marca.</div></div>';
 const pautaCard = '<div class="est-ctx" style="margin-top:1rem"><h4>📢 Campañas de pauta <span class="hub-hint" style="display:inline;margin:0">— el resumen que ve el cliente en su pestaña Pauta</span></h4><div id="cfPauta"><div class="hub-hint">Cargando…</div></div></div>';
 if (state._mtab !== 'metricas') return;
 pane.innerHTML = balanceCard + semanalCard + pubCard + pautaCard;
 wmRender(marca);
 marcaPautaAdmin(marca);
 if (m) { const b = pane.querySelector('.m-ia'); if (b) b.addEventListener('click', (e) => analizarMarca(idx, e.target)); }
}

// Semanas de un ciclo (Sem1=d1-7, Sem2=d8-14, Sem3=d15-21, Sem4=resto) — igual que en el portal del cliente.
function wmWeeks(cyc) {
 if (!cyc || !cyc.start || !cyc.end) return [];
 const s = new Date(cyc.start + 'T00:00:00'), e = new Date(cyc.end + 'T00:00:00');
 if (isNaN(s) || isNaN(e)) return [];
 const total = Math.round((e - s) / 86400000) + 1;
 let lengths = [7, 7, 7, Math.max(7, total - 21)];
 if (total <= 28) { const base = Math.floor(total / 4), rem = total % 4; lengths = [base, base, base, base]; for (let ri = 3; ri > 3 - rem; ri--) lengths[ri]++; }
 const weeks = []; let cursor = new Date(s);
 for (let j = 0; j < 4; j++) { const wStart = new Date(cursor); let wEnd = new Date(cursor); wEnd.setDate(wEnd.getDate() + lengths[j] - 1); if (j === 3) wEnd = new Date(e); weeks.push({ num: j + 1, start: wStart, end: wEnd }); cursor = new Date(wEnd); cursor.setDate(cursor.getDate() + 1); }
 return weeks;
}
function wmISO(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function wmFecha(d) { return d.toLocaleDateString('es', { day: 'numeric', month: 'short' }); }
async function wmRender(marca) {
 const card = document.getElementById('wmCard'); if (!card) return;
 const { ok, data } = await api('/api/marca/wm?marca=' + encodeURIComponent(marca));
 if (!ok || !data.cu) { card.innerHTML = `<h4>Seguidores y visualizaciones por semana</h4><div class="md-none">Esta marca no está enlazada a un cliente del portal, o el cliente no existe. Se registra por <b>ciclo</b> y aparece en el portal del cliente.</div>`; return; }
 if (!data.cycles.length) { card.innerHTML = `<h4>Seguidores y visualizaciones por semana</h4><div class="md-none">El cliente aún no tiene <b>ciclos</b> creados. Crea el ciclo primero para registrar sus semanas.</div>`; return; }
 state._wm = data;
 const cycOpts = data.cycles.slice().reverse().map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
 const platOpts = data.plats.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
 card.innerHTML = `<h4>Seguidores y visualizaciones por semana</h4>
 <p class="hub-hint" style="margin:.1rem 0 .7rem">Elige el <b>ciclo</b> y registra cada semana (con su rango de fechas). Esto alimenta el "semana a semana" que ve el cliente.</p>
 <div class="est-ctx-grid">
 <label class="select"><span>Ciclo</span><select id="wmCyc">${cycOpts}</select></label>
 <label class="select"><span>Plataforma</span><select id="wmPlat">${platOpts}</select></label>
 </div>
 <div id="wmWeeks" style="margin-top:.8rem"></div>`;
 const draw = () => {
 const cid = $('#wmCyc').value, plat = $('#wmPlat').value;
 const cyc = data.cycles.find(c => c.id === cid); if (!cyc) return;
 const key = (data.cu + '__' + cid + '__' + plat).replace(/[.#$/\[\]]/g, '_');
 const saved = (data.weekMetrics && data.weekMetrics[key]) || {};
 const weeks = wmWeeks(cyc);
 $('#wmWeeks').innerHTML = weeks.map(w => {
   const sv = saved[w.num] || {};
   return `<div class="wm-week" data-week="${w.num}" data-date="${wmISO(w.start)}">
     <div class="wm-week__h">Semana ${w.num} <span>${wmFecha(w.start)} – ${wmFecha(w.end)}</span></div>
     <div class="wm-week__in">
       <label class="select"><span>Seguidores (total al cierre)</span><input class="wmF" type="number" min="0" value="${sv.followers != null ? sv.followers : ''}" placeholder="ej: 12500"></label>
       <label class="select"><span>Visualizaciones (total de la semana)</span><input class="wmV" type="number" min="0" value="${sv.views != null ? sv.views : ''}" placeholder="ej: 84000"></label>
       <button class="btn btn--ghost btn--sm wmSave">Guardar</button>
     </div></div>`;
 }).join('');
 $$('#wmWeeks .wmSave').forEach(btn => btn.addEventListener('click', async () => {
   const row = btn.closest('.wm-week');
   const body = { marca, cycle: cid, plat, week: row.dataset.week, weekDate: row.dataset.date, followers: row.querySelector('.wmF').value, views: row.querySelector('.wmV').value };
   btn.disabled = true; btn.textContent = 'Guardando…';
   const r = await api('/api/marca/wm', { method: 'POST', body });
   btn.disabled = false; btn.textContent = r.ok ? 'Guardado ✓' : 'Guardar';
   if (r.ok) { (data.weekMetrics[key] = data.weekMetrics[key] || {})[row.dataset.week] = { weekDate: body.weekDate, followers: +body.followers || 0, views: +body.views || 0 }; setTimeout(() => { if (btn.isConnected) btn.textContent = 'Guardar'; }, 1500); }
   else alert(r.data.error || 'No se pudo');
 }));
 };
 $('#wmCyc').addEventListener('change', draw);
 $('#wmPlat').addEventListener('change', draw);
 draw();
}

/* --- Archivos de la marca: Drive + logos + manual --- */
function hubFileRow(f) {
 const isImg = (f.mime || '').startsWith('image/');
 const kb = f.size >= 1e6 ? (f.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB';
 return `<div class="hub-file">
 ${isImg && f.data ? `<img class="hub-file__thumb" src="${f.data}" alt="">` : `<div class="hub-file__thumb hub-file__thumb--doc">DOC</div>`}
 <div class="hub-file__meta"><b>${esc(f.name)}</b><span>${kb}${f.by ? ' · ' + esc(f.by.split(' ')[0]) : ''}</span></div>
 ${f.data ? `<a class="hub-file__act" href="${f.data}" download="${esc(f.name)}" title="Descargar">↓</a>` : ''}
 <button class="hub-file__act hub-file__del" data-id="${f.id}" title="Quitar">✕</button>
 </div>`;
}
function hubFileSection(label, tipo, files, hint, accept) {
 return `<div class="hub-files">
 <div class="hub-files__head"><h4>${label}</h4>
 <label class="btn btn--ghost btn--sm hub-up"> Subir<input type="file" hidden class="hub-file-input" data-tipo="${tipo}" accept="${accept}"></label>
 </div>
 <p class="hub-hint">${esc(hint)}</p>
 ${files.length ? '<div class="hub-file-list">' + files.map(f => hubFileRow(f)).join('') + '</div>' : '<div class="hub-empty">Nada subido aún.</div>'}
 </div>`;
}
async function marcaArchivos(marca) {
 const pane = $('#marcaPane');
 pane.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando archivos…</div>';
 const { data } = await api('/api/archivos/marca?m=' + encodeURIComponent(marca));
 const isAdmin = (state.me || {}).role === 'admin';
 const logos = data.files.filter(f => f.tipo === 'logo');
 const manual = data.files.filter(f => f.tipo === 'manual');
 let html = `<div class="hub-drive">
 ${data.drive
 ? `<a class="btn btn--primary btn--sm" href="${esc(data.drive)}" target="_blank" rel="noopener"> Carpeta de Drive del cliente</a>`
 : `<span class="hub-drive__none"> Sin carpeta de Drive${isAdmin ? '' : ' — pídele el link al admin'}</span>`}
 ${isAdmin ? `<div class="hub-drive__edit">
 <input type="url" id="drvInput" placeholder="Link de la carpeta de Drive…" value="${esc(data.drive || '')}">
 <button class="btn btn--ghost btn--sm" id="drvSave">Guardar</button></div>` : ''}
 </div>`;
 html += hubFileSection('Logos', 'logo', logos, 'PNG, SVG o JPG del logo. Cualquiera del equipo puede subir.', 'image/*');
 html += hubFileSection('Manual de marca', 'manual', manual, 'El PDF del manual / identidad de marca (o imágenes).', 'application/pdf,image/*');
 if (state._mtab !== 'archivos') return;
 pane.innerHTML = html;
 const drvSave = $('#drvSave');
 if (drvSave) drvSave.addEventListener('click', async () => {
 await api('/api/archivos/drive', { method: 'POST', body: { marca, url: $('#drvInput').value.trim() } });
 marcaArchivos(marca);
 });
 pane.querySelectorAll('.hub-file-input').forEach(inp => inp.addEventListener('change', async () => {
 const file = inp.files[0]; if (!file) return;
 if (file.size > 650 * 1024) { alert('Máximo ~650KB por archivo. Comprime la imagen (o usa el link de Drive para archivos grandes).'); inp.value = ''; return; }
 const lab = inp.closest('.hub-up'); const orig = lab.innerHTML; lab.textContent = 'Subiendo…';
 try {
 const dataBase64 = await fileToBase64(file);
 const r = await api('/api/archivos/upload', { method: 'POST', body: { marca, tipo: inp.dataset.tipo, name: file.name, mime: file.type, dataBase64 } });
 if (!r.ok || r.data.ok === false) throw new Error((r.data && r.data.error) || 'No se pudo subir');
 if (inp.dataset.tipo === 'logo') { await refreshLogos(); const h = document.querySelector('.marca-uni-head'); if (h && h.firstElementChild) { h.firstElementChild.outerHTML = marcaLogoHTML(marca, 'marca-uni-logo'); bindLogoFit(document); } }
 marcaArchivos(marca);
 } catch (e) { lab.innerHTML = orig; alert(e.message || 'No se pudo subir'); }
 }));
 pane.querySelectorAll('.hub-file__del').forEach(b => b.addEventListener('click', async () => {
 if (!confirm('¿Quitar este archivo?')) return;
 await api('/api/archivos/remove', { method: 'POST', body: { marca, id: b.dataset.id } });
 marcaArchivos(marca);
 }));
}

/* --- Configuración de la marca: logo + usuarios de redes (cualquiera del equipo puede editar) --- */
// Switch para encender/apagar el portal del cliente desde el Team.
async function marcaPortalSwitch(marca) {
 const sw = $('#cfPortalSw'), msg = $('#cfPortalMsg'); if (!sw) return;
 const r = await api('/api/marca/portal?marca=' + encodeURIComponent(marca));
 if (!r.ok) { if (msg) msg.textContent = 'No se pudo leer el estado del portal.'; return; }
 if (!r.data.cu) { sw.checked = false; sw.disabled = true; if (msg) msg.textContent = 'Esta marca aún no tiene portal de cliente.'; return; }
 const pintar = activo => { sw.checked = !!activo; if (msg) { msg.innerHTML = activo ? '<b style="color:#16a34a">● Activo</b> — el cliente puede entrar a su portal.' : '<b style="color:#dc2626">● Apagado</b> — el cliente NO puede entrar.'; } };
 sw.disabled = false; pintar(r.data.activo);
 sw.addEventListener('change', async () => {
   const activo = sw.checked;
   sw.disabled = true; if (msg) msg.textContent = 'Guardando…';
   const rr = await api('/api/marca/portal', { method: 'POST', body: { marca, activo } });
   sw.disabled = false;
   if (rr.ok && !(rr.data && rr.data.error)) { pintar(activo); flash(activo ? 'Portal del cliente ENCENDIDO ✓' : 'Portal del cliente APAGADO ✓'); }
   else { sw.checked = !activo; if (msg) msg.textContent = (rr.data && rr.data.error) || 'No se pudo cambiar.'; }
 });
}
async function marcaClienteAcceso(marca, _unlocked) {
 const box = $('#cfCliente'); if (!box) return;
 const { ok, data } = await api('/api/marca/cliente?marca=' + encodeURIComponent(marca));
 // Si el servidor no respondió bien (sesión cargando, etc.) NO ofrezcas crear: podría ya tener portal.
 if (!ok) { box.innerHTML = '<div class="md-none">No se pudo leer el acceso del cliente. <a href="#" id="cfCliRetry">Reintentar</a></div>'; const rt = $('#cfCliRetry'); if (rt) rt.addEventListener('click', e => { e.preventDefault(); marcaClienteAcceso(marca, _unlocked); }); return; }
 if (!data.usuario) {
   if (!isAdmin()) { box.innerHTML = '<div class="md-none">Esta marca no está enlazada a una cuenta de cliente.</div>'; return; }
   const _slug = normStr(marca).replace(/[^a-z0-9]/g, '');
   box.innerHTML = `
   <div class="md-none" style="margin-bottom:.6rem">Esta marca aún no tiene portal de cliente. Créalo para que el cliente entre a <b>/clientes/</b>.</div>
   <div class="est-ctx-grid">
     <label class="select"><span>Usuario</span><input id="ccBUser" value="${esc(_slug)}" placeholder="usuario"></label>
     <label class="select"><span>Contraseña (mín. 6)</span><input id="ccBPass" placeholder="••••••"></label>
   </div>
   <button class="btn btn--primary btn--sm" id="ccBSave" style="margin-top:.6rem">Crear portal de cliente</button>`;
   const b = $('#ccBSave'); if (b) b.addEventListener('click', async () => {
     const usuario = ($('#ccBUser').value || '').trim(), password = ($('#ccBPass').value || '');
     if (!usuario || password.length < 6) { alert('Usuario y contraseña (mín. 6) son obligatorios.'); return; }
     b.disabled = true; b.textContent = 'Creando…';
     const r = await api('/api/admin/crear-cliente', { method: 'POST', body: { nombre: marca, usuario, password } });
     b.disabled = false; b.textContent = 'Crear portal de cliente';
     if (r.ok && !(r.data && r.data.error)) { alert('Portal creado. El cliente ya puede entrar con su usuario y contraseña.'); marcaClienteAcceso(marca, true); } else alert((r.data && r.data.error) || 'No se pudo crear');
   });
   return;
 }
 // Paso 1: botón "Cambiar contraseña". Al tocarlo pide el código antes de mostrar/cambiar nada.
 if (!_unlocked) {
   box.innerHTML = `
   <div class="cl-acc"><div class="cl-acc__row"><span>Usuario</span><b>@${esc(data.usuario)}</b></div></div>
   <button class="btn btn--ghost btn--sm" id="cfCliBtn" style="margin-top:.6rem">Cambiar contraseña</button>
   <div id="cfCliCodeWrap" hidden>
     <div class="plat-row" style="margin-top:.6rem">
       <input class="plat-row__user" id="cfCliCode" type="password" inputmode="numeric" placeholder="Código para cambiar la clave">
       <button class="btn btn--ghost btn--sm" id="cfCliUnlock">Continuar</button>
     </div>
     <div class="hub-hint" style="margin:.35rem 0 0">Lo pueden hacer el admin, Michelle y Vero.</div>
   </div>`;
   const btn = $('#cfCliBtn'); if (btn) btn.addEventListener('click', () => { const w = $('#cfCliCodeWrap'); if (w) w.hidden = false; btn.hidden = true; const ci = $('#cfCliCode'); if (ci) ci.focus(); });
   const go = () => { const c = ($('#cfCliCode').value || '').trim(); if (c !== '2020') { alert('Código incorrecto.'); return; } marcaClienteAcceso(marca, true); };
   const ub = $('#cfCliUnlock'); if (ub) ub.addEventListener('click', go);
   const ci = $('#cfCliCode'); if (ci) ci.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
   return;
 }
 // Paso 2: código correcto → ver la contraseña y cambiarla.
 const tienePass = !!data.pass;
 box.innerHTML = `
 <div class="cl-acc">
   <div class="cl-acc__row"><span>Usuario</span><b>@${esc(data.usuario)}</b></div>
   <div class="cl-acc__row"><span>Contraseña</span>${tienePass ? `<button class="cl-pass__btn" data-pass="${esc(data.pass)}" title="Ver/ocultar">••••••</button>` : '<span class="cl-pass__none">no guardada</span>'}</div>
 </div>
 ${tienePass ? '' : `<div class="cl-acc__cur"><input class="plat-row__user" id="cfCliCur" type="text" placeholder="Contraseña ACTUAL del cliente (para autorizar el cambio)"><div class="hub-hint" style="margin:.2rem 0 0">No teníamos guardada su contraseña. Escribe la <b>actual</b> una vez; después el cambio será automático.</div></div>`}
 <div class="plat-row" style="margin-top:.6rem">
   <input class="plat-row__user" id="cfCliPass" type="text" placeholder="Nueva contraseña (mín. 6)">
   <button class="btn btn--ghost btn--sm" id="cfCliSave">Cambiar contraseña</button>
 </div>`;
 const pb = box.querySelector('.cl-pass__btn'); if (pb) pb.addEventListener('click', () => { const sh = pb.dataset.shown === '1'; pb.textContent = sh ? '••••••' : pb.dataset.pass; pb.dataset.shown = sh ? '0' : '1'; });
 const save = $('#cfCliSave'); if (save) save.addEventListener('click', async () => {
   const np = ($('#cfCliPass').value || ''); if (np.length < 6) { alert('La contraseña debe tener 6 o más caracteres.'); return; }
   const curEl = $('#cfCliCur'); const curVal = curEl ? (curEl.value || '') : '';
   if (curEl && !curVal) { alert('Escribe la contraseña ACTUAL del cliente para autorizar el cambio.'); return; }
   save.disabled = true; save.textContent = 'Cambiando…';
   const r = await api('/api/marca/cliente', { method: 'POST', body: { marca, newPass: np, currentPass: curVal, code: '2020' } });
   save.disabled = false; save.textContent = 'Cambiar contraseña';
   if (r.ok && !(r.data && r.data.error)) { alert('Contraseña actualizada. El cliente ya entra con la nueva.'); marcaClienteAcceso(marca, true); } else alert((r.data && r.data.error) || 'No se pudo');
 });
}
// Campañas de pauta (equipo): agrega/edita el resumen que ve el cliente en su pestaña Pauta.
const PAUTA_TIPOS = ['Reconocimiento', 'Performance', 'Reconocimiento + Performance', 'Tráfico', 'Conversiones'];
const PAUTA_CAMPOS = [
  ['platform', 'Plataforma', 'text', 'Instagram / Meta…'], ['period', 'Período', 'text', 'Semana 1–4'],
  ['investment', 'Inversión', 'number', '0'], ['days', 'Días', 'number', '0'],
  ['reach', 'Alcance', 'number', '0'], ['impressions', 'Impresiones', 'number', '0'],
  ['frequency', 'Frecuencia', 'number', '0'], ['clicks', 'Clicks', 'number', '0'],
  ['ctr', 'CTR (%)', 'number', '0'], ['conversions', 'Conversiones', 'number', '0'],
  ['cpc', 'CPC', 'number', '0'], ['anuncios', 'Anuncios', 'number', '0'], ['alcance_pauta', 'Alcance de pauta', 'number', '0']
];
async function marcaPautaAdmin(marca) {
  const box = $('#cfPauta'); if (!box) return;
  const r = await api('/api/marca/pauta?marca=' + encodeURIComponent(marca));
  if (!r.ok) { box.innerHTML = `<div class="hub-hint">${esc((r.data && r.data.error) || 'No se pudo cargar')}</div>`; return; }
  const cu = r.data.cu, cycles = r.data.cycles || [], pauta = r.data.pauta || [];
  if (!cu) { box.innerHTML = '<div class="est-ctx-alert">Esta marca no tiene portal de cliente. Créalo en <b>Acceso del cliente</b> para poder cargar su pauta.</div>'; return; }
  const render = (editing) => {
    const e = editing || {};
    const cycOpts = ['<option value="">Ciclo</option>'].concat(cycles.map(c => `<option value="${esc(c.id)}" ${e.cycle === c.id ? 'selected' : ''}>${esc(c.name)}${c.status === 'active' ? ' · activo' : ''}</option>`)).join('');
    box.innerHTML = `
      <div class="pauta-form">
        <div class="est-ctx-grid">
          <label class="select"><span>Ciclo</span><select id="pauCycle">${cycOpts}</select></label>
          <label class="select"><span>Tipo de pauta</span><select id="pauTipo"><option value="">—</option>${PAUTA_TIPOS.map(t => `<option ${e.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          ${PAUTA_CAMPOS.map(([k, l, t, ph]) => `<label class="select"><span>${l}</span><input id="pau_${k}" type="${t}" ${t === 'number' ? 'min="0"' : ''} value="${esc(e[k] != null ? e[k] : '')}" placeholder="${ph}"></label>`).join('')}
        </div>
        <label class="select" style="margin-top:.5rem"><span>Resultados / notas <em>(lo que resume la campaña)</em></span><textarea id="pau_resultados" rows="2" placeholder="Qué se logró, aprendizajes…">${esc(e.resultados || '')}</textarea></label>
        <div style="display:flex;gap:.5rem;margin-top:.6rem">
          <button class="btn btn--primary btn--sm" id="pauSave">${editing ? 'Guardar cambios' : 'Agregar campaña'}</button>
          ${editing ? '<button class="btn btn--ghost btn--sm" id="pauCancel">Cancelar</button>' : ''}
        </div>
      </div>
      <div class="pauta-list">${pauta.length ? pauta.map(pt => {
        const cn = (cycles.find(c => c.id === pt.cycle) || {}).name || pt.cycle || '';
        return `<div class="pauta-item" data-id="${esc(pt.id)}">
          <div class="pauta-item__l"><b>${esc(pt.platform || pt.tipo || 'Pauta')}</b><span>${esc(cn)}${pt.period ? ' · ' + esc(pt.period) : ''} · inv ${esc(pt.investment || 0)} · alcance ${esc(pt.reach || pt.alcance_pauta || 0)}</span></div>
          <div class="pauta-item__a"><button class="pau-edit" data-id="${esc(pt.id)}">Editar</button><button class="pau-del" data-id="${esc(pt.id)}">Eliminar</button></div>
        </div>`;
      }).join('') : '<div class="hub-empty">Aún no hay campañas cargadas para esta marca.</div>'}</div>`;
    const save = $('#pauSave');
    save.addEventListener('click', async () => {
      const cycle = $('#pauCycle').value; if (!cycle) { alert('Selecciona un ciclo.'); return; }
      const body = { marca, id: e.id || '', cycle, tipo: $('#pauTipo').value, resultados: $('#pau_resultados').value };
      PAUTA_CAMPOS.forEach(([k]) => { body[k] = $('#pau_' + k).value; });
      save.disabled = true; save.textContent = 'Guardando…';
      const rr = await api('/api/marca/pauta', { method: 'POST', body });
      if (!rr.ok || (rr.data && rr.data.error)) { save.disabled = false; save.textContent = editing ? 'Guardar cambios' : 'Agregar campaña'; alert((rr.data && rr.data.error) || 'No se pudo'); return; }
      flash('Campaña de pauta guardada ✓'); marcaPautaAdmin(marca);
    });
    const cancel = $('#pauCancel'); if (cancel) cancel.addEventListener('click', () => marcaPautaAdmin(marca));
    box.querySelectorAll('.pau-edit').forEach(b => b.addEventListener('click', () => { const pt = pauta.find(x => x.id === b.dataset.id); if (pt) render(pt); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
    box.querySelectorAll('.pau-del').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('¿Eliminar esta campaña de pauta?')) return;
      await api('/api/marca/pauta', { method: 'POST', body: { marca, remove: b.dataset.id } });
      marcaPautaAdmin(marca);
    }));
  };
  render(null);
}
async function marcaConfig(marca) {
 const pane = $('#marcaPane');
 pane.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando configuración…</div>';
 const { data: ctx } = await api('/api/marca/contexto?marca=' + encodeURIComponent(marca));
 if (state._mtab !== 'config') return;
 pane.innerHTML = `
 ${puedeCambiarClave() ? `<div class="est-ctx" id="cfPortalBox" style="margin-top:0">
 <div class="cf-portal">
   <div><h4 style="margin:0">🔌 Portal del cliente</h4><span class="hub-hint" style="display:inline;margin:0">si lo apagas, el cliente no podrá entrar a su portal</span></div>
   <label class="sw"><input type="checkbox" id="cfPortalSw" disabled><span class="sw__sl"></span></label>
 </div>
 <div id="cfPortalMsg" class="hub-hint" style="margin-top:.45rem">Cargando…</div>
 </div>` : ''}
 <div class="est-ctx"${puedeCambiarClave() ? ' style="margin-top:1rem"' : ''}>
 <h4>Logo de la marca <span class="hub-hint" style="display:inline;margin:0">aparece en su tarjeta y en el portal del cliente</span></h4>
 <div class="cfg-logos">
   <div class="cfg-logo2">
     <div class="cfg-logo2__prev cfg-logo2__prev--light" id="cfgLogoLightPrev"><span class="gw-none">Sin logo</span></div>
     <div class="cfg-logo2__lbl">Fondo claro</div>
     <label class="hub-up cfg-logo2__up"><input type="file" id="cfgLogoLight" accept="image/*" style="display:none"><span>Subir / cambiar</span></label>
   </div>
   <div class="cfg-logo2">
     <div class="cfg-logo2__prev cfg-logo2__prev--dark" id="cfgLogoDarkPrev"><span class="gw-none">Sin logo</span></div>
     <div class="cfg-logo2__lbl">Fondo oscuro</div>
     <label class="hub-up cfg-logo2__up"><input type="file" id="cfgLogoDark" accept="image/*" style="display:none"><span>Subir / cambiar</span></label>
   </div>
 </div>
 <div class="hub-hint" style="margin:.4rem 0 .5rem">PNG/SVG/JPG. El de <b>fondo claro</b> suele ser tu logo oscuro; el de <b>fondo oscuro</b>, tu logo claro. Cualquiera del equipo puede cambiarlo; el cliente lo ve en su portal.</div>
 <button class="btn btn--primary btn--sm" id="cfgLogoSave" disabled>Guardar logos</button>
 </div>

 <div class="est-ctx" style="margin-top:1rem">
 <h4>📱 @ de las redes <span class="hub-hint" style="display:inline;margin:0">— lo que ve el cliente en su portal; enlaza a su perfil</span></h4>
 <div class="est-plats">
 <div class="plat-row"><span class="plat-row__name">Instagram</span><input class="plat-row__user" id="cfgIg" placeholder="@usuario"></div>
 <div class="plat-row"><span class="plat-row__name">TikTok</span><input class="plat-row__user" id="cfgTk" placeholder="@usuario"></div>
 </div>
 <button class="btn btn--primary btn--sm" id="cfgHdlSave" style="margin-top:.7rem">Guardar @</button>
 </div>

 <div class="est-ctx" style="margin-top:1rem">
 <h4> Usuarios de las redes (agente) <span class="hub-hint" style="display:inline;margin:0">— para la estrategia con IA; no es lo que ve el cliente</span></h4>
 <div class="est-plats">
 ${[['ig', 'Instagram'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn']].map(([k, l]) => `
 <div class="plat-row">
 <span class="plat-row__name">${l}</span>
 <input class="plat-row__user" id="cf${k}User" value="${esc(ctx[k + 'User'] || '')}" placeholder="@usuario">
 <input class="plat-row__user" id="cf${k}Link" value="${esc(ctx[k + 'Link'] || '')}" placeholder="Link del perfil (opcional)">
 <label class="np-chk"><input type="checkbox" id="cf${k}Pauta" ${ctx[k + 'Pauta'] === 'si' ? 'checked' : ''}> Con pauta</label>
 </div>`).join('')}
 </div>
 <button class="btn btn--primary btn--sm" id="cfSave" style="margin-top:.7rem">Guardar</button>
 </div>

 <div class="est-ctx" style="margin-top:1rem" id="cfPlatBox">
 <h4> Plataformas y pauta <span class="hub-hint" style="display:inline;margin:0">— define qué ve el cliente en su portal</span></h4>
 <div id="cfPlatInner"><div class="hub-hint">Cargando…</div></div>
 </div>

 ${puedeCambiarClave() ? `<div class="est-ctx" style="margin-top:1rem"><h4>🔑 Acceso del cliente <span class="hub-hint" style="display:inline;margin:0">— entra a /clientes/; el cambio de clave pide un código</span></h4><div id="cfCliente"><div class="hub-hint">Cargando…</div></div></div>` : ''}`;

 marcaPlataformas(marca);
 if (puedeCambiarClave()) { marcaClienteAcceso(marca); marcaPortalSwitch(marca); }
 // Logos claro/oscuro → db/brandCfg (lo que ve el cliente). Cualquiera del equipo.
 const setLogoPrev = (id, uri) => { const el = $('#' + id); if (el) el.innerHTML = uri ? `<img src="${uri}" alt="logo">` : '<span class="gw-none">Sin logo</span>'; };
 api('/api/marca/logo?marca=' + encodeURIComponent(marca)).then(r => {
   if (!r.ok || !document.getElementById('cfgLogoLightPrev')) return;
   setLogoPrev('cfgLogoLightPrev', r.data.logoLight || ''); setLogoPrev('cfgLogoDarkPrev', r.data.logoDark || '');
   const ig = $('#cfgIg'); if (ig) ig.value = r.data.instagram ? '@' + r.data.instagram : '';
   const tk = $('#cfgTk'); if (tk) tk.value = r.data.tiktok ? '@' + r.data.tiktok : '';
 }).catch(() => {});
 const hsb = $('#cfgHdlSave');
 if (hsb) hsb.addEventListener('click', async () => {
   hsb.disabled = true; hsb.textContent = 'Guardando…';
   const r = await api('/api/marca/logo', { method: 'POST', body: { marca, instagram: ($('#cfgIg').value || '').replace(/^@/, '').trim(), tiktok: ($('#cfgTk').value || '').replace(/^@/, '').trim() } });
   hsb.disabled = false;
   if (!r.ok || (r.data && r.data.error)) { hsb.textContent = 'Guardar @'; alert((r.data && r.data.error) || (r.data && r.data.cliente === '' ? 'Esta marca aún no tiene portal de cliente enlazado, así que el @ no se puede mostrar todavía.' : 'No se pudo guardar')); return; }
   hsb.textContent = 'Guardado ✓'; setTimeout(() => { const b = $('#cfgHdlSave'); if (b) b.textContent = 'Guardar @'; }, 1500);
   flash('@ guardado ✓ · el cliente ya lo ve');
 });
 // Se PREPARA la imagen al elegirla (preview) y se sube con el botón "Guardar logos".
 const _staged = {};
 const stageLogo = (inputId, field, prevId) => {
   const inp = $('#' + inputId); if (!inp) return;
   inp.addEventListener('change', async () => {
     const file = inp.files[0]; if (!file) return; inp.value = '';
     if (!/^image\//.test(file.type)) { alert('Debe ser una imagen.'); return; }
     try {
       const dataUri = await compressImage(file, 600, 0.85); // conserva PNG (transparencia)
       _staged[field] = dataUri; setLogoPrev(prevId, dataUri);
       const sb = $('#cfgLogoSave'); if (sb) { sb.disabled = false; sb.textContent = 'Guardar logos'; }
       flash('Listo — toca "Guardar logos"');
     } catch (e) { alert('No se pudo procesar la imagen.'); }
   });
 };
 stageLogo('cfgLogoLight', 'logoLight', 'cfgLogoLightPrev');
 stageLogo('cfgLogoDark', 'logoDark', 'cfgLogoDarkPrev');
 const lsb = $('#cfgLogoSave');
 if (lsb) lsb.addEventListener('click', async () => {
   if (!Object.keys(_staged).length) { flash('Elige un logo primero'); return; }
   lsb.disabled = true; lsb.textContent = 'Guardando…';
   const r = await api('/api/marca/logo', { method: 'POST', body: Object.assign({ marca }, _staged) });
   if (!r.ok || (r.data && r.data.error)) { lsb.disabled = false; lsb.textContent = 'Guardar logos'; alert((r.data && r.data.error) || 'No se pudo guardar'); return; }
   await refreshLogos().catch(() => {});
   const _tl = $('#topbarLogo'); if (_tl) { _tl.innerHTML = marcaLogoHTML(marca, 'tb-logo'); bindLogoFit(_tl); }
   for (const k in _staged) delete _staged[k];
   lsb.textContent = 'Guardado ✓'; setTimeout(() => { const b = $('#cfgLogoSave'); if (b) { b.textContent = 'Guardar logos'; b.disabled = true; } }, 1500);
   flash((r.data && r.data.avisoCliente) ? r.data.avisoCliente : 'Logo guardado ✓ · el cliente ya lo ve');
 });
 const save = $('#cfSave');
 if (save) save.addEventListener('click', async () => {
 save.disabled = true; save.textContent = 'Guardando…';
 await api('/api/marca/contexto', { method: 'POST', body: {
 marca,
 igUser: $('#cfigUser').value, igLink: $('#cfigLink').value, igPauta: $('#cfigPauta').checked ? 'si' : '',
 tiktokUser: $('#cftiktokUser').value, tiktokLink: $('#cftiktokLink').value, tiktokPauta: $('#cftiktokPauta').checked ? 'si' : '',
 linkedinUser: $('#cflinkedinUser').value, linkedinLink: $('#cflinkedinLink').value, linkedinPauta: $('#cflinkedinPauta').checked ? 'si' : ''
 } });
 save.disabled = false; save.textContent = 'Guardado ✓';
 setTimeout(() => { if (save) save.textContent = 'Guardar'; }, 1500);
 });
}

// Plataformas habilitadas + si lleva pauta (lo que ve el cliente en /clientes/)
async function marcaPlataformas(marca) {
 const box = $('#cfPlatInner'); if (!box) return;
 const { ok, data } = await api('/api/marca/plataformas?marca=' + encodeURIComponent(marca));
 if (!ok || !data.cu) {
 box.innerHTML = '<div class="hub-hint">Esta marca aún no tiene una cuenta de cliente vinculada. Crea el acceso del cliente abajo para poder configurar sus plataformas.</div>';
 return;
 }
 const p = data.plats || {};
 const row = (k, l) => `<label class="np-chk" style="margin-right:1rem"><input type="checkbox" id="cfPlat_${k}" ${p[k] ? 'checked' : ''}> ${l}</label>`;
 box.innerHTML = `
 <div class="hub-hint" style="margin:0 0 .5rem">El cliente solo verá métricas y contenido de las plataformas activas.</div>
 <div style="display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .2rem">
 ${row('Instagram', 'Instagram')}${row('TikTok', 'TikTok')}${row('YouTube', 'YouTube')}${row('LinkedIn', 'LinkedIn')}
 </div>
 <label class="np-chk" style="margin-top:.7rem;display:flex;align-items:center;gap:.4rem"><input type="checkbox" id="cfPautaOn" ${data.pauta ? 'checked' : ''}> <b>Esta marca lleva pauta</b> <span class="hub-hint" style="display:inline;margin:0">— muestra el bloque de pauta en su portal</span></label>
 <label class="select" style="margin-top:.8rem"><span>Carpeta de Drive del cliente <em style="font-weight:400;color:var(--ink-40)">— aparece anclada en su portal para subir archivos</em></span><input id="cfDrive" value="${esc(data.drive || '')}" placeholder="https://drive.google.com/drive/folders/…"></label>
 <button class="btn btn--primary btn--sm" id="cfPlatSave" style="margin-top:.7rem">Guardar plataformas</button>`;
 const save = $('#cfPlatSave');
 if (save) save.addEventListener('click', async () => {
 save.disabled = true; save.textContent = 'Guardando…';
 const r = await api('/api/marca/plataformas', { method: 'POST', body: {
 marca,
 Instagram: $('#cfPlat_Instagram').checked, TikTok: $('#cfPlat_TikTok').checked, YouTube: $('#cfPlat_YouTube').checked, LinkedIn: $('#cfPlat_LinkedIn').checked,
 pauta: $('#cfPautaOn').checked, drive: ($('#cfDrive') && $('#cfDrive').value) || ''
 } });
 save.disabled = false; save.textContent = (r.ok && !r.data.error) ? 'Guardado ✓' : 'Reintentar';
 setTimeout(() => { if (save) save.textContent = 'Guardar plataformas'; }, 1600);
 });
}

/* --- Estrategia de la marca: contexto + generadores (hashtags, ideas, captions) --- */
const APRENDE_KIND = { nota: ' Nota de marca', info: ' Información', insight: ' Aprendizaje', ganador: ' Ya funcionó' };
function ctxCompleto(ctx) { return !!((ctx.industria || '').trim() && (ctx.servicios || '').trim() && (ctx.tono || '').trim()); }
function ctxCardHTML(ctx) {
 const chip = (lbl, val) => val ? `<div class="ctx-chip"><span>${lbl}</span><b>${esc(val)}</b></div>` : '';
 return `<div class="est-ctx ctx-card">
   <div class="ctx-card__head"><h4> Contexto de la marca <span class="hub-hint" style="display:inline;margin:0">— base guardada; el agente ya está activo</span></h4>
   <button class="btn btn--ghost btn--sm" id="esCtxEdit">Editar</button></div>
   <div class="ctx-chips">
   ${chip('Industria', ctx.industria)}${chip('País', ctx.pais)}${chip('Tono', ctx.tono)}${chip('Clientes', ctx.tipoClientes)}${chip('Público', ctx.publico)}${chip('Comunicación', ctx.comunicacion)}
   </div>
   ${ctx.servicios ? `<div class="ctx-block"><span>Servicios / productos</span><p>${esc(ctx.servicios)}</p></div>` : ''}
   ${ctx.notas ? `<div class="ctx-block"><span>Notas / do's & don'ts</span><p>${esc(ctx.notas)}</p></div>` : ''}
 </div>`;
}
function ctxFormHTML(ctx) {
 return `<div class="est-ctx">
   <h4> Contexto de la marca <span class="hub-hint" style="display:inline;margin:0">— cada marca es un mundo; esto hace que la estrategia sea única</span></h4>
   ${!ctxCompleto(ctx) ? '<div class="est-ctx-alert"> Completa al menos <b>Industria</b>, <b>Servicios/productos</b> y <b>Tono</b>, y guarda, para activar el agente de esta marca.</div>' : ''}
   <div class="est-ctx-grid">
   <label class="select"><span>Industria / sector</span><input id="esIndustria" value="${esc(ctx.industria || '')}" placeholder="inmobiliario, café, legal…"></label>
   <label class="select"><span>País / mercado</span><input id="esPais" value="${esc(ctx.pais || '')}" placeholder="Colombia"></label>
   <label class="select"><span>Tipo de clientes</span><input id="esTipoClientes" value="${esc(ctx.tipoClientes || '')}" placeholder="a quién le vende"></label>
   <label class="select"><span>Público objetivo</span><input id="esPublico" value="${esc(ctx.publico || '')}" placeholder="edad, intereses…"></label>
   <label class="select"><span>Tono de voz</span><input id="esTono" value="${esc(ctx.tono || '')}" placeholder="cercano, premium…"></label>
   <label class="select"><span>Cómo se comunica</span><input id="esComunicacion" value="${esc(ctx.comunicacion || '')}" placeholder="directa, educativa, divertida…"></label>
   </div>
   <label class="select" style="margin-top:.6rem"><span>Servicios / productos</span><textarea id="esServicios" rows="2" placeholder="qué vende u ofrece la marca">${esc(ctx.servicios || '')}</textarea></label>
   <label class="select" style="margin-top:.6rem"><span>Notas / do's & don'ts</span><textarea id="esNotas" rows="2" placeholder="qué mencionar, qué evitar…">${esc(ctx.notas || '')}</textarea></label>
   <p class="hub-hint" style="margin:.5rem 0 0">El logo y los @ de las redes se editan en la pestaña <b>Configuración</b>.</p>
   <button class="btn btn--primary btn--sm" id="esCtxSave" style="margin-top:.6rem">Guardar contexto</button>
 </div>`;
}
function renderContexto(marca, ctx, forceEdit) {
 const box = $('#esCtxBox'); if (!box) return;
 const modoTarjeta = ctxCompleto(ctx) && !forceEdit;
 box.innerHTML = modoTarjeta ? ctxCardHTML(ctx) : ctxFormHTML(ctx);
 estAgentSet(ctxCompleto(ctx)); // el agente vive según la base guardada
 if (modoTarjeta) {
 const ed = $('#esCtxEdit'); if (ed) ed.addEventListener('click', () => renderContexto(marca, ctx, true));
 return;
 }
 const save = $('#esCtxSave');
 if (save) save.addEventListener('click', async () => {
 const nuevo = {
 industria: $('#esIndustria').value, pais: $('#esPais').value, tipoClientes: $('#esTipoClientes').value,
 publico: $('#esPublico').value, tono: $('#esTono').value, comunicacion: $('#esComunicacion').value,
 servicios: $('#esServicios').value, notas: $('#esNotas').value
 };
 save.disabled = true; save.textContent = 'Guardando…';
 await api('/api/marca/contexto', { method: 'POST', body: Object.assign({ marca }, nuevo) });
 Object.assign(ctx, nuevo); // conserva la base actualizada en memoria
 renderContexto(marca, ctx); // si quedó completo → se convierte en tarjeta + agente activo
 });
}
async function marcaEstrategia(marca) {
 const pane = $('#marcaPane');
 pane.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando estrategia…</div>';
 const [{ data: ctx }, ap, plt] = await Promise.all([
 api('/api/marca/contexto?marca=' + encodeURIComponent(marca)),
 api('/api/marca/aprendizaje?marca=' + encodeURIComponent(marca)),
 api('/api/marca/plataformas?marca=' + encodeURIComponent(marca))
 ]);
 state.aprendizaje = ap.ok ? ap.data.entries : [];
 state._estCtx = ctx; // contexto disponible para el agente aunque esté en modo tarjeta
 // El agente trabaja sobre las plataformas ACTIVAS de la marca (cada una funciona distinto).
 const platsCfg = (plt.data && plt.data.plats) || { Instagram: true };
 const platActivas = Object.keys(platsCfg).filter(k => platsCfg[k]);
 const platOpts = (platActivas.length ? platActivas : ['Instagram']).map(pl => `<option value="${esc(pl.toLowerCase())}">${esc(pl)}</option>`).join('');
 if (state._mtab !== 'estrategia') return;
 pane.innerHTML = `
 <div id="esCtxBox"></div>

 <div class="est-learn">
 <h4> Línea de aprendizaje <span class="hub-hint" style="display:inline;margin:0">— la marca aprende; esto alimenta captions e historias</span></h4>
 <div class="est-learn-add">
 <select id="apKind">${Object.keys(APRENDE_KIND).map(k => `<option value="${k}">${APRENDE_KIND[k]}</option>`).join('')}</select>
 <input id="apTexto" placeholder="Enséñale algo a la marca (un dato, una regla, algo que funcionó…)">
 <button class="btn btn--ghost btn--sm" id="apAdd">Agregar</button>
 </div>
 <div class="est-learn-search">
 <input id="apBuscar" placeholder="…o busca info por tema (ej: tasas hipotecarias 2026)">
 <button class="btn btn--ghost btn--sm" id="apBuscarBtn"> Buscar y aprender</button>
 </div>
 <div id="apList" class="est-learn-list">${renderAprende()}</div>
 </div>

 <div class="est-cards" id="estCards">
 <h4> Tarjetas de estrategia <span class="hub-hint" style="display:inline;margin:0">— texto libre con formato y fotos (moodboard, brief, notas…)</span></h4>
 <div class="est-card-new">
 <div class="est-card-meta">
 <label class="select"><span>Título</span><input id="estCardTit" placeholder="Ej: Estudio de mercado, Estrategia Q4…"></label>
 <label class="select"><span>Fecha (día en que el cliente la ve en su calendario)</span><input id="estCardFecha" type="date"></label>
 </div>
 ${rteBarHTML()}
 <div id="estCardRte" class="rte" contenteditable="true" data-ph="Pega o escribe aquí… puedes poner negrita, tamaño, color y agregar fotos."></div>
 <div class="est-card-new__acts">
 <button class="btn btn--primary btn--sm" id="estCardSave">Guardar tarjeta</button>
 <button class="btn btn--ghost btn--sm" id="estCardCancel" hidden>Cancelar edición</button>
 <label class="est-card-vis"><input type="checkbox" id="estCardCli" checked> Visible para el cliente <em>(aparece en su calendario)</em></label>
 </div>
 </div>
 <div id="estCardList" class="est-card-list"><div class="hub-hint">Cargando tarjetas…</div></div>
 </div>

 <div class="est-gen" id="esAgent">
 <h4 style="margin:0 0 .1rem"> Agente de estrategia de la marca</h4>
 <div class="est-gen-lock" id="esAgentLock"> Guarda el contexto de arriba (Industria, Servicios y Tono) para activar el agente de esta marca.</div>
 <div class="est-gen-bar">
 <input id="esTema" placeholder="Tema del contenido (ej: lanzamiento de producto)">
 <select id="esPlat" title="Cada plataforma funciona distinto; el agente se adapta a la que elijas">${platOpts}</select>
 </div>
 <p class="hub-hint" style="margin:.1rem 0 .5rem">Elige la plataforma: el agente adapta captions, historias, ideas y hashtags a cómo funciona cada una.</p>
 <div class="est-gen-btns">
 <button class="btn btn--primary btn--sm est-run" data-kind="captions"> Captions</button>
 <button class="btn btn--ghost btn--sm est-run" data-kind="historias"> Historias</button>
 <button class="btn btn--ghost btn--sm est-run" data-kind="hashtags"># Hashtags · palabras clave</button>
 <button class="btn btn--ghost btn--sm est-run" data-kind="ideas"> Ideas / estrategia</button>
 </div>
 <div id="esOut"></div>
 </div>`;
 // Contexto: si ya está completo se muestra como TARJETA (con el agente activo);
 // si no, se muestra el formulario para completarlo.
 renderContexto(marca, ctx);
 $('#apAdd').addEventListener('click', async () => {
 const texto = $('#apTexto').value.trim(); if (!texto) return;
 const { data } = await api('/api/marca/aprendizaje', { method: 'POST', body: { marca, kind: $('#apKind').value, texto } });
 if (data.ok) { state.aprendizaje.unshift(data.item); $('#apTexto').value = ''; refreshAprende(marca); }
 });
 $('#apBuscarBtn').addEventListener('click', async () => {
 const tema = $('#apBuscar').value.trim(); if (!tema) return;
 const btn = $('#apBuscarBtn'); loadingBtn(btn, 'Buscando…');
 const { data } = await api('/api/marca/aprendizaje/buscar', { method: 'POST', body: { marca, tema } });
 resetBtn(btn, ' Buscar y aprender');
 if (data.entries) { state.aprendizaje = data.entries; $('#apBuscar').value = ''; refreshAprende(marca); }
 });
 bindAprendeRemove(marca);
 pane.querySelectorAll('.est-run').forEach(b => b.addEventListener('click', () => estGenerar(marca, b.dataset.kind, b)));
 initEstCards(marca);
}
// --- Tarjetas de estrategia (texto libre con formato + fotos) ---
function initEstCards(marca) {
 const rte = $('#estCardRte'), save = $('#estCardSave'), cancel = $('#estCardCancel'), list = $('#estCardList'), cli = $('#estCardCli'), tit = $('#estCardTit'), fec = $('#estCardFecha');
 if (!rte || !save || !list) return;
 wireRte(rte);
 let editId = ''; // '' = crear nueva
 const resetForm = () => { rte.innerHTML = ''; editId = ''; if (cancel) cancel.hidden = true; if (cli) cli.checked = true; if (tit) tit.value = ''; if (fec) fec.value = ''; save.textContent = 'Guardar tarjeta'; };
 const fFecha = f => { if (!f) return ''; const p = f.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
 const cargar = async () => {
   const r = await api('/api/marca/estnota?marca=' + encodeURIComponent(marca));
   const entries = (r.ok && r.data.entries) || [];
   list.innerHTML = entries.length ? entries.map(c => `<div class="est-card" data-id="${esc(c.id)}">
     ${(c.titulo || c.fecha) ? `<div class="est-card__head">${c.titulo ? `<b>${esc(c.titulo)}</b>` : ''}${c.fecha ? `<span class="est-card__fecha">📅 ${esc(fFecha(c.fecha))}</span>` : '<span class="est-card__fecha est-card__fecha--none">Sin fecha</span>'}</div>` : ''}
     <div class="est-card__body">${c.html || ''}</div>
     <div class="est-card__acts"><span class="est-card__vis ${c.cliente ? 'on' : ''}" title="Toca para cambiar la visibilidad para el cliente">${c.cliente ? '👁 Visible para el cliente' : '🚫 Solo equipo'}</span><button type="button" class="est-card__edit" title="Editar">Editar</button><button type="button" class="est-card__del" title="Eliminar">Eliminar</button></div>
   </div>`).join('') : '<div class="hub-empty">Aún no hay tarjetas. Escribe arriba y guarda la primera.</div>';
   state._estCards = entries;
   list.querySelectorAll('.est-card__del').forEach(b => b.addEventListener('click', async () => {
     const id = b.closest('.est-card').dataset.id;
     if (!confirm('¿Eliminar esta tarjeta de estrategia?')) return;
     await api('/api/marca/estnota/remove', { method: 'POST', body: { marca, id } });
     if (editId === id) resetForm();
     cargar();
   }));
   list.querySelectorAll('.est-card__edit').forEach(b => b.addEventListener('click', () => {
     const id = b.closest('.est-card').dataset.id;
     const c = (state._estCards || []).find(x => x.id === id); if (!c) return;
     rte.innerHTML = c.html || ''; editId = id; if (cancel) cancel.hidden = false; if (cli) cli.checked = c.cliente !== false;
     if (tit) tit.value = c.titulo || ''; if (fec) fec.value = c.fecha || ''; save.textContent = 'Guardar cambios';
     rte.scrollIntoView({ behavior: 'smooth', block: 'center' }); rte.focus();
   }));
   // Toca la etiqueta de visibilidad para alternar sin abrir la tarjeta.
   list.querySelectorAll('.est-card__vis').forEach(b => b.addEventListener('click', async () => {
     const id = b.closest('.est-card').dataset.id;
     const c = (state._estCards || []).find(x => x.id === id); if (!c) return;
     await api('/api/marca/estnota', { method: 'POST', body: { marca, id, html: c.html, titulo: c.titulo || '', fecha: c.fecha || '', cliente: !c.cliente } });
     cargar();
   }));
 };
 save.addEventListener('click', async () => {
   const html = (rte.innerHTML || '').trim();
   if (!html || !rte.textContent.trim() && !rte.querySelector('img')) { flash('Escribe algo o agrega una foto'); return; }
   save.disabled = true; const prev = save.textContent; save.textContent = 'Guardando…';
   const r = await api('/api/marca/estnota', { method: 'POST', body: { marca, id: editId, html, titulo: tit ? tit.value : '', fecha: fec ? fec.value : '', cliente: cli ? cli.checked : true } });
   save.disabled = false; save.textContent = prev;
   if (!r.ok || (r.data && r.data.error)) { alert((r.data && r.data.error) || 'No se pudo guardar'); return; }
   resetForm(); flash('Tarjeta guardada ✓'); cargar();
 });
 if (cancel) cancel.addEventListener('click', resetForm);
 cargar();
}
// Habilita o bloquea el agente de estrategia (generadores) según el contexto base.
function estAgentSet(on) {
 const box = $('#esAgent'); if (!box) return;
 box.classList.toggle('est-gen--locked', !on);
 const lock = $('#esAgentLock'); if (lock) lock.style.display = on ? 'none' : '';
 box.querySelectorAll('.est-run, #esTema, #esPlat').forEach(el => { el.disabled = !on; });
}
function renderAprende() {
 if (!state.aprendizaje || !state.aprendizaje.length) return '<div class="hub-empty">Aún no aprende nada de esta marca. Agrégale info o busca por tema.</div>';
 return state.aprendizaje.map(e => `<div class="learn-item">
 <span class="learn-kind">${(APRENDE_KIND[e.kind] || e.kind).split(' ')[0]}</span>
 <span class="learn-text">${esc(e.texto)}${e.fuente ? ` <em>· ${esc(e.fuente)}</em>` : ''}</span>
 <button class="learn-del" data-id="${e.id}" title="Quitar">✕</button>
 </div>`).join('');
}
function refreshAprende(marca) { const l = $('#apList'); if (l) { l.innerHTML = renderAprende(); bindAprendeRemove(marca); } }
function bindAprendeRemove(marca) {
 $$('#apList .learn-del').forEach(b => b.addEventListener('click', async () => {
 await api('/api/marca/aprendizaje/remove', { method: 'POST', body: { marca, id: b.dataset.id } });
 state.aprendizaje = state.aprendizaje.filter(x => x.id !== b.dataset.id);
 refreshAprende(marca);
 }));
}
async function estGenerar(marca, kind, btn) {
 const tema = ($('#esTema') && $('#esTema').value.trim()) || '';
 const out = $('#esOut');
 // El contexto puede estar en el formulario (modo edición) o en la tarjeta (ya guardado).
 // Se lee del input si existe; si no, del contexto guardado en memoria.
 const saved = state._estCtx || {};
 const gv2 = (id, key) => { const el = $('#' + id); return el ? el.value.trim() : (saved[key] || ''); };
 const ctx = { industria: gv2('esIndustria', 'industria'), pais: gv2('esPais', 'pais'), tipoClientes: gv2('esTipoClientes', 'tipoClientes'), comunicacion: gv2('esComunicacion', 'comunicacion'), servicios: gv2('esServicios', 'servicios'), tono: gv2('esTono', 'tono'), publico: gv2('esPublico', 'publico'), notas: gv2('esNotas', 'notas') };
 // Cada marca es un mundo: exige el contexto mínimo antes de generar.
 if (!ctx.industria || !ctx.servicios || !ctx.tono) {
 out.innerHTML = '<div class="empty"> Primero completa el <b>contexto de la marca</b> (al menos Industria, Servicios/productos y Tono) y guárdalo. Así la estrategia sale a la medida de esta marca.</div>';
 return;
 }
 if (!tema) { out.innerHTML = '<div class="empty">Escribe el tema del contenido primero.</div>'; return; }
 const platform = ($('#esPlat') && $('#esPlat').value) || 'instagram';
 const label = btn.textContent; loadingBtn(btn, '…');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Generando…</div>';
 try {
 if (kind === 'historias') {
 const { data } = await api('/api/historias', { method: 'POST', body: { marca, tema, contexto: ctx } });
 const hs = data.historias || [];
 out.innerHTML = hs.length ? `<div class="result-card"><h3> Secuencia de historias ${sourcePill(data.source)} <span class="tag">cuenta aparte</span></h3>
 <div class="hist-seq">${hs.map(h => `<div class="hist-frame">
 <div class="hist-frame__n">${esc(h.frame || '')}</div>
 <div class="hist-frame__body"><div class="hist-frame__txt">${esc(h.texto || '')}</div>
 ${h.elemento ? `<span class="hist-el"> ${esc(h.elemento)}</span>` : ''}
 ${h.objetivo ? `<div class="note">${esc(h.objetivo)}</div>` : ''}</div>
 </div>`).join('')}</div></div>` : '<div class="empty">No se pudieron generar historias.</div>';
 } else if (kind === 'hashtags') {
 const { data } = await api('/api/hashtags', { method: 'POST', body: { topic: tema, platform, country: 'co', category: '' } });
 renderHashtags(out, data);
 } else if (kind === 'ideas') {
 const { data } = await api('/api/ideas', { method: 'POST', body: { topic: tema, platform, country: 'co', category: '', count: 5 } });
 const ideas = data.ideas || []; state._ideas = ideas;
 out.innerHTML = ideas.map((x, i) => `<div class="result-card">
 <h3>${esc(x.titulo || '')} ${sourcePill(data.source)}</h3>
 ${kv('Hook', x.hook)}${kv('Estructura', x.estructura)}${kv('Formato', x.formato)}${kv('Por qué funciona', x.por_que_funciona)}${kv('CTA', x.cta)}
 <button class="btn btn--primary btn--sm est-crear" data-idea="${i}" style="margin-top:.6rem">Aprobar → crear pieza</button>
 </div>`).join('') || '<div class="empty">No se pudo generar.</div>';
 out.querySelectorAll('.est-crear').forEach(b => b.addEventListener('click', async () => {
 const x = (state._ideas || [])[+b.dataset.idea]; if (!x) return;
 b.disabled = true; b.textContent = 'Creando…';
 const fmt = String(x.formato || '');
 const tipo = /carrusel/i.test(fmt) ? 'Carrusel' : /post/i.test(fmt) ? 'Post' : /historia/i.test(fmt) ? 'Historia' : 'Reel';
 const guion = [x.hook ? 'Hook: ' + x.hook : '', x.estructura ? 'Estructura: ' + x.estructura : '', x.cta ? 'CTA: ' + x.cta : ''].filter(Boolean).join('\n');
 const r = await api('/api/piezas/crear', { method: 'POST', body: { marca, tipo, idea: x.titulo || 'Idea', guion } });
 if (r.ok && r.data.ok) { b.textContent = '✓ Creada en el flujo'; b.classList.remove('btn--primary'); b.classList.add('btn--ghost'); }
 else { b.disabled = false; b.textContent = 'Aprobar → crear pieza'; alert((r.data && r.data.error) || 'No se pudo'); }
 }));
 } else {
 const { data } = await api('/api/captions', { method: 'POST', body: { topic: tema, platform, country: 'co', category: '', marca, contexto: ctx } });
 const caps = data.captions || [];
 out.innerHTML = caps.length ? caps.map((c, i) => `<div class="result-card">
 <h3> ${esc(c.angulo || 'Caption ' + (i + 1))} ${sourcePill(data.source)}</h3>
 <div class="caption-text" id="ecap-${i}">${esc(c.texto || '')}</div>
 <button class="btn btn--ghost btn--sm copy-btn" data-copy="ecap-${i}">Copiar</button>
 ${(c.hashtags || []).length ? `<div class="card__tags" style="margin-top:.6rem">${c.hashtags.map(h => `<span class="tag">${esc(h)}</span>`).join('')}</div>` : ''}
 </div>`).join('') : '<div class="empty">No se pudieron generar captions.</div>';
 bindCopy();
 }
 } catch (e) { out.innerHTML = '<div class="empty">Error al generar. Inténtalo de nuevo.</div>'; }
 resetBtn(btn, label);
}

/* ---------------- Panel: Métricas (Firebase real) ---------------- */
const NIVEL_INFO = {
 muy_alto: { t: 'Muy alto', c: 'st-green' }, alto: { t: 'Alto', c: 'st-green' },
 normal: { t: 'Normal', c: 'st-blue' }, bajo: { t: 'Bajo', c: 'st-red' },
 muy_bajo: { t: 'Muy bajo', c: 'st-red' }, sin_base: { t: '—', c: '' }
};
async function loadMetricas(refresh) {
 const out = $('#metricasOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Leyendo métricas reales del Portal de clientes…</div>';
 const { ok, data } = await api('/api/metricas' + (refresh ? '?refresh=1' : ''));
 if (!ok) { out.innerHTML = `<div class="empty">${esc(data.error || 'No se pudo leer Firebase')}. ${esc(data.detail || '')}</div>`; return; }
 state.metricasLoaded = true;
 state.metricas = data;
 out.innerHTML = `<div class="g-stats">
 <div class="g-stat"><b>${(data.marcas || []).length}</b><span>marcas con data</span></div>
 <div class="g-stat"><b>${data.totalPublicaciones || 0}</b><span>publicaciones</span></div>
 <div class="g-stat-note">Del <b>Portal de clientes</b> (Firebase) · toca una marca para ver su detalle</div>
 </div>
 <div class="acc">` + data.marcas.map((m, i) => `
 <div class="acc-item">
 <button class="acc-head" data-i="${i}">
 <div class="acc-head__l"><span class="acc-name">${esc(m.marca)}</span>
 <span class="acc-sub">${m.total || 0} posts · mediana ${fmtViews(m.medianaViews)} views</span></div>
 <span class="acc-chev">›</span>
 </button>
 <div class="acc-body hidden" id="accb-${i}"></div>
 </div>`).join('') + '</div>';
 $$('.acc-head').forEach(h => h.addEventListener('click', () => toggleMetrica(h.dataset.i, h)));
}
function toggleMetrica(i, head) {
 const body = $('#accb-' + i);
 const open = !body.classList.contains('hidden');
 if (open) { body.classList.add('hidden'); head.classList.remove('acc-head--open'); return; }
 const m = state.metricas.marcas[i];
 body.innerHTML = `
 <div class="kv"><b> Lo que más funcionó</b>${m.mejores.map(p => metricRow(p)).join('')}</div>
 <div class="kv"><b> Lo que menos funcionó</b>${m.peores.map(p => metricRow(p)).join('')}</div>
 <button class="btn btn--primary btn--sm m-ia" data-i="${i}">Análisis con IA</button>
 <div class="m-ia-out" id="mia-${i}"></div>`;
 body.classList.remove('hidden');
 head.classList.add('acc-head--open');
 body.querySelector('.m-ia').addEventListener('click', (e) => analizarMarca(i, e.target));
}
function metricRow(p) {
 const n = NIVEL_INFO[p.nivel] || NIVEL_INFO.sin_base;
 return `<div class="hash-item">
 <div><div class="tagname">${esc((p.desc || '').slice(0, 42))}</div><div class="note">${esc(p.type)} · ${fmtViews(p.views)} views · ${fmtViews(p.likes)} likes · eng ${p.engagement}%</div></div>
 <span class="g-status ${n.c}">${n.t}</span></div>`;
}
// Tarjeta de publicación que se abre para explicar POR QUÉ funcionó o no.
function metricPorque(p, medViews) {
 const f = medViews ? (p.views / medViews) : 0;
 const r = [];
 if (medViews) {
 if (f >= 2) r.push({ ok: 1, t: `Rindió ${f.toFixed(1)}× la mediana de vistas de la marca.` });
 else if (f >= 1.2) r.push({ ok: 1, t: `Por encima del promedio (${f.toFixed(1)}× la mediana).` });
 else if (f <= 0.6) r.push({ ok: 0, t: `Por debajo del promedio (${f.toFixed(2)}× la mediana).` });
 else r.push({ ok: null, t: `Cerca del promedio de la marca.` });
 }
 const eng = +p.engagement || 0;
 if (eng >= 4) r.push({ ok: 1, t: `Muy buen engagement (${eng}%): conectó con la audiencia.` });
 else if (eng > 0 && eng < 1) r.push({ ok: 0, t: `Engagement bajo (${eng}%): poca interacción para las vistas.` });
 if ((+p.saved || 0) > (+p.likes || 0) * 0.15 && (+p.saved || 0) > 0) r.push({ ok: 1, t: `Alto nivel de guardados: contenido de valor/referencia.` });
 if (!r.length) r.push({ ok: null, t: `Sin base suficiente para comparar todavía.` });
 return r.map(x => `<div class="m-why__row ${x.ok === 1 ? 'm-why--ok' : x.ok === 0 ? 'm-why--no' : ''}">${x.ok === 1 ? '▲' : x.ok === 0 ? '▼' : '•'} ${esc(x.t)}</div>`).join('');
}
function metricCard(p, medViews, kind, rank) {
 const f = medViews ? (p.views / medViews) : 0;
 const factorTxt = medViews ? `${f.toFixed(f >= 10 ? 0 : 1)}×` : '—';
 const stat = (lbl, val) => `<div class="m-stat"><span class="m-stat__v">${val}</span><span class="m-stat__l">${lbl}</span></div>`;
 return `<div class="m-card m-card--${kind === 'low' ? 'low' : 'top'}">
 <button class="m-card__head" onclick="toggleMetricCard(this)">
 <span class="m-rank">${rank}</span>
 <span class="m-card__ttl"><span class="m-card__desc">${esc((p.desc || '').slice(0, 52) || '(sin título)')}</span>
 <span class="m-card__meta">${esc(p.type || 'Post')}${p.platform ? ' · ' + esc(p.platform) : ''}</span></span>
 <span class="m-card__views">${fmtViews(p.views)}<small>views</small></span>
 <span class="m-card__chev" aria-hidden="true"></span>
 </button>
 <div class="m-card__body" hidden>
 <div class="m-stats">
 ${stat('vistas', fmtViews(p.views))}
 ${stat('vs. mediana', factorTxt)}
 ${stat('engagement', (p.engagement || 0) + '%')}
 ${stat('guardados', fmtViews(p.saved))}
 </div>
 <div class="m-why">${metricPorque(p, medViews)}</div>
 ${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener" class="m-card__link">Ver publicación →</a>` : ''}
 </div>
 </div>`;
}
function toggleMetricCard(head) {
 const body = head.parentElement.querySelector('.m-card__body');
 if (body) body.hidden = !body.hidden;
 head.classList.toggle('m-card__head--open', body && !body.hidden);
}
// Balance de métricas ciclo a ciclo (views totales y seguidores al cierre, con variación).
function cicloBalanceHTML(cycles) {
 const cs = (cycles || []).slice().filter(c => (c.totalViews || c.closeFollowers)).sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
 if (!cs.length) return '';
 let prevV = null, prevF = null;
 const rows = cs.map(c => {
 const dV = prevV != null ? c.totalViews - prevV : null;
 const dF = prevF != null ? c.closeFollowers - prevF : null;
 prevV = c.totalViews; prevF = c.closeFollowers;
 const delta = (d) => d == null ? '' : `<span class="m-bal__delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲ +' : '▼ '}${fmtViews(Math.abs(d))}</span>`;
 return `<tr>
 <td>${esc(c.name)}${c.activo ? ' <span class="cic-badge cic-badge--act">Activo</span>' : ''}</td>
 <td>${fmtViews(c.totalViews)} ${delta(dV)}</td>
 <td>${fmtViews(c.closeFollowers)} ${delta(dF)}</td>
 </tr>`;
 }).join('');
 return `<div class="est-ctx" style="margin-top:1rem"><h4> Balance ciclo a ciclo <span class="hub-hint" style="display:inline;margin:0">— cómo evoluciona la marca de un ciclo al siguiente</span></h4>
 <div class="m-bal-wrap"><table class="m-bal">
 <thead><tr><th>Ciclo</th><th>Visualizaciones (total)</th><th>Seguidores (cierre)</th></tr></thead>
 <tbody>${rows}</tbody></table></div></div>`;
}
async function analizarMarca(i, btn) {
 const m = state.metricas.marcas[i];
 const box = $('#mia-' + i);
 loadingBtn(btn, 'Analizando…');
 box.innerHTML = '<div class="loading"><div class="spinner"></div>Analizando rendimiento…</div>';
 const { data } = await api('/api/metricas/analisis', { method: 'POST', body: {
 marca: m.marca, medianaViews: m.medianaViews, mejores: m.mejores, peores: m.peores
 }});
 resetBtn(btn, 'Análisis con IA');
 box.innerHTML = `<div class="radar-summary" style="margin-top:.8rem">${esc(data.diagnostico || '')} ${sourcePill(data.source)}</div>
 ${listBox(' Repetir', data.que_repetir)}
 ${listBox(' Evitar', data.que_evitar)}
 ${listBox(' Acciones', data.acciones)}`;
}
function listBox(title, arr) {
 if (!(arr || []).length) return '';
 return `<div class="radar-box" style="margin-top:.6rem"><h4>${esc(title)}</h4><ul>${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
}

/* ---------------- Área: Producción ---------------- */
function areaHeader(a) {
 if (!a) return '';
 return `<div class="result-card" style="margin-bottom:1rem">
 <h3>${a.icon} ${esc(a.area)}</h3>
 <div class="kv"><b>Qué hace esta área</b><p>${esc(a.funcion)}</p></div>
 <div class="kv"><b>Tareas · ${esc(a.dias)}</b><ul class="g-col__tasks" style="margin-top:.4rem">${a.tareas.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
 </div>`;
}
async function loadProduccion() {
 const out = $('#produccionOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando producción…</div>';
 const { data } = await api('/api/gestion/produccion');
 let html = areaHeader(data.area);
 html += '<h3 class="live-h3"> Por grabar (por marca)</h3>';
 if ((data.porGrabar || []).length) {
 html += '<div class="g-grid">' + data.porGrabar.slice(0, 12).map(p => `
 <div class="g-card">
 <div class="g-card__top"><div class="g-card__name">${esc(p.marca)}</div>
 <span class="g-status st-red">${p.pendientes || 0} por grabar</span></div>
 <div class="g-chips"><span class="g-chip"> ${p.enBanco || 0} ideas en banco</span></div>
 </div>`).join('') + '</div>';
 } else html += '<div class="empty">Nada pendiente de grabar este ciclo.</div>';
 html += '<h3 class="live-h3"> Grabado (listo para Creativa)</h3>';
 if ((data.grabado || []).length) {
 html += '<div class="reddit-list">' + data.grabado.map(g => `
 <div class="reddit-item"><span class="reddit-t"><b>${esc(g.marca)}</b> · ${esc(g.tipo)}</span>
 <span class="reddit-sub">${esc(g.fecha || '')}</span></div>`).join('') + '</div>';
 } else html += '<div class="empty">Aún no hay material grabado en el pipeline.</div>';
 out.innerHTML = html;
}

/* ---------------- Área: Pauta (real, desde el portal de clientes) ---------------- */
function fmtMoney(cop, moneda, trm) {
 cop = cop || 0;
 if (moneda === 'USD') {
 const usd = cop / (trm || 4000);
 return 'US$ ' + usd.toLocaleString('en-US', { maximumFractionDigits: usd < 100 ? 1 : 0 });
 }
 return '$ ' + Math.round(cop).toLocaleString('es-CO');
}
async function loadPauta() {
 const out = $('#pautaOut');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Leyendo la pauta del Portal de clientes…</div>';
 const { ok, data } = await api('/api/pauta');
 if (!ok) { out.innerHTML = `<div class="empty">${esc(data.error || 'No se pudo leer la pauta')}</div>`; return; }
 state.pauta = data;
 renderPauta();
}
function renderPauta() {
 const data = state.pauta;
 const out = $('#pautaOut');
 const moneda = (data.cfg && data.cfg.moneda) || 'COP';
 const trm = (data.cfg && data.cfg.trm) || 4000;
 const M = c => fmtMoney(c, moneda, trm);
 if (data.error) { out.innerHTML = `<div class="empty">No se pudo conectar con la pauta del portal.<br><small>${esc(data.error)}</small></div>`; return; }

 let html = `<div class="pauta-bar">
 <div class="g-stats" style="margin:0">
 <div class="g-stat"><b>${data.marcas.length}</b><span>marcas con pauta</span></div>
 <div class="g-stat"><b>${M(data.gastoSemanaTotal)}</b><span>gasto / semana</span></div>
 <div class="g-stat"><b>${M(data.total)}</b><span>invertido total</span></div>
 </div>
 <div class="pauta-money">
 <div class="seg" id="pMoneda">
 <button class="seg__btn ${moneda === 'COP' ? 'active' : ''}" data-mon="COP">Pesos (COP)</button>
 <button class="seg__btn ${moneda === 'USD' ? 'active' : ''}" data-mon="USD">Dólares (USD)</button>
 </div>
 ${moneda === 'USD' ? `<label class="pauta-trm">TRM <input type="number" id="pTRM" min="1" value="${trm}"> COP/US$</label>` : ''}
 </div>
 </div>
 <p class="topbar__sub" style="margin:.2rem .2rem 1rem">Conectado al <b>visual de pauta del Portal de clientes</b> (Firebase). El gasto por semana se calcula con la inversión y los días de cada campaña.</p>`;

 if (!data.marcas.length) {
 html += '<div class="empty">Aún no hay campañas de pauta registradas en el portal.</div>';
 } else {
 html += '<div class="stack">' + data.marcas.map(m => `
 <div class="result-card pauta-card">
 <div class="pauta-card__l">
 <div class="g-card__name">${esc(m.marca)}</div>
 <div class="g-card__sector">${m.registros} campaña${m.registros === 1 ? '' : 's'}${m.ultimoPeriodo ? ' · ' + esc(m.ultimoPeriodo) : ''}</div>
 </div>
 <div class="pauta-card__week"><span>Gasto / semana</span><b>${M(m.gastoSemana)}</b></div>
 <div class="pauta-metrics">
 <div class="p-field"><span>Invertido</span><b>${M(m.invertido)}</b></div>
 <div class="p-field"><span>Alcance</span><b>${fmtViews(m.alcance)}</b></div>
 <div class="p-field"><span>Clicks</span><b>${fmtViews(m.clicks)}</b></div>
 <div class="p-field"><span>Anuncios</span><b>${m.anuncios || 0}</b></div>
 </div>
 </div>`).join('') + '</div>';
 }
 out.innerHTML = html;

 $$('#pMoneda .seg__btn').forEach(b => b.addEventListener('click', async () => {
 const mon = b.dataset.mon;
 state.pauta.cfg = state.pauta.cfg || {};
 state.pauta.cfg.moneda = mon;
 renderPauta();
 await api('/api/pauta/moneda', { method: 'POST', body: { moneda: mon } });
 }));
 const trmInp = $('#pTRM');
 if (trmInp) trmInp.addEventListener('change', async () => {
 state.pauta.cfg.trm = parseInt(trmInp.value, 10) || 4000;
 renderPauta();
 await api('/api/pauta/moneda', { method: 'POST', body: { moneda: 'USD', trm: state.pauta.cfg.trm } });
 });
}

/* ---------------- Mi día (inicio) ---------------- */
const FRASES = [
 'Hoy es un gran día para crear algo que valga la pena.',
 'La constancia vence al talento. Un paso más hoy.',
 'Lo que publicas hoy construye la marca de mañana.',
 'Menos ruido, más intención. A por el día.',
 'Cada pieza cuenta una historia. Haz que la tuya enganche.',
 'La calidad no es un acto, es un hábito. Hoy también.',
 'El mejor contenido nace de entender al cliente. Escucha y crea.',
 'Enfócate en lo que mueve la aguja. Prioriza y ejecuta.',
 'Las ideas se vuelven marca cuando se ejecutan. ¡Vamos!',
 'Hazlo simple, hazlo claro, hazlo memorable.'
];
// Fecha en lenguaje natural: hoy, mañana, ayer, este mié, en X días, o la fecha corta.
// Usa componentes LOCALES (sin toISOString) para no correrse un día por zona horaria.
function relFecha(iso) {
 if (!iso) return '';
 const p = String(iso).split('-'); if (p.length < 3) return iso;
 const d = new Date(+p[0], +p[1] - 1, +p[2]); if (isNaN(d)) return iso;
 const n = new Date(); const hoy = new Date(n.getFullYear(), n.getMonth(), n.getDate());
 const diff = Math.round((d - hoy) / 86400000);
 if (diff === 0) return 'hoy';
 if (diff === 1) return 'mañana';
 if (diff === -1) return 'ayer';
 const dow = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()];
 if (diff > 1 && diff <= 6) return dow;
 if (diff < -1 && diff >= -6) return 'hace ' + (-diff) + ' días';
 return d.toLocaleDateString('es', { day: 'numeric', month: 'short' });
}
// Etiqueta legible de una semana guardada. Acepta fecha (YYYY-MM-DD, nuevo) o formato viejo (2026-W37).
function semanaLabel(v) {
 const s = String(v || '');
 const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); if (!isNaN(d)) return 'Semana del ' + d.toLocaleDateString('es', { day: 'numeric', month: 'short' }); }
 return s;
}
function mdEmpty(titulo, sub) {
 return `<div class="md-empty2"><div class="md-empty2__i" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8"/></svg></div><div class="md-empty2__t">${esc(titulo)}</div><div class="md-empty2__s">${esc(sub || '')}</div></div>`;
}
function fraseDelDia() {
 const d = new Date();
 const idx = (d.getFullYear() * 366 + (d.getMonth() * 31) + d.getDate()) % FRASES.length;
 return FRASES[idx];
}
function startOfWeek(d) { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x; }
const DIAS_SEM = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
async function loadInicio(silent) {
 const out = $('#inicioOut');
 // silent = refresco sin parpadeo: deja el contenido actual hasta que llegue el nuevo.
 if (!silent || !out.innerHTML.trim()) out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando tu día…</div>';
 const [mt, bd] = await Promise.all([api('/api/team/mytasks'), api('/api/piezas')]);
 const data = mt.data || {};
 const me = data.me || {}, tasks = data.tasks || [];
 const allP = Object.values((bd.data && bd.data.columnas) || {}).flat();
 state.piezas = state.piezas || {}; allP.forEach(p => state.piezas[p.id] = p);
 const hoyISO = new Date().toISOString().slice(0, 10);
 const hoy = tasks.filter(t => t.status !== 'hecho' && (t.overdue || t.dueDate === hoyISO || !t.dueDate));
 // Próximas tareas: con fecha dentro de esta semana, después de hoy, sin terminar.
 const ws = startOfWeek(new Date());
 const finSemana = new Date(ws); finSemana.setDate(ws.getDate() + 6);
 const finISO = finSemana.toISOString().slice(0, 10);
 const proximas = tasks
 .filter(t => t.status !== 'hecho' && t.dueDate && t.dueDate > hoyISO && t.dueDate <= finISO)
 .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
 const hora = new Date().getHours();
 const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
 const frase = fraseDelDia();
 $('#viewSub').textContent = new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });

 const primer = esc((me.name || '').split(' ')[0] || 'Versus');
 const fechaLarga = new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
 const AREA_ETAPA = { estrategia: 'idea', 'producción': 'aprobada', produccion: 'aprobada', creativa: 'grabada', community: 'editada' };
 const ETAPA_ACCION = { idea: 'Por guionizar', aprobada: 'Por grabar', grabada: 'Por editar', editada: 'Por publicar' };
 const misAreas = [].concat(me.areas || [], me.area || []).map(a => String(a).toLowerCase());
 const etapasMias = [...new Set(misAreas.map(a => AREA_ETAPA[a]).filter(Boolean))];

 const taskRow = t => `<div class="md-row" data-task="${t.id}"><div class="md-row__t">${esc(t.title)}<small>${[t.categoria && t.categoria !== 'General' ? t.categoria : '', t.cliente || '', t.area || '', horaTxt(t)].filter(Boolean).join(' · ')}${t.dueDate ? ' · ' + esc(t.dueDate) : ''}</small></div><div class="md-row__r">${t.overdue ? '<span class="md-flag">atrasada</span>' : ''}${t.dueDate ? `<a class="md-gcal" href="${gcalUrl(t)}" target="_blank" rel="noopener">Calendar</a>` : ''}<button class="md-done" data-done="${t.id}">Hecho</button></div></div>`;
 const piezaRow = p => `<div class="md-row" data-pieza="${p.id}"><div class="md-row__t">${esc(p.marca)} · ${esc(p.idea || '')}<small>${ETAPA_ACCION[p.etapa] || ''}${p.fechaEntrega ? ' · entrega ' + esc(p.fechaEntrega.slice(5)) : ''}</small></div><div class="md-row__r"><span class="tag">${esc(p.tipo)}</span></div></div>`;

 const TASK_ST = { pendiente: 'Pendiente', en_curso: 'En proceso', hecho: 'Terminada' };
 const TASK_NEXT = { pendiente: 'en_curso', en_curso: 'hecho', hecho: 'pendiente' };
 const PRIO_DOT = { alta: '#F90000', media: '#f59e0b', baja: '#9aa0a6' };
 const tRow = t => `<div class="md-row md-trow" data-trow="${t.id}"><button class="md-chk" data-check="${t.id}" aria-label="Marcar como hecha" title="Marcar como hecha"></button><div class="md-row__t"><span class="md-pd" style="background:${PRIO_DOT[t.priority] || '#ccc'}"></span>${esc(t.title)}<small>${[t.categoria && t.categoria !== 'General' ? t.categoria : '', t.cliente || '', horaTxt(t)].filter(Boolean).join(' · ')}${t.dueDate ? ' · ' + relFecha(t.dueDate) : ''}${t.overdue ? ' · atrasada' : ''}${t.compartida ? ' · compartida' : ''}</small></div></div>`;
 const accionDe = p => (p.fecha && p.fecha <= hoyISO && p.etapa === 'editada') ? 'Publicar' : (ETAPA_ACCION[p.etapa] || '');
 const pRow = (p, dot) => `<div class="md-row" data-pieza="${p.id}"><div class="md-row__t"><span class="md-dotc md-dotc--${dot}"></span>${esc(p.marca)} · ${esc(p.idea || '')}<small>${p.numero ? '#' + esc(p.numero) + ' · ' : ''}${esc(p.tipo || '')}${p.fecha ? ' · publica ' + relFecha(p.fecha) : (p.fechaEntrega ? ' · entrega ' + relFecha(p.fechaEntrega) : '')}</small></div><div class="md-row__r">${accionDe(p) ? `<span class="md-act">${accionDe(p)}</span>` : ''}</div></div>`;
 const CAP = 6;
 const capBlock = (arr, rowFn, key) => `<div class="md-rows">${arr.slice(0, CAP).map(rowFn).join('')}</div>${arr.length > CAP ? `<button class="md-more" data-lista="${key}">Ver todas (${arr.length})</button>` : ''}`;

 // Contenido de hoy: piezas para actuar hoy o atrasadas, con la acción (guionizar/grabar/editar/publicar).
 const contRel = p => p.fecha || p.fechaEntrega;
 const contArr = allP
   .filter(p => p.etapa !== 'publicada' && contRel(p) && contRel(p) <= hoyISO)
   .sort((a, b) => contRel(a).localeCompare(contRel(b)))
   .map(p => ({ p, dot: (p.fecha && p.fecha < hoyISO) ? 'red' : 'amber' }));
 const contTitle = 'Contenido de hoy';
 const contRow = o => pRow(o.p, o.dot);
 state._mdTareas = hoy; state._mdSemana = proximas; state._mdCont = contArr; state._mdContRow = contRow;

 let html = `<div class="md-hero">
   <div class="md-hero__date">${esc(fechaLarga)}</div>
   <div class="md-hero__hello">${saludo}, ${primer}</div>
   <div class="md-hero__frase">${esc(frase)}</div>
   <div class="md-hero__chips"><span><b>${hoy.length}</b> hoy</span>${me.area ? `<span>${esc(me.area)}</span>` : ''}</div>
 </div>
 <div class="md-actions"><button class="btn btn--primary btn--sm" id="mdNewTask">+ Nueva tarea</button><button class="btn btn--ghost btn--sm" id="mdNewContent">+ Nuevo contenido</button></div>
 <div class="md-cards">
   <section class="md-card">
     <div class="md-card__t">Tareas de hoy${hoy.length ? `<span class="md-count">${hoy.length}</span>` : ''}</div>
     ${hoy.length ? capBlock(hoy, tRow, 'tareas') : mdEmpty('Sin tareas para hoy', 'Crea una con “+ Nueva tarea”.')}
   </section>
   <section class="md-card">
     <div class="md-card__t">Esta semana${proximas.length ? `<span class="md-count">${proximas.length}</span>` : ''}</div>
     ${proximas.length ? capBlock(proximas, tRow, 'semana') : mdEmpty('Nada programado', 'Sin tareas para el resto de la semana.')}
   </section>
 </div>`;

 out.innerHTML = html;
 bindDashRows(out);
 out.querySelectorAll('.md-more').forEach(b => b.addEventListener('click', () => {
   if (b.dataset.lista === 'tareas') openLista('Tareas de hoy', (state._mdTareas || []).map(tRow).join(''));
   else if (b.dataset.lista === 'semana') openLista('Tareas de la semana', (state._mdSemana || []).map(tRow).join(''));
   else openLista(contTitle, (state._mdCont || []).map(contRow).join(''));
 }));
 const nt = $('#mdNewTask'); if (nt) nt.onclick = openTarea;
 const nc = $('#mdNewContent'); if (nc) nc.onclick = () => openPieza(null);
}
function bindDashRows(scope) {
 scope.querySelectorAll('.md-chk').forEach(b => b.addEventListener('click', e => {
   e.stopPropagation();
   if (b._done) return; b._done = true; // evita doble click
   const id = b.dataset.check; const row = b.closest('.md-trow');
   b.classList.add('md-chk--done'); if (row) row.classList.add('md-row--doing'); // feedback inmediato
   // Sacar de los estados locales para que no reaparezca en las listas.
   ['_mdTareas', '_mdSemana'].forEach(k => { if (Array.isArray(state[k])) state[k] = state[k].filter(t => String(t.id) !== String(id)); });
   // Guardar en segundo plano — SIN recargar todo el panel (así es instantáneo).
   api('/api/team/task-status', { method: 'POST', body: { id, status: 'hecho' } }).catch(() => {});
   setTimeout(() => { if (row) row.remove(); actualizarTareasUI(); }, 300);
 }));
 scope.querySelectorAll('[data-pieza]').forEach(el => el.addEventListener('click', e => { if (e.target.closest('.md-wa')) return; openPieza(el.dataset.pieza); }));
 scope.querySelectorAll('.md-wa').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); window.open('https://wa.me/?text=' + b.dataset.wa, '_blank'); }));
 scope.querySelectorAll('.md-brow').forEach(b => b.addEventListener('click', () => { const marca = b.dataset.marca; const nav = document.querySelector('.nav__item[data-view="archivos"]'); if (nav) nav.click(); setTimeout(() => openMarca(marca, ''), 400); }));
}
// Actualiza contadores/estado vacío de las tarjetas de tareas sin recargar todo el panel.
function actualizarTareasUI() {
 document.querySelectorAll('.md-card').forEach(card => {
   const rows = card.querySelectorAll('.md-trow');
   const badge = card.querySelector('.md-count');
   const box = card.querySelector('.md-rows');
   // Solo tarjetas de tareas (tienen filas .md-trow o quedaron vacías tras marcar).
   if (!box || (card.querySelector('.md-row[data-pieza]'))) return;
   if (badge) { if (rows.length) badge.textContent = rows.length; else badge.remove(); }
   const more = card.querySelector('.md-more');
   if (more && rows.length <= 6) more.remove();
   if (!rows.length && !box.querySelector('.md-none')) box.innerHTML = '<div class="md-none">Todo al día por aquí ✓</div>';
 });
}
function openLista(title, rowsHtml) {
 const html = `<div class="g-modal" id="listaModal"><div class="g-modal__box glass" style="max-width:560px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.7rem"><h3>${esc(title)}</h3><button class="btn btn--ghost btn--sm" id="listaClose">Cerrar</button></div><div class="md-list">${rowsHtml}</div></div></div>`;
 document.body.insertAdjacentHTML('beforeend', html);
 const m = $('#listaModal'); const close = () => m.remove();
 $('#listaClose').onclick = close; m.onclick = e => { if (e.target.id === 'listaModal') close(); };
 bindDashRows(m);
}
function openTarea() {
  const people = (state.teamPeople || []); const me = state.me || {};
  const hoy = new Date().toISOString().slice(0, 10);
  const team = [{ username: me.username || '', name: 'Yo' }].concat(people.filter(p => p.username !== me.username));
  const html = `<div class="g-modal" id="tkModal"><div class="g-modal__box glass">
    <button type="button" class="g-close" id="tkX" aria-label="Cerrar">✕</button>
    <h3>Nueva tarea</h3>
    <label class="select select--grow" style="margin:.6rem 0"><span>Tarea</span><input id="tkTitle" placeholder="Enviar cuentas de cobro / Reunión con cliente"></label>
    <div class="tk-colabs"><span class="tk-colabs__h">Asignar</span><div class="tk-colabs__list">${team.map(p => `<label class="tk-chip"><input type="checkbox" class="tkColab" value="${esc(p.username)}" ${p.name === 'Yo' ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div></div>
    <div class="pz-row2" style="margin:.7rem 0">
      <label class="select"><span>Fecha</span><input id="tkDue" type="date" value="${hoy}"></label>
      <label class="select"><span>Prioridad</span><select id="tkPrio"><option value="media">Media</option><option value="alta">Alta</option><option value="baja">Baja</option></select></label>
    </div>
    <div class="g-modal__actions"><button class="btn btn--ghost btn--sm" id="tkCancel">Cancelar</button><button class="btn btn--primary btn--sm" id="tkSave">Crear tarea</button></div>
  </div></div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  let tkGuardado = false;
  const tkBody = () => {
    let sel = $$('.tkColab').filter(c => c.checked).map(c => c.value);
    if (!sel.length) sel = [me.username || ''];
    return { title: $('#tkTitle').value.trim(), assignedTo: sel[0], colaboradores: sel.slice(1), categoria: 'General', dueDate: $('#tkDue').value, horaInicio: '', horaFin: '', priority: $('#tkPrio').value };
  };
  // Al cerrar sin guardar: si ya escribiste el título, la tarea se guarda sola (no se pierde).
  const close = () => {
    const modal = $('#tkModal'); if (!modal) return;
    if (!tkGuardado) { const b = tkBody(); if (b.title) { tkGuardado = true; api('/api/team/task-crear', { method: 'POST', body: b }).then(r => { if (r.ok) loadInicio(true); }).catch(() => {}); flash('Tarea guardada ✓'); } }
    modal.remove();
  };
  $('#tkCancel').onclick = close; $('#tkX').onclick = close; $('#tkModal').onclick = e => { if (e.target.id === 'tkModal') close(); };
  $('#tkSave').onclick = () => {
    const title = $('#tkTitle').value.trim(); if (!title) { $('#tkTitle').focus(); return; }
    tkGuardado = true; // evita doble creación desde close()
    const body = tkBody();
    close(); // se cierra al instante; se crea y refresca en segundo plano
    api('/api/team/task-crear', { method: 'POST', body })
      .then(r => { if (r.ok) loadInicio(true); else alert((r.data && r.data.error) || 'No se pudo crear la tarea'); })
      .catch(() => alert('No se pudo crear la tarea (revisa tu conexión).'));
  };
}

/* ---------------- Calendario compartido ---------------- */
const CAL_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
async function loadCalendario(silent) {
 const out = $('#calendarioOut');
 if (!silent || !out.innerHTML.trim()) out.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando calendario…</div>';
 // Usa las PIEZAS reales (con id + etapa) para que cada una abra su ficha.
 const { data } = await api('/api/piezas');
 // Solo el Diseñador ve las piezas por su día de entrega; los demás, por fecha de publicación (como siempre).
 const soyDis = esDisenador();
 const fechaGen = p => soyDis ? fechaCalendario(p) : (p.fecha || '');
 // El calendario general muestra creativos (post, reel, carrusel, banner) — NO historias.
 const piezas = Object.values(data.columnas || {}).flat().filter(p => fechaGen(p) && p.tipo !== 'Historia');
 state.piezas = state.piezas || {};
 piezas.forEach(p => state.piezas[p.id] = p);
 // Mes visible: se mantiene el elegido; por defecto el mes actual (el equipo navega libremente por todo el calendario).
 if (!state.calYM) { const t = new Date(); state.calYM = { y: t.getFullYear(), m: t.getMonth() + 1 }; }
 const hoyISO = new Date().toISOString().slice(0, 10);
 const render = () => {
   const { y, m } = state.calYM;
   const ym = `${y}-${String(m).padStart(2, '0')}`;
   const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
   const dias = new Date(y, m, 0).getDate();
   const porDia = {}; let enMes = 0;
   piezas.forEach(p => { const f = fechaGen(p); if (f && f.slice(0, 7) === ym) { (porDia[f] || (porDia[f] = [])).push(p); enMes++; } });
   let celdas = '';
   DIAS_SEM.forEach(d => celdas += `<div class="cal__dow">${d}</div>`);
   for (let i = 0; i < offset; i++) celdas += '<div class="cal__cell cal__cell--empty"></div>';
   for (let d = 1; d <= dias; d++) {
     const iso = `${ym}-${String(d).padStart(2, '0')}`;
     const items = porDia[iso] || [];
     const fest = festivoDe(iso);
     celdas += `<div class="cal__cell ${iso === hoyISO ? 'cal__cell--hoy' : ''}${fest ? ' cal__cell--festivo' : ''}" data-iso="${iso}"${fest ? ` title="Festivo: ${esc(fest)}"` : ''}>
 <div class="cal__num">${d}</div>
 ${fest ? `<div class="cal__fest">🇨🇴 ${esc(fest)}</div>` : ''}
 ${items.map(p => `<div class="cal__item cal-pz${soyDis ? ' cal-pz--' + cuandoLbl(p) : ''}" draggable="true" data-id="${p.id}" title="${esc(p.marca)} · ${esc(p.tipo)} · ${esc(p.etapa)}${soyDis ? ' — ' + (piezaLista(p) ? 'se publica' : 'se entrega') + ' este día' : ''} (arrastra para cambiarlo)"><span class="cal__dot cal__dot--${esc(p.etapa)}"></span>${tipoIcon(p.tipo)}<span class="cal__txt">${esc(p.marca)}</span>${soyDis ? `<span class="cal__when cal__when--${cuandoLbl(p)}" title="${piezaLista(p) ? 'Publicación' : 'Entrega'}">${piezaLista(p) ? 'P' : 'E'}</span>` : ''}</div>`).join('')}
 </div>`;
   }
   out.innerHTML = `<div class="cal-toolbar">
   <button class="btn btn--primary btn--sm" id="calNewTask">+ Tarea</button>
   <button class="btn btn--ghost btn--sm" id="calNewContent">+ Contenido</button>
   <button class="btn btn--ghost btn--sm" id="calNewMeet">+ Reunión</button>
   <button class="btn btn--ghost btn--sm" id="calNewEst">+ Estrategia</button>
 </div>
 <div class="marca-cal-nav"><button class="btn btn--ghost btn--sm" id="calPrev">Anterior</button><div class="marca-cal-month">${esc(CAL_MESES[m - 1])} ${y}</div><button class="btn btn--ghost btn--sm" id="calNext">Siguiente</button></div>
 <p class="topbar__sub" style="margin-bottom:1rem">${enMes} pieza(s) en ${esc(CAL_MESES[m - 1])} ${y} · toca una para ver el guion y la etapa</p>
 <div class="cal">${celdas}</div>`;
   $$('.cal-pz').forEach(el => {
     el.addEventListener('click', () => { if (!el._drag) openPieza(el.dataset.id); });
     el.addEventListener('dragstart', e => { el._drag = true; e.dataTransfer.setData('text/plain', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => el.classList.add('dragging'), 0); });
     el.addEventListener('dragend', () => { el.classList.remove('dragging'); setTimeout(() => el._drag = false, 60); });
   });
   $$('#calendarioOut .cal__cell').forEach(cell => {
     if (!cell.dataset.iso) return;
     cell.addEventListener('dragover', e => { e.preventDefault(); cell.classList.add('cal__cell--over'); });
     cell.addEventListener('dragleave', () => cell.classList.remove('cal__cell--over'));
     cell.addEventListener('drop', e => {
       e.preventDefault(); cell.classList.remove('cal__cell--over');
       const id = e.dataTransfer.getData('text/plain'), iso = cell.dataset.iso;
       if (!id || !iso) return;
       const p = state.piezas[id]; if (p && fechaGen(p) === iso) return;
       const card = $('#calendarioOut .cal-pz[data-id="' + id + '"]');
       if (card) { card.classList.remove('dragging'); cell.appendChild(card); }
       // Diseñador en progreso mueve la ENTREGA; en otros casos, la PUBLICACIÓN.
       const campo = (soyDis && !piezaLista(p)) ? 'fechaEntrega' : 'fecha';
       if (p) p[campo] = iso;
       const _mk = p && p.marca;
       api('/api/piezas/update', { method: 'POST', body: Object.assign({ id }, { [campo]: iso }) })
         .then(r => {
           if (!r || !r.ok) { loadCalendario(); return; }
           if (_mk) api('/api/marca/renumerar', { method: 'POST', body: { marca: _mk } }).catch(() => {});
         })
         .catch(() => loadCalendario());
     });
   });
   const bt = $('#calNewTask'); if (bt) bt.onclick = openTarea;
   const bc = $('#calNewContent'); if (bc) bc.onclick = () => openPieza(null);
   const bm = $('#calNewMeet'); if (bm) bm.onclick = openNuevaReunion;
   const be = $('#calNewEst'); if (be) be.onclick = () => openEstrategiaModal(null);
   const pv = $('#calPrev'); if (pv) pv.onclick = () => { let { y, m } = state.calYM; m--; if (m < 1) { m = 12; y--; } state.calYM = { y, m }; render(); };
   const nx = $('#calNext'); if (nx) nx.onclick = () => { let { y, m } = state.calYM; m++; if (m > 12) { m = 1; y++; } state.calYM = { y, m }; render(); };
 };
 render();
}

/* ---------------- Tendencias: modo En vivo / Biblioteca ---------------- */
$$('#trendMode .seg__btn').forEach(b => b.addEventListener('click', () => setTrendMode(b.dataset.mode)));
['#fNiche', '#fCountry'].forEach(id => $(id).addEventListener('change', () => state.trendMode === 'live' ? loadLive() : loadTrends()));
['#fPlatform', '#fType'].forEach(id => $(id).addEventListener('change', loadTrends));
let queryTimer;
$('#fQuery').addEventListener('input', () => { clearTimeout(queryTimer); queryTimer = setTimeout(loadTrends, 250); });
$('#liveRefresh').addEventListener('click', () => loadLive(true));

function setTrendMode(mode) {
 state.trendMode = mode;
 $$('#trendMode .seg__btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
 const isLive = mode === 'live';
 $('#liveArea').classList.toggle('hidden', !isLive);
 $('#trendsGrid').classList.toggle('hidden', isLive);
 $$('[data-libonly]').forEach(el => el.classList.toggle('hidden', isLive));
 $$('[data-liveonly]').forEach(el => el.classList.toggle('hidden', !isLive));
 $('#fTopic').classList.toggle('hidden', !isLive);
 $('#fTopic').parentElement.classList.toggle('hidden', !isLive);
 if (isLive) {
 if (!$('#fTopic').value) $('#fTopic').value = 'café en grano';
 if (!$('#fCountry').value) $('#fCountry').value = 'CO';
 loadLive();
 } else {
 loadTrends();
 }
}

async function loadLive(refresh) {
 const area = $('#liveArea');
 const topic = $('#fTopic').value.trim(), country = $('#fCountry').value;
 if (!topic || !country) {
 area.innerHTML = '<div class="empty">Escribe un <b>tema</b> y elige <b>país</b> para ver el contenido en tendencia de hoy.</div>';
 return;
 }
 area.innerHTML = '<div class="loading"><div class="spinner"></div>Buscando el contenido en tendencia de hoy…</div>';
 const params = new URLSearchParams({ topic, country });
 const { data } = await api('/api/live-trends?' + params.toString());
 renderLive(area, data, topic, country);
}
$('#fTopic').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); loadLive(); } });

function fmtViews(n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n); }

function renderLive(area, d, topic, country) {
 const nicheL = topic;
 const countryL = (state.meta.countries.find(x => x.code === country) || {}).label || country;
 const when = d.updatedAt ? new Date(d.updatedAt).toLocaleString('es') : '';
 let html = `<div class="live-head">
 <div><b>${esc(nicheL)}</b> · ${esc(countryL)} <span class="live-when">· actualizado ${esc(when)}</span></div>
 </div>`;

 html += '<div class="link-row">' + (d.links || []).map(l => `
 <a class="link-btn plat-${l.platform}" href="${esc(l.url)}" target="_blank" rel="noopener">
 <b>${PLATFORM_LABEL[l.platform]}</b><span>${esc(l.label)} Comp.</span>
 </a>`).join('') + '</div>';

 html += `<div class="note-card">Estos botones abren el <b>contenido en tendencia real</b> de ${esc(nicheL)} en ${esc(countryL)},
 directo en cada plataforma. Para un análisis con IA de qué publicar, usa el <b>Radar</b>.</div>`;
 area.innerHTML = html;
}

async function loadTrends() {
 const grid = $('#trendsGrid');
 grid.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando tendencias…</div>';
 const params = new URLSearchParams();
 const map = { fNiche: 'niche', fCountry: 'country', fPlatform: 'platform', fType: 'type', fQuery: 'q' };
 for (const [id, key] of Object.entries(map)) { const v = $('#' + id).value.trim(); if (v) params.set(key, v); }
 const { data } = await api('/api/trends?' + params.toString());
 renderTrends(data.trends || []);
}

function renderTrends(list) {
 const grid = $('#trendsGrid');
 if (!list.length) { grid.innerHTML = '<div class="empty">No hay tendencias con esos filtros. Prueba con otros.</div>'; return; }
 const countryLabel = c => (state.meta.countries.find(x => x.code === c) || {}).label || c;
 const nicheLabel = n => (state.meta.niches.find(x => x.slug === n) || {}).label || n;
 grid.innerHTML = list.map(t => `
 <article class="card">
 <div class="card__top">
 <span class="card__title">${esc(t.title)}</span>
 <span class="badge-eng eng-${t.engagement}">${t.engagement}</span>
 </div>
 <div class="card__tags">
 <span class="tag tag--red">${nicheLabel(t.niche)}</span>
 <span class="tag">${countryLabel(t.country)}</span>
 <span class="tag">${t.type === 'ads' ? ' Anuncio' : ' Orgánico'}</span>
 ${t.platforms.map(p => `<span class="tag tag--platform">${PLATFORM_LABEL[p]}</span>`).join('')}
 </div>
 <div class="card__hook">“${esc(t.hook)}”</div>
 <div>
 <div class="card__label">Estructura ganadora · ${esc(t.format)}</div>
 <div class="card__struct">${esc(t.structure)}</div>
 </div>
 <div>
 <div class="card__label">Por qué funciona</div>
 <div class="card__why">${esc(t.whyItWorks)}</div>
 </div>
 <div class="card__tags">${(t.hashtags || []).map(h => `<span class="tag">${esc(h)}</span>`).join('')}</div>
 </article>
 `).join('');
}

/* ---------------- Radar de tendencias ---------------- */
$('#rGenerate').addEventListener('click', () => loadRadar(false));
$('#rRefresh').addEventListener('click', () => loadRadar(true));

async function loadRadar(refresh) {
 const out = $('#radarOut');
 const topic = $('#rTopic').value.trim();
 const country = $('#rCountry').value, category = $('#rCategory').value;
 if (!topic) { out.innerHTML = '<div class="empty">Escribe cualquier palabra o tema para analizar.</div>'; $('#rTopic').focus(); return; }
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Cruzando Google Trends y Google News… analizando…</div>';
 const params = new URLSearchParams({ topic, country });
 if (category) params.set('category', category);
 if (refresh) params.set('refresh', '1');
 const { ok, data } = await api('/api/radar?' + params.toString());
 if (!ok) { out.innerHTML = `<div class="empty">${esc(data.error || 'No se pudo generar el radar.')}</div>`; return; }
 renderRadar(out, data, topic, country);
}
// Enter en el campo dispara el análisis.
$('#rTopic').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); loadRadar(false); } });

function renderRadar(out, d, topic, country) {
 const countryL = (state.meta.countries.find(x => x.code === country) || {}).label || country;
 const catL = (( state.meta.contentCategories || []).find(c => c.slug === d.category) || {}).label;
 const when = d.updatedAt ? new Date(d.updatedAt).toLocaleString('es') : '';
 const a = d.analysis || {};
 const sig = d.signals || {};
 const mem = d.memoria || {};

 let html = `<div class="live-head"><div><b>${esc(topic)}</b> · ${esc(countryL)}${catL ? ` · <span class="tag tag--red">${esc(catL)}</span>` : ''}
 <span class="live-when">· actualizado ${esc(when)}</span></div>
 <span>${mem.corridas > 1 ? `<span class="mem-pill"> ${mem.corridas} análisis · ${mem.temasAcumulados} temas recordados</span>` : ''} ${sourcePill(a.source)}</span></div>`;

 // Resumen
 html += `<div class="radar-summary">${esc(a.resumen || '')}</div>`;

 // Acción rápida
 if (a.accion_rapida) html += `<div class="radar-action"><b> Acción para hoy</b><p>${esc(a.accion_rapida)}</p></div>`;

 // Temas en tendencia
 if ((a.temas || []).length) {
 html += '<h3 class="live-h3"> Temas en tendencia</h3><div class="radar-grid">';
 html += a.temas.map(t => `
 <div class="radar-card">
 <div class="radar-card__t">${esc(t.tema || '')}</div>
 ${t.por_que ? `<div class="kv"><b>Por qué</b><p>${esc(t.por_que)}</p></div>` : ''}
 ${t.angulo_sugerido ? `<div class="kv"><b>Ángulo sugerido</b><p>${esc(t.angulo_sugerido)}</p></div>` : ''}
 </div>`).join('');
 html += '</div>';
 }

 // Estructuras + hashtags
 if ((a.estructuras_ganadoras || []).length || (a.hashtags_sugeridos || []).length) {
 html += '<div class="radar-two">';
 if ((a.estructuras_ganadoras || []).length) {
 html += `<div class="radar-box"><h4>Estructuras que funcionan</h4><ul>${a.estructuras_ganadoras.map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>`;
 }
 if ((a.hashtags_sugeridos || []).length) {
 html += `<div class="radar-box"><h4>Hashtags sugeridos</h4><div class="card__tags">${a.hashtags_sugeridos.map(h => `<span class="tag tag--red">${esc(h)}</span>`).join('')}</div></div>`;
 }
 html += '</div>';
 }

 // Ganchos listos para usar
 if ((a.ganchos || []).length) {
 html += `<div class="radar-box" style="margin-bottom:1.2rem"><h4>Ganchos listos${catL ? ` · tono ${esc(catL)}` : ''}</h4><ul>${a.ganchos.map(g => `<li>${esc(g)}</li>`).join('')}</ul></div>`;
 }

 // Fuentes en vivo
 html += '<h3 class="live-h3"> Fuentes analizadas (links reales)</h3>';

 if ((sig.trends || []).length) {
 html += '<div class="src-label">Google Trends — búsquedas en ascenso</div><div class="hash-reco">';
 html += sig.trends.slice(0, 12).map(t => `<a class="tag tag--platform" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(t.term)}">${esc(t.term)}${t.traffic ? ' · ' + esc(t.traffic) : ''}</a>`).join('') + '</div>';
 }

 if ((sig.news || []).length) {
 html += '<div class="src-label">Google News — contenido reciente publicado</div><div class="reddit-list">';
 html += sig.news.slice(0, 8).map(r => `
 <a class="reddit-item" href="${esc(r.url)}" target="_blank" rel="noopener">
 <span class="reddit-t">${esc(r.title)}</span>
 <span class="reddit-sub">${esc(r.source || '')}</span>
 </a>`).join('') + '</div>';
 }

 // Feeds en vivo de las plataformas (sin API, links directos)
 html += '<div class="src-label">Ver este tema en vivo en cada plataforma</div><div class="link-row">';
 html += (d.links || []).map(l => `
 <a class="link-btn plat-${l.platform}" href="${esc(l.url)}" target="_blank" rel="noopener">
 <b>${PLATFORM_LABEL[l.platform]}</b><span>${esc(l.label)} Comp.</span></a>`).join('') + '</div>';

 if (!d.aiEnabled) {
 html += `<div class="note-card">Estás en <b>modo demo</b>: las fuentes son reales, pero el análisis es una síntesis simple.
 Agrega <code>ANTHROPIC_API_KEY</code> en <code>.env</code> para que la IA cruce las señales, filtre el ruido y escriba en el tono elegido.</div>`;
 }

 out.innerHTML = html;
}

/* ---------------- Ideas ---------------- */
$('#iGenerate').addEventListener('click', async () => {
 const out = $('#ideasOut');
 const btn = $('#iGenerate');
 const topic = $('#iTopic').value.trim();
 if (!topic) { out.innerHTML = '<div class="empty">Escribe cualquier palabra o tema primero.</div>'; $('#iTopic').focus(); return; }
 loadingBtn(btn, 'Generando…');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Leyendo tendencias y creando ideas…</div>';
 const { data } = await api('/api/ideas', { method: 'POST', body: {
 topic, platform: $('#iPlatform').value, country: $('#iCountry').value,
 category: $('#iCategory').value, count: $('#iCount').value
 }});
 resetBtn(btn, 'Generar ideas');
 const ideas = data.ideas || [];
 if (!ideas.length) { out.innerHTML = '<div class="empty">No se pudieron generar ideas. Inténtalo de nuevo.</div>'; return; }
 out.innerHTML = trendHeader(data) + ideas.map((it, i) => `
 <div class="result-card">
 <h3> ${esc(it.titulo || 'Idea ' + (i + 1))} ${sourcePill(data.source)}</h3>
 ${it.tendencia_usada ? `<div class="kv"><b>Tendencia aprovechada</b><p>${esc(it.tendencia_usada)}</p></div>` : ''}
 ${kv('Hook', it.hook)}
 ${kv('Estructura', it.estructura)}
 ${kv('Formato', it.formato)}
 ${kv('Por qué funciona', it.por_que_funciona)}
 ${kv('CTA', it.cta)}
 </div>
 `).join('');
});

/* ---------------- Contexto de marca (captions independientes por cliente) ---------------- */
function initCaptionContext() {
 const sel = $('#cMarca'); if (!sel || sel.dataset.bound) return; sel.dataset.bound = '1';
 sel.addEventListener('change', async () => {
 const marca = sel.value;
 const tag = $('#cCtxTag');
 if (!marca) { $('#cxTono').value = $('#cxPublico').value = $('#cxNotas').value = ''; tag.textContent = ''; return; }
 const { data } = await api('/api/marca/contexto?marca=' + encodeURIComponent(marca));
 $('#cxTono').value = data.tono || ''; $('#cxPublico').value = data.publico || ''; $('#cxNotas').value = data.notas || '';
 tag.textContent = (data.tono || data.publico || data.notas) ? '· cargado' : '· sin definir';
 if (data.tono || data.publico || data.notas) $('#cCtxBox').open = true;
 });
 $('#cxSave').addEventListener('click', async (e) => {
 e.preventDefault();
 const marca = sel.value;
 if (!marca) { alert('Elige una marca primero.'); return; }
 await api('/api/marca/contexto', { method: 'POST', body: { marca, tono: $('#cxTono').value, publico: $('#cxPublico').value, notas: $('#cxNotas').value } });
 $('#cCtxTag').textContent = '· guardado ✓';
 });
}

/* ---------------- Captions ---------------- */
$('#cGenerate').addEventListener('click', async () => {
 const out = $('#captionsOut');
 const btn = $('#cGenerate');
 const topic = $('#cTopic').value.trim();
 if (!topic) { out.innerHTML = '<div class="empty">Escribe el tema del contenido primero.</div>'; return; }
 loadingBtn(btn, 'Generando…');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Leyendo tendencias del tema y escribiendo captions…</div>';
 const { data } = await api('/api/captions', { method: 'POST', body: {
 topic, platform: $('#cPlatform').value, country: $('#cCountry').value,
 category: $('#cCategory').value, objetivo: $('#cObjetivo').value,
 creativo: $('#cCreativo').value.trim(), cta: $('#cCta').value.trim(),
 marca: $('#cMarca').value,
 contexto: { tono: $('#cxTono').value.trim(), publico: $('#cxPublico').value.trim(), notas: $('#cxNotas').value.trim() }
 }});
 resetBtn(btn, 'Generar captions');
 const caps = data.captions || [];
 if (!caps.length) { out.innerHTML = '<div class="empty">No se pudieron generar captions.</div>'; return; }

 // Ficha estratégica de la plataforma.
 let head = '';
 const e = data.estrategia;
 if (e) {
 head += `<div class="result-card" style="margin-bottom:1rem">
 <h3> Estrategia aplicada · ${esc(e.plataforma)}
 ${data.categoria ? `<span class="tag tag--red">${esc(data.categoria)}</span>` : ''}
 ${data.objetivo ? `<span class="tag">${esc(data.objetivo)}</span>` : ''}</h3>
 ${kv('Corte visible', e.corte)}
 ${kv('Cómo se gana aquí', e.como_se_gana)}
 ${kv('Longitud objetivo', e.largo)}
 </div>`;
 }
 head += trendHeader(data);

 out.innerHTML = head + caps.map((c, i) => `
 <div class="result-card">
 <h3> ${esc(c.angulo || 'Caption ' + (i + 1))} ${sourcePill(data.source)} ${c.longitud ? `<span class="tag">${esc(c.longitud)}</span>` : ''}</h3>
 ${c.primera_linea ? `<div class="kv"><b>Primera línea (lo único garantizado que se lee)</b><p style="font-weight:600">${esc(c.primera_linea)}</p></div>` : ''}
 <div class="caption-text" id="cap-${i}">${esc(c.texto || '')}</div>
 <button class="btn btn--ghost btn--sm copy-btn" data-copy="cap-${i}">Copiar caption</button>
 ${(c.hashtags || []).length ? `<div class="card__tags" style="margin-top:.7rem">${c.hashtags.map(h => `<span class="tag">${esc(h)}</span>`).join('')}</div>` : ''}
 ${c.que_aporta ? `<div class="kv"><b>Qué le suma al creativo</b><p>${esc(c.que_aporta)}</p></div>` : ''}
 ${c.por_que_funciona ? `<div class="kv"><b>Por qué funciona</b><p>${esc(c.por_que_funciona)}</p></div>` : ''}
 ${c.tendencia_usada ? `<div class="kv"><b>Tendencia aprovechada</b><p>${esc(c.tendencia_usada)}</p></div>` : ''}
 </div>
 `).join('');
 bindCopy();
});

/* ---------------- Hashtags ---------------- */
$('#hGenerate').addEventListener('click', async () => {
 const out = $('#hashtagsOut');
 const btn = $('#hGenerate');
 const topic = $('#hTopic').value.trim();
 if (!topic) { out.innerHTML = '<div class="empty">Escribe un tema primero.</div>'; return; }
 loadingBtn(btn, 'Analizando…');
 out.innerHTML = '<div class="loading"><div class="spinner"></div>Leyendo tendencias y analizando hashtags…</div>';
 const { data } = await api('/api/hashtags', { method: 'POST', body: {
 topic, platform: $('#hPlatform').value, country: $('#hCountry').value, category: $('#hCategory').value
 }});
 resetBtn(btn, 'Analizar hashtags');
 renderHashtags(out, data);
});

function renderHashtags(out, data) {
 if (!data || !data.grupos) { out.innerHTML = '<div class="empty">No se pudo analizar. Inténtalo de nuevo.</div>'; return; }
 const g = data.grupos;
 const col = (title, items) => `
 <div class="hash-col">
 <h4>${title}</h4>
 ${(items || []).map(it => `
 <div class="hash-item">
 <div><div class="tagname">${esc(it.tag)}</div><div class="note">${esc(it.nota || '')}</div></div>
 <span class="badge-eng eng-${alcanceClass(it.alcance)}">${esc(it.alcance || '')}</span>
 </div>`).join('')}
 </div>`;
 const reco = (data.recomendado || []).join(' ');
 out.innerHTML = trendHeader(data) + `
 <div class="result-card">
 <h3>#⃣ Estrategia ${sourcePill(data.source)} ${data.categoria ? `<span class="tag tag--red">${esc(data.categoria)}</span>` : ''}</h3>
 <div class="hash-strategy">${esc(data.estrategia || '')}</div>
 <div class="hash-groups">
 ${col('Amplios', g.amplios)}
 ${col('De nicho', g.nicho)}
 ${col('Long-tail', g.longtail)}
 ${(g.momento || []).length ? col(' De momento', g.momento) : ''}
 </div>
 <div class="kv"><b>Set recomendado para copiar</b>
 <div class="caption-text" id="reco-set">${esc(reco)}</div>
 <button class="btn btn--ghost btn--sm copy-btn" data-copy="reco-set">Copiar set</button>
 </div>
 </div>`;
 bindCopy();
}
function alcanceClass(a) { return a === 'alto' ? 'explosivo' : a === 'medio' ? 'alto' : 'medio'; }

/* ---------------- Helpers UI ---------------- */
// Encabezado con las tendencias en vivo que alimentaron el resultado.
function trendHeader(data) {
 if (!(data.tendencias || []).length) return '';
 return `<div class="result-card" style="margin-bottom:1rem">
 <h3> Tendencias usadas ${data.categoria ? `<span class="tag tag--red">${esc(data.categoria)}</span>` : ''}</h3>
 <div class="reddit-list">${data.tendencias.map(t => `
 <a class="reddit-item" href="${esc(t.url)}" target="_blank" rel="noopener">
 <span class="reddit-t">${esc(t.title)}</span>
 <span class="reddit-sub">${esc(t.source || '')}</span></a>`).join('')}</div></div>`;
}
function kv(label, val) { return val ? `<div class="kv"><b>${esc(label)}</b><p>${esc(val)}</p></div>` : ''; }
function sourcePill(src) {
 return src === 'ia'
 ? '<span class="source-pill source-ia">IA</span>'
 : '<span class="source-pill source-demo">demo</span>';
}
function bindCopy() {
 $$('.copy-btn').forEach(b => b.addEventListener('click', () => {
 const text = $('#' + b.dataset.copy).innerText;
 navigator.clipboard.writeText(text).then(() => {
 const prev = b.textContent; b.textContent = '¡Copiado!';
 setTimeout(() => b.textContent = prev, 1200);
 });
 }));
}
function loadingBtn(btn, txt) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = txt; }
function resetBtn(btn, txt) { btn.disabled = false; btn.textContent = txt; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function show(sel) { $(sel).classList.remove('hidden'); }
function hide(sel) { $(sel).classList.add('hidden'); }

/* ---------------- Init ---------------- */
checkSession();
