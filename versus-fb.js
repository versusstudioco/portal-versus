/* ============================================================
   VERSUS · Gestor — capa de datos sobre Firebase (sin servidor)
   Reemplaza al backend Node: el frontend llama api('/api/...') y
   aquí lo resolvemos leyendo/escribiendo TU Firebase por REST.
   - Datos del gestor: vsportal/gestor/*  (NO toca db ni creds)
   - Lee métricas/pauta/logos de: vsportal/{publications,pauta,brandCfg}
   ============================================================ */
(function () {
  const RTDB = 'https://versus-portal-default-rtdb.firebaseio.com/vsportal';
  const EMAIL_DOM = '@portal.versusstudio.co';
  const FBCFG = { apiKey: 'AIzaSyAKgL0la08wjXBL4VhlcqRlE8Ory1KKC80', authDomain: 'versus-portal.firebaseapp.com', databaseURL: 'https://versus-portal-default-rtdb.firebaseio.com', projectId: 'versus-portal', storageBucket: 'versus-portal.firebasestorage.app', messagingSenderId: '689127935637', appId: '1:689127935637:web:0d42a61192c4e1440b559c' };
  try { if (window.firebase && !firebase.apps.length) firebase.initializeApp(FBCFG); } catch (_) {}
  // Resuelve aunque onAuthStateChanged nunca dispare (p. ej. Safari con storage restringido).
  const _authReady = new Promise(res => { let done = false; const d = u => { if (!done) { done = true; res(u); } }; try { firebase.auth().onAuthStateChanged(d); } catch (_) { d(null); } setTimeout(() => d(null), 6000); });
  function _withTimeout(promise, ms, fallback) { return Promise.race([promise, new Promise(res => setTimeout(() => res(fallback), ms))]); }
  async function token() { try { const u = firebase.auth().currentUser; if (!u) return null; return await _withTimeout(u.getIdToken(), 8000, null); } catch (_) { return null; } }
  async function _fetchT(url, opts, ms) { const c = new AbortController(); const id = setTimeout(() => c.abort(), ms || 12000); try { return await fetch(url, { ...(opts || {}), signal: c.signal }); } finally { clearTimeout(id); } }
  function withAuth(url, t) { return url + (t ? (url.indexOf('?') >= 0 ? '&' : '?') + 'auth=' + t : ''); }
  const AREAS = ['Estrategia', 'Producción', 'Creativa', 'Community', 'Pauta', 'Administrativa'];
  const _secondary = (function () { try { return (firebase.apps || []).find(a => a.name === 'vfbSecondary') || firebase.initializeApp(FBCFG, 'vfbSecondary'); } catch (_) { return null; } })();

  /* ---- IA (Gemini) vía Cloudflare Worker (clave oculta) ---- */
  const GEMINI_URL = 'https://versus-ai.versusestudio-co.workers.dev';
  const GEMINI_MODEL = 'gemini-3.6-flash';
  window.VFB_GEMINI = GEMINI_URL;
  async function callGemini(system, prompt) {
    const r = await fetch(GEMINI_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ system, prompt, model: GEMINI_MODEL }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || ('gemini ' + r.status));
    return j.text || '';
  }

  /* ---- Notificaciones por WhatsApp (Meta Cloud API) vía Worker (token oculto) ---- */
  // Pega aquí la URL de tu Worker de WhatsApp cuando lo despliegues. Vacío = desactivado.
  const WA_URL = '';
  window.VFB_WA = WA_URL;
  // Envía un aviso si el evento está activado en gestor/config/notif. No rompe nada si no está configurado.
  async function notifyWA(evento, text) {
    if (!WA_URL || !text) return;
    try {
      const cfg = (await fbGet('gestor/config/notif').catch(() => null)) || {};
      if (cfg.activo === false) return;
      if (evento && cfg[evento] === false) return; // por defecto activado salvo que lo apaguen
      await _fetchT(WA_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: String(text) }) }, 10000);
    } catch (_) { /* silencioso: una notificación no debe romper el flujo */ }
  }
  window.VFB_notify = notifyWA;
  function extractJSON(text) {
    if (!text) return null;
    let t = String(text).trim().replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/```\s*$/, '');
    try { return JSON.parse(t); } catch (_) {}
    const m = t.match(/[{[][\s\S]*[}\]]/);
    if (m) { try { return JSON.parse(m[0]); } catch (_) {} }
    return null;
  }
  // Regla de formato robusta: evita que la respuesta se corte o traiga comillas/saltos que rompen el JSON.
  const JSON_RULE = ' IMPORTANTE: responde SOLO con JSON válido en UNA sola línea, sin saltos de línea, y sin comillas dobles dentro de los textos (usa comillas simples). Sé conciso para que el JSON quepa completo.';
  // Cada plataforma funciona distinto: guía que se inyecta a los prompts del agente.
  function platGuide(platform) {
    const p = String(platform || '').toLowerCase();
    if (p.indexOf('tiktok') >= 0) return '\nPLATAFORMA TikTok: gancho en el primer segundo, ritmo rápido, tono nativo y espontáneo (nada corporativo), aprovecha tendencias y sonidos del momento, texto en pantalla corto, CTA suave. Formatos: video vertical.';
    if (p.indexOf('youtube') >= 0) return '\nPLATAFORMA YouTube: para Shorts, título con búsqueda/curiosidad y los primeros 3 segundos decisivos, retención hasta el final; para long-form, estructura por capítulos y valor claro. Piensa en SEO del título.';
    if (p.indexOf('linkedin') >= 0) return '\nPLATAFORMA LinkedIn: tono profesional y de autoridad, storytelling con aprendizaje de negocio, primera línea que corta el scroll, se permite texto más largo, pocos hashtags de industria. Nada de jerga informal.';
    if (p.indexOf('facebook') >= 0) return '\nPLATAFORMA Facebook: tono cercano y claro, funciona el texto que genera conversación y compartidos, público más amplio y adulto.';
    return '\nPLATAFORMA Instagram: muy visual (Reel/Carrusel), gancho visual + primera línea potente, prioriza guardados y compartidos, CTA a guardar/seguir, 3-6 hashtags relevantes.';
  }
  // Bloque con el contexto + línea de aprendizaje de ESA marca (independiente por cliente).
  async function marcaBloque(marca) {
    if (!marca) return '';
    let ctx = {}, apObj = {};
    try { ctx = (await fbGet('gestor/marcas/' + fbKey(marca) + '/contexto')) || {}; } catch (_) {}
    try { apObj = (await fbGet('gestor/marcas/' + fbKey(marca) + '/aprendizaje')) || {}; } catch (_) {}
    const ap = Object.values(apObj);
    let b = `\nMARCA: ${marca}`;
    if (ctx.industria) b += `\n- Industria/sector: ${ctx.industria}`;
    if (ctx.pais) b += `\n- País/mercado: ${ctx.pais}`;
    if (ctx.servicios) b += `\n- Servicios/productos: ${ctx.servicios}`;
    if (ctx.tipoClientes) b += `\n- Tipo de clientes: ${ctx.tipoClientes}`;
    if (ctx.publico) b += `\n- Público objetivo: ${ctx.publico}`;
    if (ctx.tono) b += `\n- Tono de voz: ${ctx.tono}`;
    if (ctx.comunicacion) b += `\n- Cómo se comunica la marca: ${ctx.comunicacion}`;
    if (ctx.notas) b += `\n- Notas / do's & don'ts: ${ctx.notas}`;
    if (ap.length) b += `\n- LÍNEA DE APRENDIZAJE de la marca (memoria acumulada, respétala): ${ap.map(x => x.texto).slice(-12).join(' | ')}`;
    b += `\nCada marca es un mundo: adapta TODO a este contexto. Escribe solo en la voz de esta marca.`;
    return b;
  }

  /* ---- Firebase REST (con token de sesión segura) ---- */
  async function fbGet(path) {
    const t = await token();
    const r = await _fetchT(withAuth(`${RTDB}/${path}.json`, t));
    if (!r.ok) throw new Error('fb get ' + r.status);
    return r.json();
  }
  function _bustIf(path) { if (typeof _pzBust === 'function' && String(path).indexOf('gestor/piezas') === 0) _pzBust(); }
  async function fbPut(path, data) {
    const t = await token();
    const r = await fetch(withAuth(`${RTDB}/${path}.json`, t), { method: 'PUT', body: JSON.stringify(data) });
    if (!r.ok) throw new Error('fb put ' + r.status);
    _bustIf(path);
    return r.json();
  }
  async function fbPatch(path, data) {
    const t = await token();
    const r = await fetch(withAuth(`${RTDB}/${path}.json`, t), { method: 'PATCH', body: JSON.stringify(data) });
    if (!r.ok) throw new Error('fb patch ' + r.status);
    _bustIf(path);
    return r.json();
  }
  async function fbDelete(path) {
    const t = await token();
    const r = await fetch(withAuth(`${RTDB}/${path}.json`, t), { method: 'DELETE' });
    if (!r.ok) throw new Error('fb del ' + r.status);
    _bustIf(path);
    return true;
  }
  const uid = () => 'z' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

  /* ---- utilidades (portadas de firebase-data.js) ---- */
  function num(v) {
    let s = String(v == null ? '' : v).trim();
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(/[^\d.-]/g, '');
    const n = Number(s); return isFinite(n) ? n : 0;
  }
  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function clasificar(v, med) {
    if (!med) return { nivel: 'sin_base', factor: 1 };
    const f = v / med; let nivel = 'normal';
    if (f < 0.5) nivel = 'muy_bajo'; else if (f < 0.8) nivel = 'bajo';
    else if (f <= 1.25) nivel = 'normal'; else if (f <= 1.8) nivel = 'alto'; else nivel = 'muy_alto';
    return { nivel, factor: Math.round(f * 100) / 100 };
  }
  function brandName(slug, cfg) {
    const c = (cfg || {})[slug];
    if (c && (c.name || c.nombre)) return c.name || c.nombre;
    return String(slug || '').replace(/^drink/, '').replace(/[-_]/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
  }

  /* ---- caché de lecturas del portal ---- */
  let _cache = { at: 0, pubs: null, brandCfg: null };
  function _bustPortal() { _cache = { at: 0, pubs: null, brandCfg: null }; }
  async function portal(force) {
    if (!force && _cache.pubs && Date.now() - _cache.at < 300000) return _cache;
    const [pubsRaw, brandCfg] = await Promise.all([fbGet('db/publications').catch(() => null), fbGet('db/brandCfg').catch(() => ({}))]);
    const pubs = (Array.isArray(pubsRaw) ? pubsRaw : Object.values(pubsRaw || {})).filter(Boolean);
    _cache = { at: Date.now(), pubs, brandCfg: brandCfg || {} };
    return _cache;
  }

  /* ---- PIEZAS (gestor) con semilla la primera vez ---- */
  // Caché corta de gestor/piezas: evita releer en cada recarga (se invalida al escribir piezas).
  let _pzArr = null, _pzAt = 0;
  async function piezasAll() {
    if (_pzArr && Date.now() - _pzAt < 20000) return _pzArr;
    // SEGURIDAD: la semilla NO debe sobreescribir datos reales. Si la lectura FALLA (sesión/permiso/red),
    // devolvemos lo último conocido o vacío, pero NUNCA escribimos encima. Sembrar queda deshabilitado
    // en producción: el contenido real es la única fuente.
    let obj;
    try { obj = await fbGet('gestor/piezas'); }
    catch (e) { return _pzArr || []; } // lectura falló → no tocar la base, no sembrar
    _pzArr = Object.values(obj || {}).map(normPieza); _pzAt = Date.now();
    return _pzArr;
  }
  function _pzBust() { _pzArr = null; }
  function normPieza(p) {
    return {
      id: p.id, marca: p.marca, tipo: p.tipo || 'Reel', idea: p.idea || '', guion: p.guion || '',
      caracteristicas: p.caracteristicas || '', etapa: p.etapa || 'idea', responsable: p.responsable || '',
      numero: p.numero || '', numeroManual: !!p.numeroManual, cycle: p.cycle || '',
      origenCliente: p.origenCliente || false,
      fecha: p.fecha || null, fechaEntrega: p.fechaEntrega || null,
      aprobadoCliente: p.aprobadoCliente || null,
      link: p.link || '', linkIg: p.linkIg || '', linkTiktok: p.linkTiktok || '', linkLinkedin: p.linkLinkedin || '',
      refLinks: p.refLinks || '', nFotos: p.nFotos || 0,
      met: p.met || {},
      mViews: p.mViews || '', mLikes: p.mLikes || '', mSaved: p.mSaved || '', mShared: p.mShared || '',
      comentarios: p.comentarios ? (Array.isArray(p.comentarios) ? p.comentarios : Object.values(p.comentarios)) : []
    };
  }
  const ETAPAS = [
    { slug: 'idea', label: 'Idea', area: 'Estrategia' }, { slug: 'aprobada', label: 'Aprobada', area: 'Estrategia' },
    { slug: 'grabada', label: 'Grabada', area: 'Producción' }, { slug: 'editada', label: 'Editada', area: 'Creativa' },
    { slug: 'publicada', label: 'Publicada', area: 'Community' }
  ];
  async function board() {
    const piezas = await piezasAll();
    const cols = {}; ETAPAS.forEach(e => cols[e.slug] = []);
    piezas.forEach(p => (cols[p.etapa] || cols.idea).push(p));
    return { etapas: ETAPAS, columnas: cols, total: piezas.length };
  }

  /* ---- LOGOS (data URI). SOLO los que se guardan en la marca para FONDO CLARO (logoLight)
         y FONDO OSCURO (logoDark). Nada de logo único viejo (.logo). ---- */
  async function logos() {
    const isData = s => typeof s === 'string' && s.startsWith('data:');
    const [gm, brandCfg] = await Promise.all([fbGet('gestor/marcas').catch(() => ({})), fbGet('db/brandCfg').catch(() => ({}))]);
    const out = [];
    // Fuente principal: el logo guardado en la MARCA (gestor/marcas/<key>).
    for (const key of Object.keys(gm || {})) {
      const g = gm[key] || {};
      const light = isData(g.logoLight) ? g.logoLight : null;
      const dark = isData(g.logoDark) ? g.logoDark : null;
      if (light || dark) out.push({ slug: key, marca: (g.nombre || key), light, dark, dataUri: light || dark });
    }
    // Respaldo: brandCfg del cliente (por si el logo quedó ahí; keyed por usuario).
    for (const slug of Object.keys(brandCfg || {})) {
      const b = brandCfg[slug] || {};
      const light = isData(b.logoLight) ? b.logoLight : null;
      const dark = isData(b.logoDark) ? b.logoDark : null;
      if (light || dark) out.push({ slug, light, dark, dataUri: light || dark });
    }
    return out;
  }

  /* ---- MÉTRICAS ---- */
  async function metricas(force) {
    const { pubs, brandCfg, at } = await portal(force);
    const porMarca = {};
    for (const p of pubs) { const s = p.brand || 'sin-marca'; (porMarca[s] || (porMarca[s] = [])).push(p); }
    const marcas = Object.entries(porMarca).map(([slug, list]) => {
      const medViews = median(list.map(p => num(p.views)).filter(v => v > 0));
      const medLikes = median(list.map(p => num(p.likes)).filter(v => v > 0));
      const items = list.map(p => {
        const v = num(p.views), l = num(p.likes);
        return {
          id: p.id, desc: p.desc || '(sin descripción)', type: p.type || p.tipo || '', platform: p.platform || '',
          date: p.date || '', link: p.link || '', views: v, likes: l, comments: num(p.comments), shares: num(p.shares), saved: num(p.saved),
          engagement: v ? Math.round((l + num(p.comments) + num(p.shares) + num(p.saved)) / v * 1000) / 10 : 0,
          nivel: clasificar(v, medViews).nivel, factor: clasificar(v, medViews).factor
        };
      }).sort((a, b) => b.views - a.views);
      return {
        marca: brandName(slug, brandCfg), slug, total: list.length, medianaViews: Math.round(medViews), medianaLikes: Math.round(medLikes),
        mejores: items.slice(0, 3), peores: items.filter(i => i.views > 0).slice(-3).reverse(), items
      };
    }).filter(m => m.total >= 3).sort((a, b) => b.total - a.total);
    return { actualizado: at, marcas, totalPublicaciones: pubs.length };
  }

  /* ---- PAUTA ---- */
  async function pauta(force) {
    const { brandCfg } = await portal(force);
    const raw = await fbGet('db/pauta').catch(() => []);
    const list = Array.isArray(raw) ? raw : Object.values(raw || {});
    const by = {};
    for (const r of list) {
      if (!r || !r.brand) continue;
      const g = by[r.brand] || (by[r.brand] = { slug: r.brand, marca: brandName(r.brand, brandCfg), registros: 0, invertido: 0, dias: 0, alcance: 0, clicks: 0, anuncios: 0, periodos: [] });
      g.registros++; g.invertido += num(r.investment); g.dias += num(r.days); g.alcance += num(r.reach || r.alcance_pauta); g.clicks += num(r.clicks); g.anuncios += num(r.anuncios);
      if (r.period) g.periodos.push(String(r.period));
    }
    const marcas = Object.values(by).map(g => ({
      slug: g.slug, marca: g.marca, registros: g.registros, invertido: Math.round(g.invertido), alcance: Math.round(g.alcance),
      clicks: Math.round(g.clicks), anuncios: g.anuncios, gastoSemana: g.dias ? Math.round(g.invertido / g.dias * 7) : 0,
      ultimoPeriodo: g.periodos[g.periodos.length - 1] || ''
    })).sort((a, b) => b.invertido - a.invertido);
    const cfg = (await fbGet('gestor/config/pauta').catch(() => null)) || { moneda: 'COP', trm: 4000 };
    return { marcas, total: marcas.reduce((s, m) => s + m.invertido, 0), gastoSemanaTotal: marcas.reduce((s, m) => s + m.gastoSemana, 0), cfg };
  }

  /* ---- SESIÓN con Firebase Authentication (segura) ---- */
  async function login(username, password) {
    const email = String(username || '').trim().toLowerCase() + EMAIL_DOM;
    try { await firebase.auth().signInWithEmailAndPassword(email, password); }
    catch (e) { return { ok: false, data: { error: 'Usuario o contraseña incorrectos' } }; }
    return { ok: true, data: { ok: true } };
  }
  // Caché de sesión: sesionActual se llama en casi cada acción; sin caché haría 3 lecturas
  // a Firebase por llamada. Se guarda por uid y se invalida al cambiar de sesión.
  let _sesCache = null, _sesUid = null;
  try { firebase.auth().onAuthStateChanged(u => { if (!u || (u && u.uid !== _sesUid)) { _sesCache = null; _sesUid = null; } }); } catch (_) {}
  async function sesionActual() {
    const u = firebase.auth().currentUser || await _authReady;
    if (!u) { _sesCache = null; _sesUid = null; return null; }
    if (_sesCache && _sesUid === u.uid) return _sesCache;
    const username = (u.email || '').split('@')[0];
    // Las 3 lecturas EN PARALELO (perfil + los dos stores de creds).
    let readOk = true, cliOk = true;
    const [perfilR, credTeamR, credCliR] = await Promise.all([
      fbGet('db/profiles/' + username).catch(() => { readOk = false; return null; }),
      fbGet('db/creds/' + username).catch(() => null),
      fbGet('creds/' + username).catch(() => { cliOk = false; return null; })
    ]);
    const perfil = perfilR || {};
    const credTeam = credTeamR, credCli = credCliR;
    const tieneProfile = Object.keys(perfil).length > 0;
    const anyCred = credTeam || credCli;
    const esAdmin = perfil.type === 'admin' || perfil.role === 'admin' || (anyCred && anyCred.type === 'admin');
    // Marcadores de "es cliente": perfil de cliente (type client, o con brand y sin área) o estar en algún creds sin ser admin.
    const perfilCliente = perfil.type === 'client' || (!!perfil.brand && !perfil.area && !(perfil.areas && perfil.areas.length));
    const credCliente = (credTeam && credTeam.type === 'client') || (credCli && credCli.type !== 'admin' && Object.keys(credCli || {}).length > 0);
    const esCliente = !esAdmin && (perfilCliente || credCliente);
    // Marcador de "es equipo": perfil de equipo (no cliente) o admin.
    const perfilEquipo = tieneProfile && !perfilCliente && (perfil.type === 'team' || perfil.type === 'admin' || !!perfil.role || !!perfil.area || !!(perfil.areas && perfil.areas.length));
    // Fail-open SOLO si confirmamos que NO es cliente (store de clientes legible y ausente) pero el perfil no se pudo leer.
    const confirmadoNoCliente = cliOk && !credCli && !perfilCliente;
    const esEquipo = !esCliente && (perfilEquipo || esAdmin || (confirmadoNoCliente && !readOk));
    const tipo = esCliente ? 'client' : (esAdmin ? 'admin' : (esEquipo ? 'team' : 'none'));
    const area = perfil.area || (perfil.areas && perfil.areas[0]) || (esAdmin ? 'Administrativa' : '');
    const ses = { username, name: perfil.name || (anyCred && anyCred.name) || username, area, areas: perfil.areas || (area ? [area] : []), role: esAdmin ? 'admin' : (perfil.role || 'miembro'), type: tipo, esEquipo: !!esEquipo };
    _sesCache = ses; _sesUid = u.uid;
    return ses;
  }
  function esEstrategiaOAdmin(s) {
    if (!s) return false;
    if (s.role === 'admin') return true;
    const ar = [].concat(s.areas || [], s.area || []);
    return ar.map(x => String(x).toLowerCase()).some(x => x.indexOf('estrateg') >= 0);
  }

  const META = {
    niches: [{ slug: 'general', label: 'General' }, { slug: 'moda', label: 'Moda' }, { slug: 'comida', label: 'Comida' }, { slug: 'tech', label: 'Tecnología' }, { slug: 'salud', label: 'Salud' }, { slug: 'inmobiliario', label: 'Inmobiliario' }, { slug: 'legal', label: 'Legal' }],
    countries: [{ code: 'co', label: 'Colombia' }, { code: 'mx', label: 'México' }, { code: 'us', label: 'Estados Unidos' }, { code: 'es', label: 'España' }, { code: 'ar', label: 'Argentina' }],
    contentCategories: [{ slug: 'educativo', label: 'Educativo' }, { slug: 'entretenimiento', label: 'Entretenimiento' }, { slug: 'venta', label: 'Venta' }, { slug: 'inspiracion', label: 'Inspiración' }]
  };

  /* ============ ROUTER: api('/api/...') ============ */
  async function api(path, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body || {};
    const [p, qs] = path.split('?');
    const q = new URLSearchParams(qs || '');
    try {
      // ---- Auth ----
      if (p === '/api/login' && method === 'POST') return await login(body.username, body.password);
      if (p === '/api/logout') { try { await firebase.auth().signOut(); } catch (_) {} return { ok: true, data: { ok: true } }; }
      if (p === '/api/me') {
        const s = await sesionActual();
        if (!s) return { ok: true, data: { authenticated: false } };
        return { ok: true, data: { authenticated: true, name: s.name, area: s.area, areas: s.areas || (s.area ? [s.area] : []), role: s.role, type: s.type, esEquipo: s.esEquipo, username: s.username, aiEnabled: !!window.VFB_GEMINI, provider: window.VFB_GEMINI ? 'gemini' : null } };
      }
      if (p === '/api/meta') return { ok: true, data: META };

      // ---- Equipo / tareas ----
      if (p === '/api/team/mytasks') {
        const s = (await sesionActual()) || {};
        const all = Object.values((await fbGet('gestor/tasks').catch(() => null)) || {});
        const hoyISO = new Date().toISOString().slice(0, 10);
        const enTarea = t => t.assignedTo === s.username || (Array.isArray(t.colaboradores) && t.colaboradores.includes(s.username)) || (t.creadaPor === s.username);
        const mias = all.filter(enTarea).map(t => ({ ...t, overdue: t.status !== 'hecho' && t.dueDate && t.dueDate < hoyISO, compartida: t.assignedTo !== s.username, deQuien: t.assignedTo }));
        return { ok: true, data: { tasks: mias, me: { name: s.name, area: s.area, role: s.role, username: s.username } } };
      }
      if (p === '/api/team/people') {
        const obj = (await fbGet('db/profiles').catch(() => null)) || {};
        // Solo cuentas del equipo (nunca clientes): un cliente no tiene perfil, pero por si acaso, excluir type 'client'.
        const people = Object.entries(obj)
          .filter(([u, v]) => v && v.type !== 'client')
          .map(([username, v]) => ({ username, name: (v && v.name) || username, area: (v && v.area) || '' }))
          .sort((a, b) => a.name.localeCompare(b.name));
        return { ok: true, data: { people } };
      }
      if (p === '/api/team/task-status' && method === 'POST') {
        const patch = { status: body.status };
        // Registrar cuándo se completa (para saber si fue a tiempo o tarde).
        patch.completedAt = body.status === 'hecho' ? new Date().toISOString() : '';
        await fbPatch('gestor/tasks/' + body.id, patch);
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/notif-config') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        if (method === 'POST') { await fbPut('gestor/config/notif', body.cfg || {}); return { ok: true, data: { ok: true } }; }
        const cfg = (await fbGet('gestor/config/notif').catch(() => null)) || {};
        return { ok: true, data: { cfg, conectado: !!window.VFB_WA } };
      }
      if (p === '/api/team/metrics') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const all = Object.values((await fbGet('gestor/tasks').catch(() => null)) || {});
        const hoyISO = new Date().toISOString().slice(0, 10);
        const profs = (await fbGet('db/profiles').catch(() => null)) || {};
        const nombre = u => (profs[u] && profs[u].name) || u || '—';
        const esHecha = t => t.status === 'hecho';
        const aTiempo = t => esHecha(t) && t.completedAt && t.dueDate && t.completedAt.slice(0, 10) <= t.dueDate;
        const tarde = t => esHecha(t) && t.completedAt && t.dueDate && t.completedAt.slice(0, 10) > t.dueDate;
        const atrasadaActiva = t => !esHecha(t) && t.dueDate && t.dueDate < hoyISO;
        const resumen = {
          total: all.length,
          hechas: all.filter(esHecha).length,
          activas: all.filter(t => !esHecha(t)).length,
          atrasadas: all.filter(atrasadaActiva).length,
          aTiempo: all.filter(aTiempo).length,
          tarde: all.filter(tarde).length
        };
        // Por persona (dueño = assignedTo)
        const byUser = {};
        all.forEach(t => {
          const u = t.assignedTo || '—';
          const o = byUser[u] || (byUser[u] = { username: u, name: nombre(u), total: 0, hechas: 0, atrasadas: 0, aTiempo: 0, tarde: 0 });
          o.total++; if (esHecha(t)) o.hechas++; if (atrasadaActiva(t)) o.atrasadas++; if (aTiempo(t)) o.aTiempo++; if (tarde(t)) o.tarde++;
        });
        const porPersona = Object.values(byUser).sort((a, b) => b.total - a.total);
        // Completadas por día (últimos 7 días)
        const dias = [];
        for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const iso = d.toISOString().slice(0, 10); dias.push({ iso, dow: d.getDay(), n: all.filter(t => t.completedAt && t.completedAt.slice(0, 10) === iso).length }); }
        return { ok: true, data: { resumen, porPersona, dias } };
      }
      if (p === '/api/team/task-crear' && method === 'POST') {
        const s = await sesionActual();
        if (!s) return { ok: false, status: 403, data: { error: 'Sin sesión' } };
        const id = uid();
        const colaboradores = Array.isArray(body.colaboradores) ? body.colaboradores.filter(Boolean) : [];
        const asignado = body.assignedTo || s.username;
        await fbPut('gestor/tasks/' + id, { id, title: String(body.title || '').trim(), assignedTo: asignado, colaboradores, area: body.area || s.area || '', categoria: body.categoria || 'General', cliente: body.cliente || '', dueDate: body.dueDate || null, horaInicio: body.horaInicio || '', horaFin: body.horaFin || '', priority: body.priority || 'media', status: 'pendiente', createdAt: new Date().toISOString(), creadaPor: s.username });
        // Aviso: tarea asignada a alguien distinto de quien la crea
        if (asignado && asignado !== s.username) { const prof = (await fbGet('db/profiles/' + asignado).catch(() => null)) || {}; notifyWA('tareaNueva', '📝 Nueva tarea para ' + (prof.name || asignado) + ': ' + String(body.title || '').trim() + (body.dueDate ? ' (para ' + body.dueDate + ')' : '')); }
        return { ok: true, data: { ok: true, id } };
      }
      if (p.startsWith('/api/team/admin/')) {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el administrador' } };
        const profilesObj = (await fbGet('db/profiles').catch(() => null)) || {};
        const people = Object.entries(profilesObj)
          .filter(([k, v]) => v && (v.type === 'team' || v.type === 'admin' || v.role === 'admin'))
          .map(([k, v]) => ({ id: k, username: k, name: v.name || k, area: v.area || (v.areas && v.areas[0]) || '', areas: v.areas || (v.area ? [v.area] : []), role: (v.type === 'admin' || v.role === 'admin') ? 'admin' : 'miembro' }));
        const tasks = Object.values((await fbGet('gestor/tasks').catch(() => null)) || {});
        if (p === '/api/team/admin/people') return { ok: true, data: { people, areas: AREAS } };
        if (p === '/api/team/admin/report') {
          const hoyISO = new Date().toISOString().slice(0, 10);
          const tk = tasks.map(t => ({ ...t, overdue: t.status !== 'hecho' && t.dueDate && t.dueDate < hoyISO }));
          const porPersona = people.map(pe => { const mine = tasks.filter(t => t.assignedTo === pe.username); return { name: pe.name, area: pe.area, total: mine.length, hechas: mine.filter(t => t.status === 'hecho').length }; });
          const porArea = AREAS.map(a => ({ area: a, total: tasks.filter(t => t.area === a).length })).filter(x => x.total);
          return { ok: true, data: { resumen: { personas: people.length, tareas: tasks.length }, tasks: tk, porPersona, porArea } };
        }
        if (p === '/api/team/admin/person' && method === 'POST') {
          const username = String(body.username || '').trim().toLowerCase();
          if (!username || !body.name) return { ok: false, data: { error: 'Falta nombre o usuario' } };
          const isAdmin = body.role === 'admin';
          const areas = Array.isArray(body.areas) ? body.areas.filter(Boolean) : (body.area ? [body.area] : []);
          const area = areas[0] || '';
          if (body.password) {
            if (String(body.password).length < 6) return { ok: false, data: { error: 'La contraseña debe tener 6 o más caracteres' } };
            try { if (_secondary) { await _secondary.auth().createUserWithEmailAndPassword(username + EMAIL_DOM, body.password); await _secondary.auth().signOut(); } }
            catch (e) { if (e.code !== 'auth/email-already-in-use') return { ok: false, data: { error: e.code || e.message } }; }
          }
          await fbPut('db/profiles/' + username, { name: body.name, type: isAdmin ? 'admin' : 'team', role: isAdmin ? 'admin' : 'miembro', area, areas });
          return { ok: true, data: { ok: true } };
        }
        if (p === '/api/team/admin/person-remove' && method === 'POST') { await fbDelete('db/profiles/' + body.id); return { ok: true, data: { ok: true } }; }
        if (p === '/api/team/admin/task' && method === 'POST') {
          const id = uid();
          await fbPut('gestor/tasks/' + id, { id, title: body.title || '', assignedTo: body.assignedTo || '', area: body.area || '', categoria: body.categoria || 'General', cliente: body.cliente || '', dueDate: body.dueDate || null, horaInicio: body.horaInicio || '', horaFin: body.horaFin || '', priority: body.priority || 'media', status: 'pendiente', createdAt: new Date().toISOString() });
          return { ok: true, data: { ok: true } };
        }
        if (p === '/api/team/admin/task-remove' && method === 'POST') { await fbDelete('gestor/tasks/' + body.id); return { ok: true, data: { ok: true } }; }
        return { ok: true, data: { people, areas: AREAS } };
      }
      if (p.startsWith('/api/team/')) return { ok: true, data: { tasks: [] } };

      // ---- Piezas ----
      if (p === '/api/piezas') return { ok: true, data: await board() };
      if (p === '/api/piezas/crear' && method === 'POST') {
        const id = uid();
        const pieza = { id, marca: String(body.marca || '').trim() || 'Sin marca', tipo: body.tipo || 'Reel', idea: String(body.idea || '').trim() || 'Nueva idea', guion: body.guion || '', caracteristicas: body.caracteristicas || '', etapa: 'idea', responsable: body.responsable || '', numero: body.numero || '', numeroManual: !!body.numeroManual, cycle: body.cycle || '', fecha: body.fecha || null, fechaEntrega: body.fechaEntrega || null, refLinks: body.refLinks || '', comentarios: {}, createdAt: new Date().toISOString() };
        await fbPut('gestor/piezas/' + id, pieza);
        return { ok: true, data: { ok: true, pieza } };
      }
      if (p === '/api/piezas/update' && method === 'POST') {
        const patch = {}; ['idea', 'guion', 'caracteristicas', 'responsable', 'numero', 'numeroManual', 'cycle', 'tipo', 'fecha', 'fechaEntrega', 'aprobadoCliente', 'origenCliente', 'link', 'linkIg', 'linkTiktok', 'linkLinkedin', 'refLinks', 'met', 'mViews', 'mLikes', 'mSaved', 'mShared'].forEach(k => { if (body[k] != null) patch[k] = body[k]; });
        await fbPatch('gestor/piezas/' + body.id, patch);
        return { ok: true, data: { ok: true } };
      }
      // Renumera el consecutivo por marca+ciclo SEGÚN LA FECHA (lo que va primero, va primero).
      // Creativos e historias se numeran en secuencias separadas.
      // Numeración 100% automática: dentro de cada ciclo, por fecha, 1,2,3... El más viejo es el #1.
      if (p === '/api/marca/renumerar' && method === 'POST') {
        const marca = body.marca || '';
        if (!marca) return { ok: false, status: 400, data: { error: 'Falta marca' } };
        const all = await piezasAll();
        const mine = all.filter(x => x.marca === marca);
        const esHist = t => t === 'Historia' || t === 'Historias';
        const kd = x => (x.fecha || x.fechaEntrega || '9999-12-31') + '|' + String(x.createdAt || '');
        const groups = {};
        mine.forEach(x => { const g = x.cycle || ''; (groups[g] || (groups[g] = [])).push(x); });
        const cambios = []; const numeros = {};
        // Numera la secuencia estrictamente por fecha: 1,2,3... (la lista ya viene ordenada por fecha).
        const numerar = list => {
          let next = 1;
          list.forEach(x => {
            const n = String(next); next++;
            numeros[x.id] = n;
            if (String(x.numero || '') !== n) cambios.push({ id: x.id, numero: n });
          });
        };
        Object.keys(groups).forEach(g => {
          const arr = groups[g];
          const cre = arr.filter(x => !esHist(x.tipo)).sort((a, b) => kd(a).localeCompare(kd(b)));
          const his = arr.filter(x => esHist(x.tipo)).sort((a, b) => kd(a).localeCompare(kd(b)));
          numerar(cre); numerar(his);
        });
        for (const c of cambios) await fbPatch('gestor/piezas/' + c.id, { numero: c.numero });
        if (cambios.length) _pzBust();
        return { ok: true, data: { ok: true, cambios: cambios.length, numeros: numeros } };
      }
      // Fotos/adjuntos de una pieza — en nodo aparte para no pesar el tablero.
      if (p === '/api/pieza/fotos') {
        const o = (await fbGet('gestor/piezasFotos/' + (q.get('id') || body.id)).catch(() => null)) || {};
        return { ok: true, data: { fotos: Object.entries(o).map(([fid, v]) => ({ id: fid, name: (v && v.name) || '', data: (v && v.data) || '' })) } };
      }
      if (p === '/api/pieza/foto' && method === 'POST') {
        const s = await sesionActual(); if (!s) return { ok: false, status: 403, data: { error: 'Sin sesión' } };
        if (!body.id || !body.dataBase64) return { ok: false, status: 400, data: { error: 'Falta pieza o imagen' } };
        if (String(body.dataBase64).length > 900000) return { ok: false, status: 400, data: { error: 'Imagen muy pesada (máx ~650KB). Se comprime sola; intenta una más liviana.' } };
        const fid = uid();
        await fbPut('gestor/piezasFotos/' + body.id + '/' + fid, { name: String(body.name || 'foto'), data: String(body.dataBase64), at: new Date().toISOString() });
        const o = (await fbGet('gestor/piezasFotos/' + body.id).catch(() => null)) || {};
        await fbPatch('gestor/piezas/' + body.id, { nFotos: Object.keys(o).length }).catch(() => {});
        _pzBust();
        return { ok: true, data: { ok: true, id: fid } };
      }
      if (p === '/api/pieza/foto/remove' && method === 'POST') {
        await fbDelete('gestor/piezasFotos/' + body.id + '/' + body.fid).catch(() => {});
        const o = (await fbGet('gestor/piezasFotos/' + body.id).catch(() => null)) || {};
        await fbPatch('gestor/piezas/' + body.id, { nFotos: Object.keys(o).length }).catch(() => {});
        _pzBust();
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/piezas/etapa' && method === 'POST') {
        await fbPatch('gestor/piezas/' + body.id, { etapa: body.etapa });
        await fbPost('gestor/piezas/' + body.id + '/comentarios', { autor: 'sistema', texto: 'Movida a ' + body.etapa, fecha: new Date().toISOString(), sistema: true });
        const p2 = normPieza(await fbGet('gestor/piezas/' + body.id));
        // Aviso: contenido listo para publicar
        if (body.etapa === 'editada') notifyWA('listoPublicar', '🎬 Listo para publicar: ' + (p2.marca || '') + ' · ' + (p2.idea || 'contenido') + (p2.fecha ? ' (publica ' + p2.fecha + ')' : ''));
        if (body.etapa === 'publicada') notifyWA('publicado', '✅ Publicado: ' + (p2.marca || '') + ' · ' + (p2.idea || 'contenido'));
        return { ok: true, data: { ok: true, pieza: p2 } };
      }
      if (p === '/api/piezas/comentario' && method === 'POST') {
        const s = (await sesionActual()) || {};
        await fbPost('gestor/piezas/' + body.id + '/comentarios', { autor: s.name || 'Equipo', texto: String(body.texto || '').trim(), fecha: new Date().toISOString() });
        const p2 = normPieza(await fbGet('gestor/piezas/' + body.id));
        return { ok: true, data: { ok: true, pieza: p2 } };
      }
      if (p === '/api/piezas/remove' && method === 'POST') { await fbDelete('gestor/piezas/' + body.id); return { ok: true, data: { ok: true } }; }
      if (p === '/api/publicacion' && method === 'POST') {
        // Editar una publicación histórica del cliente (db/publications) desde el Team.
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const id = body.id; if (!id) return { ok: false, status: 400, data: { error: 'Falta el id' } };
        const raw = await fbGet('db/publications').catch(() => null);
        if (!raw) return { ok: false, status: 404, data: { error: 'No hay publicaciones' } };
        let key = null;
        if (Array.isArray(raw)) { const i = raw.findIndex(x => x && String(x.id) === String(id)); if (i >= 0) key = i; }
        else { const e = Object.entries(raw).find(([, v]) => v && String(v.id) === String(id)); if (e) key = e[0]; }
        if (key === null) return { ok: false, status: 404, data: { error: 'No se encontró la publicación' } };
        const patch = {};
        ['desc', 'type', 'date', 'platform', 'link', 'cycle'].forEach(k => { if (body[k] != null) patch[k] = String(body[k]); });
        ['views', 'likes', 'comments', 'saved', 'shares'].forEach(k => { if (body[k] != null) patch[k] = +body[k] || 0; });
        await fbPatch('db/publications/' + key, patch);
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/piezas/limpiar-placeholder' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el administrador' } };
        const obj = (await fbGet('gestor/piezas').catch(() => null)) || {};
        let n = 0;
        for (const id of Object.keys(obj)) { const pz = obj[id]; if (pz && typeof pz.idea === 'string' && /^Contenido de /.test(pz.idea)) { await fbDelete('gestor/piezas/' + id); n++; } }
        return { ok: true, data: { ok: true, eliminadas: n } };
      }
      // Radiografía del tablero (SOLO lectura): para saber qué hay y por qué pesa. No escribe nada.
      if (p === '/api/piezas/stats') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const obj = (await fbGet('gestor/piezas').catch(() => null)) || {};
        const arr = Object.values(obj);
        const porEtapa = {}, porMarca = {}, ideaPref = {};
        let recuperado = 0, contenidoDe = 0, conFecha = 0, conEntrega = 0, sinFecha = 0, minF = '9999', maxF = '0000';
        for (const x of arr) {
          porEtapa[x.etapa || 'idea'] = (porEtapa[x.etapa || 'idea'] || 0) + 1;
          porMarca[x.marca || '—'] = (porMarca[x.marca || '—'] || 0) + 1;
          const idea = String(x.idea || '');
          if (/recuperado/i.test(idea)) recuperado++;
          if (/^Contenido de /.test(idea)) contenidoDe++;
          const pref = idea.slice(0, 26) || '(vacío)';
          ideaPref[pref] = (ideaPref[pref] || 0) + 1;
          if (x.fecha) conFecha++;
          if (x.fechaEntrega) conEntrega++;
          if (!x.fecha && !x.fechaEntrega) sinFecha++;
          const f = x.fecha || x.fechaEntrega;
          if (f) { if (f < minF) minF = f; if (f > maxF) maxF = f; }
        }
        const topIdeas = Object.entries(ideaPref).sort((a, b) => b[1] - a[1]).slice(0, 20);
        return { ok: true, data: { total: arr.length, porEtapa, porMarca, recuperado, contenidoDe, conFecha, conEntrega, sinFecha, rango: { min: minF, max: maxF }, topIdeas } };
      }
      // Importa/elimina MUCHAS piezas en UNA sola escritura (un PATCH multi-ruta).
      // Firebase corta el bombardeo de PUTs uno por uno (preflight CORS); con un solo PATCH no.
      // body: { piezas: [ {marca,tipo,idea,fecha,fechaEntrega,etapa,cycle,id?}, ... ], del: [id, ...] }
      if (p === '/api/piezas/importar' && method === 'POST') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const map = {};
        const del = Array.isArray(body.del) ? body.del : [];
        for (const id of del) { if (id) map[String(id)] = null; } // null en un PATCH = borra esa ruta
        const arr = Array.isArray(body.piezas) ? body.piezas : [];
        const creadas = [];
        for (const b of arr) {
          const id = b.id || uid();
          const pieza = {
            id, marca: String(b.marca || '').trim() || 'Sin marca', tipo: b.tipo || 'Reel',
            idea: String(b.idea || '').trim() || (String(b.marca || 'Contenido') + ' · ' + (b.tipo || 'Reel')),
            guion: b.guion || '', caracteristicas: b.caracteristicas || '', etapa: b.etapa || 'idea',
            responsable: b.responsable || '', numero: b.numero || '', numeroManual: !!b.numeroManual,
            cycle: b.cycle || '', fecha: b.fecha || null, fechaEntrega: b.fechaEntrega || null,
            refLinks: b.refLinks || '', comentarios: {}, createdAt: new Date().toISOString()
          };
          map[id] = pieza; creadas.push(pieza);
        }
        if (!Object.keys(map).length) return { ok: true, data: { ok: true, creadas: 0, borradas: 0 } };
        await fbPatch('gestor/piezas', map); // UNA sola petición
        _pzBust();
        return { ok: true, data: { ok: true, creadas: creadas.length, borradas: del.length } };
      }

      // ---- Marcas ----
      if (p === '/api/marca/lista' || p === '/api/archivos') {
        const seed = await fetch('/seed-marcas.json').then(r => r.json()).catch(() => []);
        const extra = (await fbGet('gestor/config/marcasExtra').catch(() => null)) || {};
        const ocultas = (await fbGet('gestor/config/marcasOcultas').catch(() => null)) || {};
        const all = seed.slice();
        Object.values(extra).forEach(m => { if (m && m.marca) all.push(m); });
        const seen = {}; const marcas = [];
        for (const m of all) { const k = fbKey(m.marca); if (seen[k] || ocultas[k]) continue; seen[k] = 1; marcas.push(m); }
        return { ok: true, data: { marcas } };
      }
      // Administración de cuentas de CLIENTE (portal de clientes) desde el Team
      if (p === '/api/admin/clientes') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el administrador' } };
        // Los clientes pueden estar en db/creds (creados desde el Team) o en creds (portal del cliente).
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const map = {};
        const add = (u, v) => { if (!v || v.type !== 'client') return; if (!map[u]) map[u] = { usuario: u, name: v.name || u, pass: v.pass || '' }; else if (v.pass && !map[u].pass) map[u].pass = v.pass; };
        Object.entries(credsTeam || {}).forEach(([u, v]) => add(u, v));
        Object.entries(credsCli || {}).forEach(([u, v]) => add(u, v));
        const clientes = Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
        return { ok: true, data: { clientes } };
      }
      if (p === '/api/admin/crear-cliente' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el admin crea clientes' } };
        const usuario = String(body.usuario || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
        const nombre = String(body.nombre || '').trim();
        const pass = String(body.password || '');
        if (!usuario || !nombre || pass.length < 6) return { ok: false, status: 400, data: { error: 'Usuario, nombre y contraseña (mín. 6) son obligatorios' } };
        const creds = (await fbGet('db/creds').catch(() => null)) || {};
        if (creds[usuario]) return { ok: false, status: 400, data: { error: 'Ese usuario ya existe' } };
        try { if (_secondary) { await _secondary.auth().createUserWithEmailAndPassword(usuario + EMAIL_DOM, pass); await _secondary.auth().signOut(); } }
        catch (e) { return { ok: false, status: 400, data: { error: 'No se pudo crear la cuenta: ' + ((e && e.message) || e) } }; }
        await fbPut('db/creds/' + usuario, { name: nombre, type: 'client', pass: pass });
        if (body.instagram || body.tiktok) {
          const bc = (await fbGet('db/brandCfg/' + usuario).catch(() => null)) || {};
          if (body.instagram) bc.instagram = String(body.instagram).replace(/^@/, '');
          if (body.tiktok) bc.tiktok = String(body.tiktok).replace(/^@/, '');
          await fbPut('db/brandCfg/' + usuario, bc);
        }
        await fbPut('gestor/config/marcasExtra/' + fbKey(nombre), { marca: nombre, sector: String(body.sector || '') });
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/marca/publicaciones') {
        const marca = q.get('marca') || body.marca || '';
        const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const k = norm(marca);
        const cache = await portal();
        const pubs = cache.pubs || [];
        const creds = (await fbGet('db/creds').catch(() => ({}))) || {};
        const items = pubs.filter(x => {
          if (!x || x.status !== 'published' || !x.date) return false;
          const b = norm(x.brand), n = norm((creds[x.brand] && creds[x.brand].name) || '');
          return b === k || n === k || (k && b.indexOf(k) >= 0) || (k && b && k.indexOf(b) >= 0) || (n && (n.indexOf(k) >= 0 || k.indexOf(n) >= 0));
        }).map(x => ({
          id: 'pub_' + (x.id || Math.random().toString(36).slice(2)), marca, tipo: x.type || 'Post', idea: x.desc || 'Publicación',
          etapa: 'publicada', fecha: x.date, plataforma: x.platform || 'Instagram', link: x.link || '', historico: true, guion: x.desc || '', cycle: x.cycle || '',
          met: { ig: { views: +x.views || 0, likes: +x.likes || 0, comments: +x.comments || 0, saved: +x.saved || 0, shared: +(x.shares || x.shared) || 0 } }
        }));
        return { ok: true, data: { items } };
      }
      if (p === '/api/marca/semanas') {
        const marca = q.get('marca') || body.marca || '';
        const obj = (await fbGet('gestor/marcas/' + fbKey(marca) + '/semanas').catch(() => null)) || {};
        const semanas = Object.entries(obj).map(([k, v]) => ({ semana: k, ...v })).sort((a, b) => String(b.semana).localeCompare(String(a.semana)));
        return { ok: true, data: { semanas } };
      }
      if (p === '/api/marca/semana' && method === 'POST') {
        const s = await sesionActual();
        if (!s) return { ok: false, status: 403, data: { error: 'Sin sesión' } };
        const marca = body.marca || '', semana = String(body.semana || '').trim();
        if (!marca || !semana) return { ok: false, status: 400, data: { error: 'Falta la marca o la semana' } };
        const rec = { seguidores: +body.seguidores || 0, views: +body.views || 0, por: s.name || s.username || '', at: new Date().toISOString() };
        await fbPut('gestor/marcas/' + fbKey(marca) + '/semanas/' + fbKey(semana), rec);
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/marca/remove' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el admin elimina marcas' } };
        await fbPut('gestor/config/marcasOcultas/' + fbKey(body.marca), true);
        return { ok: true, data: { ok: true } };
      }
      // ELIMINAR una marca Y TODOS sus datos (libera memoria). Solo admin.
      // Sin confirm => devuelve un preview con lo que se borraría. Con confirm:true => borra.
      if (p === '/api/marca/purgar' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el administrador elimina marcas' } };
        const nombre = String(body.marca || '').trim();
        if (!nombre) return { ok: false, status: 400, data: { error: 'Falta la marca' } };
        const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const nn = norm(nombre);
        // Resolver claves (login) de esta marca: por nombre/usuario en creds, + la fbKey del nombre.
        const [credsCli, credsTeam] = await Promise.all([fbGet('creds').catch(() => ({})), fbGet('db/creds').catch(() => ({}))]);
        const keys = new Set([fbKey(nombre)]);
        [credsCli, credsTeam].forEach(cs => Object.entries(cs || {}).forEach(([u, v]) => { if (v && (norm(v.name) === nn || norm(u) === nn)) keys.add(u); }));
        const hasKey = b => keys.has(b);
        const asArr = x => Array.isArray(x) ? x.filter(Boolean) : (x && typeof x === 'object' ? Object.values(x).filter(Boolean) : []);
        const db = (await fbGet('db').catch(() => ({}))) || {};
        const cycles = asArr(db.cycles), pubs = asArr(db.publications), metrics = asArr(db.metrics), objectives = asArr(db.objectives), pauta = asArr(db.pauta);
        const wm = db.weekMetrics || {};
        const wmKeys = Object.keys(wm).filter(k => hasKey(k.split('__')[0]));
        const piezasObj = (await fbGet('gestor/piezas').catch(() => ({}))) || {};
        const piezaIds = Object.keys(piezasObj).filter(id => norm((piezasObj[id] || {}).marca) === nn);
        const counts = {
          ciclos: cycles.filter(c => hasKey(c.brand)).length,
          publicaciones: pubs.filter(x => hasKey(x.brand)).length,
          metricas: metrics.filter(x => hasKey(x.brand)).length,
          objetivos: objectives.filter(x => hasKey(x.brand)).length,
          pauta: pauta.filter(x => hasKey(x.brand)).length,
          semanas: wmKeys.length,
          piezas: piezaIds.length,
          logins: [...keys].filter(k => (credsCli && credsCli[k]) || (credsTeam && credsTeam[k])).length
        };
        if (!body.confirm) return { ok: true, data: { preview: true, counts } };
        // EJECUTAR el borrado
        await fbPut('db/cycles', cycles.filter(c => !hasKey(c.brand)));
        await fbPut('db/publications', pubs.filter(x => !hasKey(x.brand)));
        await fbPut('db/metrics', metrics.filter(x => !hasKey(x.brand)));
        await fbPut('db/objectives', objectives.filter(x => !hasKey(x.brand)));
        await fbPut('db/pauta', pauta.filter(x => !hasKey(x.brand)));
        for (const k of wmKeys) await fbDelete('db/weekMetrics/' + k).catch(() => {});
        for (const key of keys) {
          await fbDelete('db/brandCfg/' + key).catch(() => {});
          await fbDelete('db/platCfg/' + key).catch(() => {});
          await fbDelete('db/pautaOn/' + key).catch(() => {});
          await fbDelete('db/creds/' + key).catch(() => {});
          await fbDelete('creds/' + key).catch(() => {});
        }
        for (const id of piezaIds) await fbDelete('gestor/piezas/' + id).catch(() => {});
        await fbPut('gestor/config/marcasOcultas/' + fbKey(nombre), true).catch(() => {});
        await fbDelete('gestor/config/marcasExtra/' + fbKey(nombre)).catch(() => {});
        return { ok: true, data: { ok: true, counts } };
      }
      if (p === '/api/marca/add' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el admin agrega marcas' } };
        const nombre = String(body.marca || '').trim();
        if (!nombre) return { ok: false, status: 400, data: { error: 'Falta el nombre de la marca' } };
        const key = fbKey(nombre);
        await fbPut('gestor/config/marcasExtra/' + key, { marca: nombre, sector: String(body.sector || '').trim() });
        await fbDelete('gestor/config/marcasOcultas/' + key).catch(() => {});
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/marca/logos') return { ok: true, data: { logos: await logos() } };
      // @ de Instagram/TikTok de cada cliente (para mostrar el @ real en las tarjetas de marca).
      if (p === '/api/marca/handles') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const [bc, credsCli, credsTeam] = await Promise.all([fbGet('db/brandCfg').catch(() => ({})), fbGet('creds').catch(() => ({})), fbGet('db/creds').catch(() => ({}))]);
        const nameOf = {};
        Object.entries(Object.assign({}, credsCli || {}, credsTeam || {})).forEach(([u, v]) => { if (v && v.type === 'client') nameOf[u] = v.name || u; });
        const items = Object.entries(bc || {}).map(([u, v]) => ({ user: u, name: nameOf[u] || u, instagram: (v && v.instagram) || '', tiktok: (v && v.tiktok) || '' }));
        return { ok: true, data: { items } };
      }
      // Encender / apagar el portal de un cliente. Si se apaga, el cliente no puede entrar.
      if (p === '/api/marca/portal') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const marca = q.get('marca') || body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu) return { ok: true, data: { cu: '', activo: true } };
        if (method === 'POST') {
          const activo = !!body.activo;
          await fbPut('db/brandCfg/' + cu + '/portalActivo', activo);
          _bustPortal();
          return { ok: true, data: { ok: true, cu, activo } };
        }
        const bc = (await fbGet('db/brandCfg/' + cu).catch(() => null)) || {};
        return { ok: true, data: { cu, activo: bc.portalActivo !== false } };
      }
      if (p === '/api/onboarding') {
        const obj = (await fbGet('onboarding').catch(() => null)) || {};
        const altas = Object.entries(obj).map(([id, v]) => ({ id, ...v })).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
        return { ok: true, data: { altas } };
      }
      if (p === '/api/onboarding/remove' && method === 'POST') {
        const s = await sesionActual();
        if (!s) return { ok: false, status: 403, data: { error: 'Sin sesión' } };
        await fbDelete('onboarding/' + String(body.id || '').replace(/[.#$/\[\]]/g, ''));
        return { ok: true, data: { ok: true } };
      }
      // Formularios (typeforms) — admin crea/edita; todo el equipo los lee.
      if (p === '/api/formConfig') {
        const obj = (await fbGet('formConfig').catch(() => null)) || {};
        const forms = Object.entries(obj).map(([id, v]) => ({ ...v, id })).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
        return { ok: true, data: { forms } };
      }
      if (p === '/api/formConfig/save' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el admin edita los formularios' } };
        const f = body.form || {};
        const id = String(f.id || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || ('form-' + Date.now().toString(36));
        const form = {
          id, name: String(f.name || 'Formulario').trim(), title: String(f.title || '').trim(),
          subtitle: String(f.subtitle || '').trim(), banner: String(f.banner || ''), accent: String(f.accent || '#F90000'),
          questions: Array.isArray(f.questions) ? f.questions : [], updatedAt: new Date().toISOString(), updatedBy: s.username || ''
        };
        await fbPut('formConfig/' + id, form);
        return { ok: true, data: { ok: true, form } };
      }
      if (p === '/api/formConfig/remove' && method === 'POST') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el admin borra formularios' } };
        await fbDelete('formConfig/' + String(body.id || '').replace(/[.#$/\[\]]/g, ''));
        return { ok: true, data: { ok: true } };
      }
      if (p === '/api/marca/contexto') {
        const marca = q.get('marca') || body.marca || '';
        const CAMPOS = ['industria', 'pais', 'tipoClientes', 'comunicacion', 'servicios', 'tono', 'publico', 'notas', 'igUser', 'igPauta', 'igLink', 'tiktokUser', 'tiktokPauta', 'tiktokLink', 'linkedinUser', 'linkedinPauta', 'linkedinLink'];
        if (method === 'POST') {
          const prev = (await fbGet('gestor/marcas/' + fbKey(marca) + '/contexto').catch(() => null)) || {};
          const c = {}; CAMPOS.forEach(k => c[k] = (k in body) ? String(body[k] || '').trim() : (prev[k] || ''));
          await fbPut('gestor/marcas/' + fbKey(marca) + '/contexto', c);
          return { ok: true, data: { ok: true } };
        }
        const saved = (await fbGet('gestor/marcas/' + fbKey(marca) + '/contexto').catch(() => null)) || {};
        const c = {}; CAMPOS.forEach(k => c[k] = saved[k] || '');
        c.completo = !!(c.industria && c.servicios && c.tono);
        return { ok: true, data: c };
      }
      // Configuración del ciclo por marca (pactado) + realizado automático (desde el flujo).
      if (p === '/api/marca/ciclo') {
        const marca = q.get('marca') || body.marca || '';
        if (method === 'POST') {
          const s = await sesionActual();
          if (!esEstrategiaOAdmin(s)) return { ok: false, status: 403, data: { error: 'Solo Admin o Estrategia editan el ciclo' } };
          const c = {
            periodo: String(body.periodo || '').trim(), inicio: body.inicio || '', fin: body.fin || '',
            pactado: { reels: +body.reels || 0, carruseles: +body.carruseles || 0, posts: +body.posts || 0, banners: +body.banners || 0, historias: +body.historias || 0 }
          };
          await fbPut('gestor/marcas/' + fbKey(marca) + '/ciclo', c);
          // Puente al PORTAL DEL CLIENTE: crea/activa el ciclo en db/cycles para que el cliente lo vea.
          let cuActivado = '';
          try {
            const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
            const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
            const creds = Object.assign({}, credsCli || {}, credsTeam || {});
            const km = norm(marca); let cu = '';
            Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
            if (cu) {
              // SEGURIDAD: NO usar .catch(()=>null) aquí. Si la lectura falla, debe lanzar y abortar
              // (lo atrapa el try de abajo) en vez de reescribir db/cycles con un array vacío y borrar todo.
              const raw = await fbGet('db/cycles');
              let arr = (Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : [])).filter(Boolean);
              // Buscar un ciclo del cliente que coincida por nombre/periodo o por fecha de inicio; si no, crear.
              let cyc = arr.find(x => x.brand === cu && ((x.name && c.periodo && norm(x.name) === norm(c.periodo)) || (x.start && c.inicio && x.start === c.inicio)));
              arr.forEach(x => { if (x.brand === cu && x.status === 'active') x.status = 'past'; }); // solo uno activo
              if (!cyc) { cyc = { id: 'cyc_' + uid(), brand: cu, metrics: {} }; arr.push(cyc); }
              Object.assign(cyc, { brand: cu, name: c.periodo || cyc.name || 'Ciclo', start: c.inicio || cyc.start || '', end: c.fin || cyc.end || '', status: 'active', reels: c.pactado.reels, carruseles: c.pactado.carruseles, posts: c.pactado.posts, historias: c.pactado.historias, banners: c.pactado.banners });
              await fbPut('db/cycles', arr);
              // Si el cliente aún no tiene plataformas, deja Instagram activa para que vea contenido.
              const pc = await fbGet('db/platCfg').catch(() => null);
              if (!pc || !pc[cu]) await fbPut('db/platCfg/' + cu, { Instagram: true, TikTok: false, YouTube: false, LinkedIn: false });
              cuActivado = cu;
            }
            return { ok: true, data: { ok: true, cliente: cuActivado, avisoCliente: cuActivado ? '' : 'La marca no está enlazada a una cuenta de cliente; el ciclo se guardó para el equipo pero no se activó en ningún portal de cliente. Revisa el usuario del cliente en Configuración.' } };
          } catch (e) {
            return { ok: true, data: { ok: true, cliente: '', avisoCliente: 'El ciclo del equipo se guardó, pero no se pudo activar en el portal del cliente: ' + String(e.message || e) } };
          }
        }
        const cfg = (await fbGet('gestor/marcas/' + fbKey(marca) + '/ciclo').catch(() => null)) || { periodo: '', inicio: '', fin: '', pactado: { reels: 0, carruseles: 0, posts: 0, banners: 0, historias: 0 } };
        const all = await piezasAll();
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const km = norm(marca);
        const mine = all.filter(x => x && x.marca && (norm(x.marca) === km || (km && norm(x.marca).indexOf(km) >= 0) || (km && km.indexOf(norm(x.marca)) >= 0)));
        // Resolver el cliente y su CICLO ACTIVO para contar por la ETIQUETA de ciclo (asignación manual).
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {}); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        let activeCycId = '';
        let dbPubs = [];
        if (cu) {
          const [cyclesRaw, pubsRaw] = await Promise.all([fbGet('db/cycles').catch(() => null), fbGet('db/publications').catch(() => null)]);
          const cyclesArr = (Array.isArray(cyclesRaw) ? cyclesRaw : Object.values(cyclesRaw || {})).filter(c => c && c.brand === cu);
          const act = cyclesArr.find(c => c.status === 'active');
          activeCycId = act ? act.id : '';
          dbPubs = (Array.isArray(pubsRaw) ? pubsRaw : Object.values(pubsRaw || {})).filter(Boolean).filter(x => x.brand === cu && x.status === 'published');
        }
        if (activeCycId) {
          const cnt = contarCicloTag(activeCycId, mine, dbPubs);
          cfg.realizado = { reels: cnt.reels, carruseles: cnt.carruseles, posts: cnt.posts, banners: cnt.banners, historias: cnt.historias };
          cfg.cicloId = activeCycId;
        } else {
          // Sin ciclo activo enlazado: cae al conteo simple de publicadas (para no quedar en 0).
          const pub = mine.filter(x => x.etapa === 'publicada' && !x.origenCliente);
          cfg.realizado = {
            reels: pub.filter(x => x.tipo === 'Reel').length, carruseles: pub.filter(x => x.tipo === 'Carrusel').length,
            posts: pub.filter(x => x.tipo === 'Post').length, banners: pub.filter(x => x.tipo === 'Banner').length,
            historias: pub.filter(x => x.tipo === 'Historia').length
          };
        }
        return { ok: true, data: cfg };
      }
      if (p === '/api/marca/cliente') {
        // Cambio de contraseña del cliente. Lo puede hacer el admin, Michelle y Vero (con el código 2020 en la interfaz).
        const s = await sesionActual();
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const quien = norm((s && s.name) || '') + '|' + norm((s && s.username) || '');
        const puede = s && (s.role === 'admin' || (s.esEquipo && /michelle|vero/.test(quien)));
        if (!puede) return { ok: false, status: 403, data: { error: 'No autorizado para cambiar contraseñas de clientes' } };
        const marca = q.get('marca') || body.marca || '';
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const km = norm(marca);
        let cu = '';
        const buscar = obj => Object.entries(obj || {}).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        buscar(credsCli); buscar(credsTeam);
        if (!cu) return { ok: true, data: { usuario: '', pass: '' } };
        const cur = (credsCli[cu] && credsCli[cu].pass) || (credsTeam[cu] && credsTeam[cu].pass) || '';
        if (method === 'POST') {
          const nueva = String(body.newPass || '');
          if (nueva.length < 6) return { ok: false, status: 400, data: { error: 'La contraseña debe tener 6 o más caracteres' } };
          // Usa la contraseña actual GUARDADA o, si no la tenemos, la que el admin escriba en "contraseña actual".
          const actual = cur || String(body.currentPass || '');
          if (!_secondary) return { ok: false, status: 400, data: { error: 'No disponible en este navegador. Reintenta o restablécela en la consola de Firebase.' } };
          if (!actual) return { ok: false, status: 400, data: { error: 'No tenemos guardada la contraseña actual de este cliente. Escríbela en el campo "Contraseña actual" para poder cambiarla.' } };
          try {
            await _secondary.auth().signInWithEmailAndPassword(cu + EMAIL_DOM, actual);
            await _secondary.auth().currentUser.updatePassword(nueva);
            await _secondary.auth().signOut();
          } catch (e) {
            try { await _secondary.auth().signOut(); } catch (_) {}
            const code = (e && (e.code || e.message)) || '';
            const msg = /wrong-password|invalid-credential|invalid-login/i.test(String(code))
              ? 'La contraseña ACTUAL no es correcta. Escribe la contraseña actual del cliente en "Contraseña actual".'
              : 'No se pudo cambiar: ' + code;
            return { ok: false, status: 400, data: { error: msg } };
          }
          // Guardar la nueva en ambos stores (y crearla si no existía) para que el próximo cambio sea automático.
          await fbPut('db/creds/' + cu + '/pass', nueva).catch(() => {});
          if (credsCli[cu]) await fbPut('creds/' + cu + '/pass', nueva).catch(() => {});
          return { ok: true, data: { ok: true, pass: nueva } };
        }
        return { ok: true, data: { usuario: cu, pass: cur } };
      }
      // Logo de la marca para el PORTAL DEL CLIENTE (fondo claro/oscuro). Cualquiera del equipo puede cambiarlo.
      // Se guarda en db/brandCfg[cu].logoLight/logoDark (lo que lee el cliente) y se refleja en gestor para el Team.
      if (p === '/api/marca/logo') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const marca = q.get('marca') || body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (method === 'POST') {
          const patch = {};
          if (typeof body.logoLight === 'string') patch.logoLight = body.logoLight; // logo para fondo CLARO (suele ser oscuro)
          if (typeof body.logoDark === 'string') patch.logoDark = body.logoDark;    // logo para fondo OSCURO (suele ser claro)
          if (typeof body.instagram === 'string') patch.instagram = body.instagram.replace(/^@/, '').trim();
          if (typeof body.tiktok === 'string') patch.tiktok = body.tiktok.replace(/^@/, '').trim();
          if (!Object.keys(patch).length) return { ok: false, status: 400, data: { error: 'Nada que guardar' } };
          const mk = fbKey(marca);
          // FUENTE ÚNICA: los logos se guardan SIEMPRE por marca en gestor (funciona con o sin cliente).
          if (patch.logoLight != null) { await fbPut('gestor/marcas/' + mk + '/logoLight', patch.logoLight); await fbPut('gestor/marcas/' + mk + '/logo', patch.logoLight).catch(() => {}); }
          if (patch.logoDark != null) await fbPut('gestor/marcas/' + mk + '/logoDark', patch.logoDark);
          // Espejo al portal del CLIENTE (si está vinculado) — logos y @.
          if (cu) { for (const k of Object.keys(patch)) await fbPut('db/brandCfg/' + cu + '/' + k, patch[k]); }
          _bustPortal(); // que el logo nuevo se vea de inmediato (no la caché de 5 min)
          const soloTeam = !cu && (patch.logoLight != null || patch.logoDark != null);
          return { ok: true, data: { ok: true, cliente: cu, avisoCliente: soloTeam ? 'Logo guardado. Esta marca aún no tiene portal de cliente; cuando lo tenga, lo verá automáticamente.' : '' } };
        }
        const g = (await fbGet('gestor/marcas/' + fbKey(marca)).catch(() => null)) || {};
        const bc = cu ? ((await fbGet('db/brandCfg/' + cu).catch(() => null)) || {}) : {};
        return { ok: true, data: { cliente: cu, logoLight: g.logoLight || bc.logoLight || '', logoDark: g.logoDark || bc.logoDark || '', instagram: bc.instagram || '', tiktok: bc.tiktok || '' } };
      }
      // Campañas de pauta de una marca (resumen que ve el cliente en su pestaña Pauta). Solo el equipo.
      if (p === '/api/marca/pauta') {
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const marca = q.get('marca') || body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu) { if (method === 'POST') return { ok: false, status: 400, data: { error: 'La marca no tiene portal de cliente vinculado. Créalo primero para cargar su pauta.' } }; return { ok: true, data: { cu: '', cycles: [], pauta: [] } }; }
        // SEGURIDAD: sin .catch — si la lectura falla, se lanza y la petición devuelve error,
        // en vez de reescribir db/pauta con un array vacío (que borraría toda la pauta).
        const pautaRaw = await fbGet('db/pauta');
        let arr = (Array.isArray(pautaRaw) ? pautaRaw : (pautaRaw && typeof pautaRaw === 'object' ? Object.values(pautaRaw) : [])).filter(Boolean);
        if (method === 'POST') {
          if (body.remove) { arr = arr.filter(x => x && x.id !== body.remove); await fbPut('db/pauta', arr); return { ok: true, data: { ok: true } }; }
          if (!body.cycle) return { ok: false, status: 400, data: { error: 'Selecciona un ciclo' } };
          const N = v => +v || 0;
          const rec = { id: body.id || ('pa' + Date.now()), brand: cu, cycle: String(body.cycle), platform: String(body.platform || ''), period: String(body.period || ''), tipo: String(body.tipo || ''),
            investment: N(body.investment), days: N(body.days), reach: N(body.reach), impressions: N(body.impressions), frequency: N(body.frequency), clicks: N(body.clicks), ctr: N(body.ctr), conversions: N(body.conversions), cpc: N(body.cpc), anuncios: N(body.anuncios), alcance_pauta: N(body.alcance_pauta), resultados: String(body.resultados || '') };
          const i = arr.findIndex(x => x && x.id === rec.id);
          if (i >= 0) arr[i] = rec; else arr.push(rec);
          await fbPut('db/pauta', arr);
          await fbPut('db/pautaOn/' + cu, true).catch(() => {});
          return { ok: true, data: { ok: true, rec } };
        }
        const cyclesRaw = await fbGet('db/cycles').catch(() => null);
        const cycles = (Array.isArray(cyclesRaw) ? cyclesRaw : Object.values(cyclesRaw || {})).filter(c => c && c.brand === cu)
          .map(c => ({ id: c.id, name: c.name || c.id, status: c.status })).sort((a, b) => (a.status === 'active' && b.status !== 'active') ? -1 : (b.status === 'active' && a.status !== 'active') ? 1 : 0);
        const pauta = arr.filter(x => x && x.brand === cu);
        return { ok: true, data: { cu, cycles, pauta } };
      }
      // Panel de admin: todas las marcas/clientes con su acceso (usuario + contraseña) y logo, para editar por tarjetas.
      if (p === '/api/admin/accesos') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el administrador' } };
        const [credsTeam, credsCli, brandCfgRaw] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({})), fbGet('db/brandCfg').catch(() => ({}))]);
        const all = Object.assign({}, credsCli || {}, credsTeam || {});
        const bc = brandCfgRaw || {};
        const items = [];
        Object.entries(all).forEach(([u, v]) => {
          if (!v || v.type !== 'client') return;
          const b = bc[u] || {};
          const pass = (credsCli && credsCli[u] && credsCli[u].pass) || (credsTeam && credsTeam[u] && credsTeam[u].pass) || '';
          items.push({ usuario: u, name: v.name || u, pass, logoLight: b.logoLight || '', logoDark: b.logoDark || '', instagram: b.instagram || '', tiktok: b.tiktok || '' });
        });
        items.sort((a, b2) => String(a.name).localeCompare(String(b2.name)));
        return { ok: true, data: { items } };
      }
      // Limpieza de métricas viejas: elimina ciclos (y sus publicaciones y métricas semanales)
      // ANTERIORES a una fecha de corte. GET = vista previa (no borra). POST con confirm = borra. Solo admin.
      if (p === '/api/marca/limpiar-ciclos') {
        const s = await sesionActual();
        if (!s || s.role !== 'admin') return { ok: false, status: 403, data: { error: 'Solo el administrador' } };
        const marca = q.get('marca') || body.marca || '';
        const cutoff = String(body.cutoff || q.get('cutoff') || '2026-09-01');
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu) return { ok: false, status: 400, data: { error: 'La marca no tiene portal de cliente.' } };
        const [cyclesRaw, pubsRaw, wmRaw] = await Promise.all([fbGet('db/cycles').catch(() => null), fbGet('db/publications').catch(() => null), fbGet('db/weekMetrics').catch(() => null)]);
        const cyclesArr = (Array.isArray(cyclesRaw) ? cyclesRaw : Object.values(cyclesRaw || {})).filter(Boolean);
        const pubsArr = (Array.isArray(pubsRaw) ? pubsRaw : Object.values(pubsRaw || {})).filter(Boolean);
        const wm = wmRaw || {};
        // Ciclos a borrar: de esta marca y ENTERAMENTE antes del corte (su fin < corte). Los que tocan sept+ se conservan.
        const toDelete = cyclesArr.filter(c => c.brand === cu && String(c.end || c.start || '') && String(c.end || c.start) < cutoff);
        const delIds = new Set(toDelete.map(c => c.id));
        const pubsDel = pubsArr.filter(x => x.brand === cu && (delIds.has(x.cycle) || (!x.cycle && String(x.date || '') && String(x.date) < cutoff)));
        const wmKeys = Object.keys(wm).filter(k => k.indexOf(cu + '__') === 0 && [...delIds].some(id => k.indexOf(cu + '__' + id + '__') === 0));
        const resumen = { cu, cutoff, ciclos: toDelete.map(c => ({ id: c.id, name: c.name, start: c.start, end: c.end })), publicaciones: pubsDel.length, semanas: wmKeys.length };
        if (method !== 'POST' || !body.confirm) return { ok: true, data: Object.assign({ preview: true }, resumen) };
        // EJECUTA (irreversible): conserva todo MENOS lo marcado.
        if (toDelete.length) await fbPut('db/cycles', cyclesArr.filter(c => !delIds.has(c.id)));
        if (pubsDel.length) await fbPut('db/publications', pubsArr.filter(x => !pubsDel.includes(x)));
        for (const k of wmKeys) await fbDelete('db/weekMetrics/' + k).catch(() => {});
        return { ok: true, data: { ok: true, ciclos: toDelete.length, publicaciones: pubsDel.length, semanas: wmKeys.length } };
      }
      if (p === '/api/marca/wm') {
        // Métricas semanales (seguidores/vistas) conectadas al portal del cliente: db/weekMetrics[CU__ciclo__plat][semana].
        const s = await sesionActual();
        if (!s || !s.esEquipo) return { ok: false, status: 403, data: { error: 'Solo el equipo' } };
        const marca = q.get('marca') || body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca);
        // Encontrar el usuario (CU) del cliente cuyo nombre coincide con la marca (en cualquiera de los dos stores).
        let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (method === 'POST') {
          if (!cu || !body.cycle || !body.week) return { ok: false, status: 400, data: { error: 'Falta cliente, ciclo o semana' } };
          const plat = body.plat || 'Instagram';
          const key = cu + '__' + body.cycle + '__' + plat;
          const rec = { weekDate: body.weekDate || '', followers: +body.followers || 0, views: +body.views || 0 };
          await fbPut('db/weekMetrics/' + fbKey(key) + '/' + (+body.week), rec);
          return { ok: true, data: { ok: true } };
        }
        if (!cu) return { ok: true, data: { cu: '', cycles: [], plats: ['Instagram'], weekMetrics: {} } };
        const [cyclesRaw, wmRaw, platCfg] = await Promise.all([
          fbGet('db/cycles').catch(() => null), fbGet('db/weekMetrics').catch(() => null), fbGet('db/platCfg').catch(() => null)
        ]);
        const cycles = (Array.isArray(cyclesRaw) ? cyclesRaw : Object.values(cyclesRaw || {})).filter(c => c && c.brand === cu)
          .map(c => ({ id: c.id, name: c.name, start: c.start, end: c.end, status: c.status })).sort((a, b) => String(a.start || a.id).localeCompare(String(b.start || b.id)));
        const platsObj = (platCfg && platCfg[cu]) || {};
        const plats = Object.keys(platsObj).filter(k => platsObj[k]);
        return { ok: true, data: { cu, cycles, plats: plats.length ? plats : ['Instagram'], weekMetrics: wmRaw || {} } };
      }
      // Todos los ciclos del cliente de esta marca (para las tarjetas por ciclo en el Team)
      if (p === '/api/marca/ciclos') {
        const marca = q.get('marca') || body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca);
        let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu) return { ok: true, data: { cu: '', cycles: [] } };
        const [cyclesRaw, objsRaw, pubsRaw, wmRaw] = await Promise.all([
          fbGet('db/cycles').catch(() => null), fbGet('db/objectives').catch(() => null), fbGet('db/publications').catch(() => null), fbGet('db/weekMetrics').catch(() => null)
        ]);
        const objectives = (Array.isArray(objsRaw) ? objsRaw : Object.values(objsRaw || {})).filter(Boolean);
        const pubs = (Array.isArray(pubsRaw) ? pubsRaw : Object.values(pubsRaw || {})).filter(Boolean).filter(x => x.brand === cu && x.status === 'published');
        // Piezas del EQUIPO de esta marca (la fuente real del contenido; se cuenta por etiqueta de ciclo).
        const allPz = await piezasAll();
        const minePz = allPz.filter(x => x && x.marca && (norm(x.marca) === km || (km && norm(x.marca).indexOf(km) >= 0) || (km && km.indexOf(norm(x.marca)) >= 0)));
        const wm = wmRaw || {};
        const cyclesArr = (Array.isArray(cyclesRaw) ? cyclesRaw : Object.values(cyclesRaw || {})).filter(c => c && c.brand === cu);
        const hoyISO = new Date().toISOString().slice(0, 10);
        const cycles = cyclesArr.map(cyc => {
          // Balance de métricas: views = suma de todas las semanas/plataformas del ciclo;
          // seguidores al cierre = suma, por plataforma, del último dato semanal con seguidores.
          let totalViews = 0; const platLatest = {}; const pref = cu + '__' + cyc.id + '__';
          Object.keys(wm).forEach(k => {
            if (k.indexOf(pref) !== 0) return;
            const plat = k.slice(pref.length); const weeks = wm[k] || {};
            Object.keys(weeks).forEach(wn => {
              const w = weeks[wn] || {}; const n = +wn;
              totalViews += (+w.views || 0);
              if (+w.followers > 0 && (!platLatest[plat] || n >= platLatest[plat].n)) platLatest[plat] = { n, f: +w.followers };
            });
          });
          const closeFollowers = Object.values(platLatest).reduce((s, x) => s + x.f, 0);
          const goals = { reels: +cyc.reels || 0, carruseles: +cyc.carruseles || 0, posts: +cyc.posts || 0, historias: +cyc.historias || 0, videos: +cyc.videos || 0, shorts: +cyc.shorts || 0 };
          const cobjs = objectives.filter(o => o.brand === cu && o.cycle === cyc.id);
          if (cobjs.length) { const s = { reels: 0, carruseles: 0, posts: 0, historias: 0 }; cobjs.forEach(o => { s.reels += +o.reels || 0; s.carruseles += +o.carruseles || 0; s.posts += +o.posts || 0; s.historias += +o.stories || 0; }); if (s.reels) goals.reels = s.reels; if (s.carruseles) goals.carruseles = s.carruseles; if (s.posts) goals.posts = s.posts; if (s.historias) goals.historias = s.historias; }
          const metaCreativos = goals.reels + goals.carruseles + goals.posts + goals.videos + goals.shorts;
          // Realizado por ETIQUETA de ciclo (asignación manual), desde gestor/piezas + histórico, sin duplicar.
          const cnt = contarCicloTag(cyc.id, minePz, pubs);
          const creativosPub = cnt.creativos;
          const histPub = cnt.historias;
          const pct = metaCreativos ? Math.min(100, Math.round(creativosPub / metaCreativos * 100)) : (creativosPub ? 100 : 0);
          const activo = cyc.status === 'active' || (cyc.start && cyc.end && cyc.start <= hoyISO && hoyISO <= cyc.end);
          return { id: cyc.id, name: cyc.name || cyc.id, start: cyc.start || '', end: cyc.end || '', status: cyc.status || (activo ? 'active' : ''), activo,
            reels: goals.reels, carruseles: goals.carruseles, posts: goals.posts,
            metaCreativos, creativosPub, metaHist: goals.historias, histPub, pct, totalViews, closeFollowers };
        }).sort((a, b) => (a.activo && !b.activo) ? -1 : (b.activo && !a.activo) ? 1 : String(b.start || '').localeCompare(String(a.start || '')));
        return { ok: true, data: { cu, cycles } };
      }
      // Editar un ciclo del cliente (nombre, fechas arbitrarias y metas). Las fechas mandan: un ciclo puede cruzar meses.
      if (p === '/api/marca/ciclo/guardar' && method === 'POST') {
        const marca = body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu || !body.id) return { ok: false, status: 400, data: { error: 'Falta cliente o ciclo' } };
        if (body.start && body.end && body.start > body.end) return { ok: false, status: 400, data: { error: 'La fecha de inicio no puede ser posterior a la de fin.' } };
        const upd = {};
        ['name', 'start', 'end', 'status'].forEach(k => { if (body[k] != null && body[k] !== '') upd[k] = String(body[k]); });
        ['reels', 'carruseles', 'posts', 'historias'].forEach(k => { if (body[k] != null && body[k] !== '') upd[k] = +body[k] || 0; });
        const raw = await fbGet('db/cycles').catch(() => null);
        if (Array.isArray(raw)) {
          const i = raw.findIndex(c => c && c.id === body.id && c.brand === cu);
          if (i < 0) return { ok: false, status: 404, data: { error: 'Ciclo no encontrado' } };
          raw[i] = Object.assign({}, raw[i], upd);
          await fbPut('db/cycles', raw);
        } else if (raw && typeof raw === 'object') {
          const k = Object.keys(raw).find(x => raw[x] && raw[x].id === body.id && raw[x].brand === cu);
          if (!k) return { ok: false, status: 404, data: { error: 'Ciclo no encontrado' } };
          raw[k] = Object.assign({}, raw[k], upd);
          await fbPut('db/cycles/' + k, raw[k]);
        } else return { ok: false, status: 404, data: { error: 'Sin ciclos' } };
        return { ok: true, data: { ok: true } };
      }
      // Elimina un ciclo del cliente (solo Admin o Estrategia). Si era el activo, deja activo el ciclo más reciente restante.
      if (p === '/api/marca/ciclo/eliminar' && method === 'POST') {
        const s = await sesionActual();
        if (!esEstrategiaOAdmin(s)) return { ok: false, status: 403, data: { error: 'Solo Admin o Estrategia eliminan ciclos' } };
        const marca = body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca); let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu || !body.id) return { ok: false, status: 400, data: { error: 'Falta cliente o ciclo' } };
        const raw = await fbGet('db/cycles').catch(() => null);
        let arr = (Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : [])).filter(Boolean);
        const objetivo = arr.find(c => c && c.id === body.id && c.brand === cu);
        if (!objetivo) return { ok: false, status: 404, data: { error: 'Ciclo no encontrado' } };
        const eraActivo = objetivo.status === 'active';
        arr = arr.filter(c => !(c && c.id === body.id && c.brand === cu));
        // Si borramos el activo, reactivar el ciclo restante más reciente (por fecha de inicio) de esa marca.
        if (eraActivo) {
          const restantes = arr.filter(c => c && c.brand === cu).sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
          if (restantes.length) restantes[0].status = 'active';
        }
        await fbPut('db/cycles', arr);
        return { ok: true, data: { ok: true } };
      }
      // Plataformas habilitadas + pauta de la marca → lo que VE el cliente en /clientes/
      if (p === '/api/marca/plataformas') {
        const marca = q.get('marca') || body.marca || '';
        const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
        const [credsTeam, credsCli] = await Promise.all([fbGet('db/creds').catch(() => ({})), fbGet('creds').catch(() => ({}))]);
        const creds = Object.assign({}, credsCli || {}, credsTeam || {});
        const km = norm(marca);
        let cu = '';
        Object.entries(creds).forEach(([u, v]) => { if (!cu && v && v.type === 'client' && (norm(v.name) === km || norm(u) === km || (km && norm(v.name).indexOf(km) >= 0) || (km && km.indexOf(norm(v.name)) >= 0))) cu = u; });
        if (!cu) return { ok: true, data: { cu: '', plats: { Instagram: true, TikTok: false, YouTube: false, LinkedIn: false }, pauta: false, drive: '' } };
        if (method === 'POST') {
          const plats = { Instagram: !!body.Instagram, TikTok: !!body.TikTok, YouTube: !!body.YouTube, LinkedIn: !!body.LinkedIn };
          await fbPut('db/platCfg/' + cu, plats);
          await fbPut('db/pautaOn/' + cu, !!body.pauta);
          if (body.drive != null) await fbPut('db/driveCfg/' + cu, String(body.drive || '').trim());
          return { ok: true, data: { ok: true, cu } };
        }
        const [platCfg, pautaOn, driveCfg] = await Promise.all([fbGet('db/platCfg').catch(() => null), fbGet('db/pautaOn').catch(() => null), fbGet('db/driveCfg').catch(() => null)]);
        const plats = (platCfg && platCfg[cu]) || { Instagram: true, TikTok: false, YouTube: false, LinkedIn: false };
        return { ok: true, data: { cu, plats: { Instagram: !!plats.Instagram, TikTok: !!plats.TikTok, YouTube: !!plats.YouTube, LinkedIn: !!plats.LinkedIn }, pauta: !!(pautaOn && pautaOn[cu]), drive: (driveCfg && driveCfg[cu]) || '' } };
      }
      if (p === '/api/marca/aprendizaje') {
        const marca = q.get('marca') || body.marca || '';
        if (method === 'POST') { const item = { id: uid(), kind: body.kind || 'nota', texto: String(body.texto || '').trim(), fuente: body.fuente || '', at: new Date().toISOString() }; await fbPut('gestor/marcas/' + fbKey(marca) + '/aprendizaje/' + item.id, item); return { ok: true, data: { ok: true, item } }; }
        const obj = (await fbGet('gestor/marcas/' + fbKey(marca) + '/aprendizaje').catch(() => null)) || {};
        return { ok: true, data: { entries: Object.values(obj).sort((a, b) => (b.at || '').localeCompare(a.at || '')) } };
      }
      if (p === '/api/marca/aprendizaje/remove' && method === 'POST') { await fbDelete('gestor/marcas/' + fbKey(body.marca) + '/aprendizaje/' + body.id); return { ok: true, data: { ok: true } }; }
      if (p === '/api/marca/aprendizaje/buscar' && method === 'POST') { return { ok: true, data: { ok: true, agregados: 0, entries: [] } }; } // fase IA
      // Tarjetas de estrategia: texto libre con formato (HTML) + fotos embebidas. Por marca.
      if (p === '/api/marca/estnota') {
        const marca = q.get('marca') || body.marca || '';
        if (method === 'POST') {
          const html = String(body.html || '').trim();
          if (!html) return { ok: false, status: 400, data: { error: 'La tarjeta está vacía' } };
          const id = body.id || uid();
          const prev = body.id ? ((await fbGet('gestor/marcas/' + fbKey(marca) + '/estnotas/' + id).catch(() => null)) || {}) : {};
          const item = { id, html, titulo: String(body.titulo || '').trim(), fecha: body.fecha || prev.fecha || '', cliente: body.cliente !== false, at: prev.at || new Date().toISOString(), editAt: new Date().toISOString() };
          await fbPut('gestor/marcas/' + fbKey(marca) + '/estnotas/' + id, item);
          return { ok: true, data: { ok: true, item } };
        }
        const obj = (await fbGet('gestor/marcas/' + fbKey(marca) + '/estnotas').catch(() => null)) || {};
        return { ok: true, data: { entries: Object.values(obj).sort((a, b) => (b.at || '').localeCompare(a.at || '')) } };
      }
      if (p === '/api/marca/estnota/remove' && method === 'POST') { await fbDelete('gestor/marcas/' + fbKey(body.marca) + '/estnotas/' + body.id); return { ok: true, data: { ok: true } }; }

      // ---- Métricas / Pauta ----
      if (p === '/api/metricas') return { ok: true, data: await metricas(q.get('refresh') === '1') };
      if (p === '/api/pauta') return { ok: true, data: await pauta(q.get('refresh') === '1') };
      if (p === '/api/pauta/moneda' && method === 'POST') { const cfg = { moneda: body.moneda === 'USD' ? 'USD' : 'COP', trm: parseInt(body.trm, 10) || 4000 }; await fbPut('gestor/config/pauta', cfg); return { ok: true, data: cfg }; }
      if (p === '/api/metricas/analisis' && method === 'POST') {
        try {
          const system = 'Eres analista de contenido de Versus Studio. Analizas rendimiento y das recomendaciones accionables en español. Respondes SOLO con JSON válido.';
          const prompt = `Analiza el rendimiento de la marca "${body.marca}". Mediana de views: ${body.medianaViews}. Mejores: ${JSON.stringify((body.mejores || []).map(x => ({ desc: x.desc, views: x.views })))}. Peores: ${JSON.stringify((body.peores || []).map(x => ({ desc: x.desc, views: x.views })))}.\nDevuelve SOLO JSON: {"diagnostico":"2-3 frases","que_repetir":[".."],"que_evitar":[".."],"acciones":["3 acciones concretas"]}`;
          const json = extractJSON(await callGemini(system, prompt));
          if (json) return { ok: true, data: { source: 'ia', ...json } };
        } catch (_) {}
        return { ok: true, data: aiDemoAnalisis(body) };
      }

      // ---- Archivos (Drive link + subida a fase posterior con Storage) ----
      if (p === '/api/archivos/marca') {
        const marca = q.get('m') || '';
        const e = (await fbGet('gestor/marcas/' + fbKey(marca) + '/archivos').catch(() => null)) || { drive: '', files: {} };
        return { ok: true, data: { marca, drive: e.drive || '', files: Object.values(e.files || {}) } };
      }
      if (p === '/api/archivos/drive' && method === 'POST') { await fbPut('gestor/marcas/' + fbKey(body.marca) + '/archivos/drive', String(body.url || '').trim()); return { ok: true, data: { ok: true } }; }
      if (p === '/api/archivos/upload' && method === 'POST') {
        const s = await sesionActual();
        if (!s) return { ok: false, status: 403, data: { error: 'Sin sesión' } };
        const marca = String(body.marca || '').trim();
        const data64 = String(body.dataBase64 || '');
        if (!marca || !data64) return { ok: false, status: 400, data: { error: 'Falta la marca o el archivo' } };
        if (data64.length > 900000) return { ok: false, status: 400, data: { error: 'Archivo muy pesado (máx ~650KB). Sube una imagen más liviana o usa el link de Drive.' } };
        const id = uid();
        const rec = { id, tipo: body.tipo || 'files', name: String(body.name || 'archivo'), mime: body.mime || '', size: data64.length, data: data64, by: s.name || s.username || '', at: new Date().toISOString() };
        await fbPut('gestor/marcas/' + fbKey(marca) + '/archivos/files/' + id, rec);
        if ((body.tipo || '') === 'logo') await fbPut('gestor/marcas/' + fbKey(marca) + '/logo', data64);
        return { ok: true, data: { ok: true, id } };
      }
      if (p === '/api/archivos/remove' && method === 'POST') { await fbDelete('gestor/marcas/' + fbKey(body.marca || '') + '/archivos/files/' + body.id).catch(() => {}); return { ok: true, data: { ok: true } }; }

      // ---- Gestión / IA (fases posteriores) ----
      if (p === '/api/captions' && method === 'POST') {
        const tema = body.topic || body.tema || '';
        try {
          const bloque = await marcaBloque(body.marca);
          const system = 'Eres el director de contenido de Versus Studio, experto en captions que venden. Escribes en español, sin relleno ni frases genéricas. Respondes SOLO con JSON válido.' + JSON_RULE;
          const prompt = `Escribe 3 captions PROFESIONALES y distintos entre sí para ${body.platform || 'instagram'} sobre "${tema}".${bloque}${platGuide(body.platform)}\nCada uno con un ángulo diferente y adaptado a esta plataforma. Devuelve SOLO JSON: {"captions":[{"angulo":"nombre corto","primera_linea":"gancho","texto":"caption listo para pegar, máx 45 palabras","hashtags":["#.."],"por_que_funciona":"1 frase"}]}`;
          const json = extractJSON(await callGemini(system, prompt));
          if (json && json.captions) return { ok: true, data: { source: 'ia', captions: json.captions.slice(0, 3) } };
        } catch (_) {}
        return { ok: true, data: aiDemo('/api/captions', body) };
      }
      if (p === '/api/historias' && method === 'POST') {
        const tema = body.tema || body.topic || '';
        try {
          const bloque = await marcaBloque(body.marca);
          const system = 'Eres estratega de HISTORIAS (stories) de Instagram en Versus Studio. Diseñas secuencias que enganchan, con objetivo por frame y elementos interactivos. Español. SOLO JSON válido.' + JSON_RULE;
          const prompt = `Diseña una secuencia de 4-6 historias (stories) para ${body.platform || 'instagram'} sobre "${tema}".${bloque}${platGuide(body.platform)}\nEl primer frame frena el dedo; cierra con acción. Devuelve SOLO JSON: {"historias":[{"frame":1,"texto":"lo que va escrito","elemento":"encuesta/pregunta/quiz/link o ''","objetivo":"qué logra"}]}`;
          const json = extractJSON(await callGemini(system, prompt));
          if (json && json.historias) return { ok: true, data: { source: 'ia', historias: json.historias.slice(0, 6) } };
        } catch (_) {}
        return { ok: true, data: aiDemo('/api/historias', body) };
      }
      if (p === '/api/ideas' && method === 'POST') {
        const tema = body.topic || body.tema || '';
        try {
          const bloque = await marcaBloque(body.marca);
          const system = 'Eres estratega de contenido de Versus Studio. Generas ideas de contenido con gancho y estructura. Español. SOLO JSON válido.' + JSON_RULE;
          const prompt = `Genera 5 ideas de contenido sobre "${tema}" para ${body.platform || 'instagram'}.${bloque}${platGuide(body.platform)}\nAdapta formato y ángulo a esta plataforma. Devuelve SOLO JSON: {"ideas":[{"titulo":"","hook":"","estructura":"","formato":"Reel/Carrusel/Post","por_que_funciona":"","cta":""}]}`;
          const json = extractJSON(await callGemini(system, prompt));
          if (json && json.ideas) return { ok: true, data: { source: 'ia', ideas: json.ideas.slice(0, 6) } };
        } catch (_) {}
        return { ok: true, data: aiDemo('/api/ideas', body) };
      }
      if (p === '/api/hashtags' && method === 'POST') {
        const tema = body.topic || body.tema || '';
        try {
          const bloque = await marcaBloque(body.marca);
          const system = 'Eres estratega de hashtags de Versus Studio. Español. SOLO JSON válido.' + JSON_RULE;
          const prompt = `Analiza hashtags y palabras clave para "${tema}" (${body.platform || 'instagram'}).${bloque}${platGuide(body.platform)}\nDevuelve SOLO JSON: {"estrategia":"1-2 frases","grupos":{"amplios":[{"tag":"#..","nota":"","alcance":"alto/medio/bajo"}],"nicho":[{"tag":"#..","nota":"","alcance":""}],"longtail":[{"tag":"#..","nota":"","alcance":""}]},"recomendado":["#..","#.."]}`;
          const json = extractJSON(await callGemini(system, prompt));
          if (json && json.grupos) return { ok: true, data: { source: 'ia', ...json } };
        } catch (_) {}
        return { ok: true, data: aiDemo('/api/hashtags', body) };
      }
      if (p === '/api/gestion') {
        const cache = await portal();
        const pubs = cache.pubs || [], brandCfg = cache.brandCfg || {};
        const [cyclesRaw, objsRaw, creds] = await Promise.all([
          fbGet('db/cycles').catch(() => null), fbGet('db/objectives').catch(() => null), fbGet('db/creds').catch(() => ({}))
        ]);
        const cycles = (Array.isArray(cyclesRaw) ? cyclesRaw : Object.values(cyclesRaw || {})).filter(Boolean);
        const objectives = (Array.isArray(objsRaw) ? objsRaw : Object.values(objsRaw || {})).filter(Boolean);
        const clientBrands = Object.keys(creds || {}).filter(k => creds[k] && creds[k].type === 'client');
        const hoy = new Date();
        const marcas = []; let retrasadas = 0, enProceso = 0, alDia = 0;
        clientBrands.forEach(slug => {
          const bcyc = cycles.filter(c => c.brand === slug);
          if (!bcyc.length) return;
          const cyc = bcyc.find(c => c.status === 'active') || bcyc.slice().sort((a, b) => String(b.end || '').localeCompare(String(a.end || '')))[0];
          const goals = { reels: +cyc.reels || 0, carruseles: +cyc.carruseles || 0, posts: +cyc.posts || 0, historias: +cyc.historias || 0, videos: +cyc.videos || 0, shorts: +cyc.shorts || 0 };
          const cobjs = objectives.filter(o => o.brand === slug && o.cycle === cyc.id);
          if (cobjs.length) { const s = { reels: 0, carruseles: 0, posts: 0, historias: 0 }; cobjs.forEach(o => { s.reels += +o.reels || 0; s.carruseles += +o.carruseles || 0; s.posts += +o.posts || 0; s.historias += +o.stories || 0; }); if (s.reels) goals.reels = s.reels; if (s.carruseles) goals.carruseles = s.carruseles; if (s.posts) goals.posts = s.posts; if (s.historias) goals.historias = s.historias; }
          const metaCreativos = goals.reels + goals.carruseles + goals.posts + goals.videos + goals.shorts;
          const cpubs = pubs.filter(x => x.brand === slug && x.cycle === cyc.id && x.status === 'published' && !x.origenCliente);
          const creativosPub = cpubs.filter(x => x.type !== 'Historia' && x.type !== 'Historias').length;
          const histPub = cpubs.filter(x => x.type === 'Historia' || x.type === 'Historias').length;
          const pct = metaCreativos ? creativosPub / metaCreativos : (creativosPub ? 1 : 0);
          const estado = pct >= 1 ? 'al_dia' : pct >= 0.5 ? 'en_proceso' : 'retrasado';
          if (estado === 'retrasado') retrasadas++; else if (estado === 'en_proceso') enProceso++; else alDia++;
          let dia = '', dias = '';
          if (cyc.start && cyc.end) { const s = new Date(cyc.start), e = new Date(cyc.end); dias = Math.round((e - s) / 86400000) + 1; dia = Math.min(dias, Math.max(0, Math.round((hoy - s) / 86400000) + 1)); }
          marcas.push({
            marca: (creds[slug] && creds[slug].name) || brandName(slug, brandCfg) || slug, slug,
            sector: (brandCfg[slug] && (brandCfg[slug].sector || brandCfg[slug].industria)) || '',
            compromiso: {
              estado,
              creativos: { programados: creativosPub, meta: metaCreativos, faltanProgramar: Math.max(0, metaCreativos - creativosPub) },
              historias: { hechas: histPub, meta: goals.historias, faltanProgramar: Math.max(0, goals.historias - histPub) }
            },
            ciclo: cyc.name || '', cicloDia: dia, cicloDias: dias
          });
        });
        marcas.sort((a, b) => a.marca.localeCompare(b.marca));
        return { ok: true, data: { marcasDetectadas: marcas.length, resumen: { retrasadas, enProceso, alDia }, ciclo: { label: 'Ciclo activo por marca', dia: '', dias: '' }, marcas } };
      }
      if (p === '/api/gestion/calendario') {
        const cache = await portal();
        const pubs = (cache.pubs || []).filter(x => x && x.status === 'published' && x.date);
        const creds = (await fbGet('db/creds').catch(() => ({}))) || {};
        const items = pubs.map(x => ({ marca: (creds[x.brand] && creds[x.brand].name) || x.brand, fecha: x.date, tipo: x.type || 'Post' }));
        return { ok: true, data: { items } };
      }
      // ---- Workspaces por rol (leen el pipeline gestor/piezas) ----
      // Pipeline de etapas: idea → aprobada (Estrategia) → grabada (Producción) → editada (Creativa) → publicada (Community)
      if (p === '/api/gestion/produccion') {
        const pz = await piezasAll();
        const byMarca = {};
        const bucket = (m) => (byMarca[m] || (byMarca[m] = { marca: m, pendientes: 0, enBanco: 0 }));
        pz.forEach(x => {
          const m = x.marca || 'Sin marca';
          if (x.etapa === 'aprobada') bucket(m).pendientes++;      // lista para grabar
          else if (x.etapa === 'idea') bucket(m).enBanco++;         // idea sin aprobar aún
        });
        const porGrabar = Object.values(byMarca).filter(x => x.pendientes > 0 || x.enBanco > 0).sort((a, b) => b.pendientes - a.pendientes);
        const grabado = pz.filter(x => x.etapa === 'grabada').map(x => ({ marca: x.marca, tipo: x.tipo, fecha: x.fechaEntrega || x.fecha || '' }));
        return { ok: true, data: { area: 'Producción', porGrabar, grabado } };
      }
      if (p === '/api/gestion/edicion') {
        const pz = await piezasAll();
        const porEditar = pz.filter(x => x.etapa === 'grabada');
        const editadas = pz.filter(x => x.etapa === 'editada');
        const chk = () => ['Revisar guion y tomas', 'Cortar y afinar ritmo', 'Música, textos y branding', 'Exportar en el formato de la plataforma'];
        const mapIt = x => ({ marca: x.marca, tipo: x.tipo, publicaEl: (x.fecha || '').slice(0, 10), checklist: chk() });
        const columnas = { 'Por editar': porEditar.map(mapIt), 'Editada · lista para publicar': editadas.map(mapIt) };
        return { ok: true, data: { total: porEditar.length + editadas.length, orden: ['Por editar', 'Editada · lista para publicar'], columnas } };
      }
      if (p === '/api/gestion/community') {
        const pz = await piezasAll();
        const hoyISO = new Date().toISOString().slice(0, 10);
        const retrasos = pz.filter(x => x.etapa !== 'publicada' && x.fecha && x.fecha.slice(0, 10) < hoyISO)
          .map(x => ({ marca: x.marca, tipo: x.tipo, fecha: (x.fecha || '').slice(0, 10), estado: 'Pendiente' }));
        const agenda = pz.filter(x => x.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
          .map(x => ({ fecha: (x.fecha || '').slice(0, 10), marca: x.marca, tipo: x.tipo, estado: x.etapa === 'publicada' ? 'Publicada' : 'Programada' }));
        const hByMarca = {};
        pz.filter(x => x.tipo === 'Historia' || x.tipo === 'Historias').forEach(x => {
          const m = x.marca || 'Sin marca';
          const h = hByMarca[m] || (hByMarca[m] = { marca: m, hechas: 0, meta: 15, enBanco: 0 });
          if (x.etapa === 'publicada') h.hechas++; else h.enBanco++;
        });
        const historias = Object.values(hByMarca).sort((a, b) => a.marca.localeCompare(b.marca));
        return { ok: true, data: { retrasos, agenda, historias } };
      }
      if (p.startsWith('/api/gestion')) return { ok: true, data: { marcas: [], area: null, porGrabar: [], grabado: [], items: [] } };
      if (p === '/api/radar') {
        const topic = (q.get('topic') || body.topic || '').trim();
        const country = q.get('country') || body.country || 'co';
        const category = q.get('category') || body.category || '';
        if (!topic) return { ok: false, status: 400, data: { error: 'Escribe un tema para analizar.' } };
        const paisLabel = ({ co: 'Colombia', mx: 'México', us: 'Estados Unidos', es: 'España', ar: 'Argentina' })[country] || country;
        const catLabel = ({ educativo: 'Educativo', entretenimiento: 'Entretenimiento', venta: 'Venta', inspiracion: 'Inspiración' })[category] || '';
        // Enlaces reales a cada plataforma (sin API): el equipo ve el tema en vivo.
        const enc = encodeURIComponent(topic);
        const links = [
          { platform: 'tiktok', url: 'https://www.tiktok.com/search?q=' + enc, label: 'Buscar' },
          { platform: 'instagram', url: 'https://www.instagram.com/explore/search/keyword/?q=' + enc, label: 'Explorar' },
          { platform: 'youtube', url: 'https://www.youtube.com/results?search_query=' + enc, label: 'Buscar' }
        ];
        let analysis = null, terminos = [];
        if (window.VFB_GEMINI) {
          try {
            const system = 'Eres estratega de contenido de redes sociales de Versus Studio (agencia de marketing). Analizas un tema y devuelves ideas accionables para grabar y publicar HOY, en español de ' + paisLabel + '. Respondes SOLO con JSON válido y COMPACTO, sin texto adicional. Sé breve: frases de máximo 12 palabras.';
            const prompt = 'Tema: "' + topic + '"\nPaís/mercado: ' + paisLabel + (catLabel ? ('\nTono/categoría: ' + catLabel) : '') +
              '\n\nDevuelve EXACTAMENTE este JSON (breve):\n{\n "resumen": "1-2 frases",\n "accion_rapida": "una acción para hoy",\n "temas": [{"tema":"...","por_que":"...","angulo_sugerido":"..."}],\n "estructuras_ganadoras": ["..."],\n "hashtags_sugeridos": ["#..."],\n "ganchos": ["..."],\n "terminos_tendencia": ["..."]\n}\nReglas: exactamente 3 temas (frases cortas); 3 estructuras; 6 hashtags; 3 ganchos' + (catLabel ? (' en tono ' + catLabel) : '') + '; 5 términos. Todo muy conciso para que el JSON quepa completo.';
            const json = extractJSON(await callGemini(system, prompt));
            if (json) {
              analysis = {
                source: 'gemini',
                resumen: json.resumen || '',
                accion_rapida: json.accion_rapida || '',
                temas: Array.isArray(json.temas) ? json.temas : [],
                estructuras_ganadoras: Array.isArray(json.estructuras_ganadoras) ? json.estructuras_ganadoras : [],
                hashtags_sugeridos: Array.isArray(json.hashtags_sugeridos) ? json.hashtags_sugeridos : [],
                ganchos: Array.isArray(json.ganchos) ? json.ganchos : []
              };
              terminos = Array.isArray(json.terminos_tendencia) ? json.terminos_tendencia : [];
            }
          } catch (_) {}
        }
        if (!analysis) analysis = { source: 'demo', resumen: 'Explora el tema en vivo con los enlaces de cada plataforma.', accion_rapida: '', temas: [], estructuras_ganadoras: [], hashtags_sugeridos: [], ganchos: [] };
        const signals = { trends: terminos.map(t => ({ term: String(t), traffic: '' })), news: [] };
        return { ok: true, data: { analysis, signals, links, category, memoria: { corridas: 1, temasAcumulados: (analysis.temas || []).length }, updatedAt: new Date().toISOString(), aiEnabled: !!window.VFB_GEMINI } };
      }

      return { ok: false, status: 404, data: { error: 'Ruta no disponible en modo Firebase: ' + p } };
    } catch (e) {
      return { ok: false, status: 500, data: { error: String(e.message || e) } };
    }
  }

  async function fbPost(path, data) { // push con clave
    const id = uid();
    await fbPut(path + '/' + id, data);
    return id;
  }
  function fbKey(s) { return String(s || '').replace(/[.#$/\[\]]/g, '_').trim() || 'marca'; }
  // Conteo ÚNICO del contenido de un ciclo, por la ETIQUETA de ciclo (asignación manual), no por fecha.
  // Fuente: gestor/piezas asignadas al ciclo (etapa != idea, sin origenCliente) + histórico db/publications
  // de ese ciclo, sin duplicar (por tipo+fecha). Devuelve conteos por tipo y agregados.
  function contarCicloTag(cycId, minePz, dbPubs) {
    const esCre = t => t && t !== 'Historia' && t !== 'Historias';
    const gp = (minePz || []).filter(x => x && x.cycle === cycId && x.etapa !== 'idea' && !x.origenCliente);
    const dbp = (dbPubs || []).filter(x => x && x.cycle === cycId && !x.origenCliente);
    const seen = {}; dbp.forEach(x => { seen[(x.type || '') + '|' + (x.date || '')] = 1; });
    const items = dbp.map(x => ({ type: x.type }))
      .concat(gp.filter(x => !seen[(x.tipo || '') + '|' + (x.fecha || '')]).map(x => ({ type: x.tipo })));
    const n = t => items.filter(i => (t === 'Historia') ? (i.type === 'Historia' || i.type === 'Historias') : i.type === t).length;
    return { reels: n('Reel'), carruseles: n('Carrusel'), posts: n('Post'), banners: n('Banner'), historias: n('Historia'),
      creativos: items.filter(i => esCre(i.type)).length };
  }

  /* ---- Demos de IA (hasta conectar Gemini por función) ---- */
  function aiDemo(p, b) {
    const t = (b.tema || b.topic || 'tu tema');
    if (p === '/api/historias') return { source: 'demo', historias: [
      { frame: 1, texto: `Para si te pasa esto con ${t} 👀`, elemento: 'encuesta (Sí / No)', objetivo: 'Frenar el dedo.' },
      { frame: 2, texto: `Nadie te lo explica así sobre ${t}.`, elemento: '', objetivo: 'Abrir el loop.' },
      { frame: 3, texto: `Haz esto en su lugar 👇`, elemento: 'pregunta', objetivo: 'Entregar el tip.' },
      { frame: 4, texto: `¿Quieres la guía? Desliza 👆`, elemento: 'sticker de link', objetivo: 'Conversión.' }
    ] };
    if (p === '/api/hashtags') return { source: 'demo', grupos: { alcance: [{ tag: '#' + t.replace(/\s+/g, ''), nota: 'tema', alcance: 'alto' }], nicho: [], comunidad: [] } };
    if (p === '/api/ideas') return { source: 'demo', ideas: [{ titulo: `${t}: el ángulo que nadie usa`, hook: `Nadie te dice esto de ${t}…`, estructura: 'Hook → 3 puntos → CTA', formato: 'Reel', por_que_funciona: 'Estructura probada.', cta: 'Guarda / sigue' }] };
    return { source: 'demo', captions: [{ angulo: 'Demo', texto: `Caption de ejemplo sobre ${t}. Conecta Gemini para captions reales con la línea de aprendizaje.`, hashtags: ['#' + t.replace(/\s+/g, '')] }] };
  }
  function aiDemoAnalisis(b) { return { source: 'demo', diagnostico: 'Conecta Gemini para el análisis real.', que_repetir: [], que_evitar: [], acciones: [] }; }

  window.VFB = { api, fbGet, fbPut };
})();
