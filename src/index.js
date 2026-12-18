// BET TV — Worker de la página.
// Sirve los archivos de la página y, en /api/en-vivo, los partidos del día con
// marcadores de API-Sports. La clave vive en el secreto APISPORTS_KEY de Cloudflare
// (nunca en este archivo). Cada consulta se guarda en caché LIVE_TTL segundos para
// que el gasto no dependa de cuántas personas visiten la página.

const TZ = 'America/Caracas';

// Ligas que mostramos, por deporte (nombre de liga y país tal como los da API-Sports).
const FOOTBALL = [
  ['La Liga', 'Spain'], ['Premier League', 'England'], ['Serie A', 'Italy'],
  ['Bundesliga', 'Germany'], ['Ligue 1', 'France'], ['Major League Soccer', 'USA'],
  ['Pro League', 'Saudi-Arabia'], ['Primera División', 'Venezuela'],
  ['UEFA Champions League', 'World'], ['UEFA Europa League', 'World'],
];
const FOOTBALL_NAMES = {
  'La Liga': 'LaLiga', 'Major League Soccer': 'MLS', 'Pro League': 'Liga Saudí',
  'Primera División': 'Liga FUTVE', 'UEFA Champions League': 'Champions League',
  'UEFA Europa League': 'Europa League',
};
const BASEBALL = /^(LVBP|MLB|LIDOM)$|Dominican|Venezuela/i;

function todayCaracas() {
  return new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10);
}
function hourLabel(iso) {
  try {
    return new Date(iso).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
  } catch { return ''; }
}

async function api(host, path, env) {
  const r = await fetch(`https://${host}${path}`, {
    headers: {
      'x-apisports-key': (env.APISPORTS_KEY || '').trim(),
      'accept': 'application/json',
      'user-agent': 'BETTV-Web/1.0 (+https://bettv.carolsilvav98.workers.dev)',
    },
  });
  if (!r.ok) {
    // Se incluye el inicio de la respuesta para poder ver el motivo (nunca incluye la clave).
    const txt = (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    throw new Error(`${host} ${r.status}${txt ? ' — ' + txt : ''}`);
  }
  const j = await r.json();
  const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
  if (errs && errs.length) throw new Error(`${host}: ${errs.join(', ')}`);
  return j.response || [];
}

function football(list) {
  const LIVE = ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT'], FIN = ['FT', 'AET', 'PEN'], SCHED = ['NS', 'TBD'];
  return list.filter(g => FOOTBALL.some(([n, c]) => g.league.name === n && g.league.country === c)).map(g => {
    const s = g.fixture.status.short;
    const st = LIVE.includes(s) ? 'on' : FIN.includes(s) ? 'fin' : SCHED.includes(s) ? 'sched' : null;
    if (!st) return null;
    const label = st === 'sched' ? hourLabel(g.fixture.date) : st === 'fin' ? 'Final'
      : s === 'HT' ? 'Descanso' : s === 'P' ? 'Penales' : `${g.fixture.status.elapsed || ''}'`;
    return { sp: 'futbol', league: FOOTBALL_NAMES[g.league.name] || g.league.name, country: g.league.country,
      st, label, a: g.teams.home.name, b: g.teams.away.name, sa: g.goals.home, sb: g.goals.away };
  }).filter(Boolean);
}

// Béisbol, básquet y fútbol americano comparten el formato de API-Sports v1.
function v1(list, sp, keep, liveLabel) {
  return list.filter(keep).map(g => {
    const s = g.status.short;
    const st = s === 'NS' ? 'sched' : (s === 'FT' || s === 'AOT' || s === 'AP') ? 'fin'
      : (s === 'POST' || s === 'CANC' || s === 'ABD' || s === 'SUSP') ? null : 'on';
    if (!st) return null;
    const label = st === 'sched' ? hourLabel(g.date) : st === 'fin' ? 'Final' : liveLabel(g);
    return { sp, league: g.league.name, country: g.country ? g.country.name : '', st, label,
      a: g.teams.away.name, b: g.teams.home.name, sa: g.scores.away.total, sb: g.scores.home.total };
  }).filter(Boolean);
}
const inningLabel = g => { const m = /(\d+)/.exec(g.status.short || ''); return m ? `${m[1]}.º` : (g.status.long || 'En juego'); };
const quarterLabel = g => { const s = g.status.short || ''; const t = g.status.timer ? ` ${g.status.timer}'` : ''; return s === 'HT' || s === 'BT' ? 'Descanso' : s === 'OT' ? `Prórroga${t}` : `${s.replace('Q', '')}C${t}`; };

async function buildLive(env) {
  const d = todayCaracas(), q = `?date=${d}&timezone=${encodeURIComponent(TZ)}`;
  // Una consulta a la vez, con pausa, porque el plan gratis limita las consultas por minuto
  // y API-Sports rechaza ráfagas. Si responde "Too many requests", se reintenta una vez.
  const jobs = [
    () => api('v3.football.api-sports.io', `/fixtures${q}`, env).then(football),
    () => api('v1.baseball.api-sports.io', `/games${q}`, env).then(l => v1(l, 'beisbol', g => BASEBALL.test(g.league.name) || /Venezuela|Dominican/i.test(g.country && g.country.name || ''), inningLabel)),
    () => api('v1.basketball.api-sports.io', `/games${q}`, env).then(l => v1(l, 'nba', g => g.league.name === 'NBA', quarterLabel)),
    () => api('v1.american-football.api-sports.io', `/games${q}`, env).then(l => v1(l, 'nfl', g => g.league.name === 'NFL', quarterLabel)),
  ];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const res = [];
  for (const job of jobs) {
    let r;
    try { r = { status: 'fulfilled', value: await job() }; }
    catch (e) {
      if (/429|Too many/i.test(String(e.message))) {
        await wait(6000);
        try { r = { status: 'fulfilled', value: await job() }; } catch (e2) { r = { status: 'rejected', reason: e2 }; }
      } else r = { status: 'rejected', reason: e };
    }
    res.push(r);
    await wait(1500);
  }
  const items = res.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  const errors = res.filter(r => r.status === 'rejected').map(r => String(r.reason && r.reason.message || r.reason));
  return { updated: new Date().toISOString(), date: d, items, errors };
}

async function enVivo(request, env, ctx) {
  const headers = { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(request, env), ...SECURITY_HEADERS };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('{"error":"metodo-no-permitido"}', { status: 405, headers: { ...headers, allow: 'GET, HEAD, OPTIONS' } });
  if (!env.APISPORTS_KEY) return new Response(JSON.stringify({ error: 'sin-clave' }), { status: 503, headers });
  const ttl = Math.max(30, parseInt(env.LIVE_TTL || '900', 10));
  const cache = caches.default, key = new Request(new URL('/api/en-vivo?v=4', request.url).toString());
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, { status: hit.status, headers: { ...headers, 'cache-control': hit.headers.get('cache-control') || 'no-store' } });
  let body;
  try { body = await buildLive(env); } catch (e) { body = { error: String(e.message || e) }; }
  // Si la API falló (por ejemplo 429), se guarda solo 2 minutos para reintentar pronto
  // sin gastar todas las consultas del día.
  const failed = body.error || (body.errors && body.errors.length && !body.items.length);
  const t = failed ? Math.min(ttl, 120) : ttl;
  const resp = new Response(JSON.stringify(body), { headers: { ...headers, 'cache-control': `public, max-age=${t}` } });
  if (!body.error) ctx.waitUntil(cache.put(key, resp.clone()));
  return resp;
}

// ---------- Seguridad ----------
// CORS: solo los dominios de ALLOWED_ORIGINS (separados por coma) pueden leer /api/en-vivo
// desde otra web. La propia página lo usa desde su mismo dominio, así que no necesita CORS.
const DEFAULT_ORIGINS = 'https://bettvstreaming.com,https://www.bettvstreaming.com';
function corsHeaders(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(s => s.trim()).filter(Boolean);
  const origin = request.headers.get('origin');
  const h = { vary: 'Origin' };
  if (origin && allowed.includes(origin)) {
    h['access-control-allow-origin'] = origin;
    h['access-control-allow-methods'] = 'GET, HEAD, OPTIONS';
    h['access-control-max-age'] = '86400';
  }
  return h;
}
// Cabeceras de seguridad para la API (las de la página van en el archivo _headers).
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-frame-options': 'DENY',
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/en-vivo') return enVivo(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
};
