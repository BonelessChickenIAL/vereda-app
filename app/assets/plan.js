// Vereda · propuestas de ruta a partir de un inicio, un final o los dos. Solo usa geo.js; quien llama pone el buscador de caminos.
(function (root) {
'use strict';
const G = root.G || (typeof require !== 'undefined' ? require('./geo.js') : null);
const MAX = 12, NEAR = 14, STEP = 20, SLICE = 12; // consultas por propuesta · metros para "mismo camino" · metros entre muestras · ms seguidos de cálculo antes de soltar la pantalla
// Los puntos llevan [lat, lon, altura, asfalto]: asfalto es 1 si se llega a ese punto por calle o carretera, 0 si no, null si no se sabe
const RAD = Math.PI / 180;
const len = p => { let s = 0; for (let i = 1; i < p.length; i++) s += G.dist(p[i - 1], p[i]); return s; };
const sum = a => a.reduce((x, y) => x + y, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const line = legs => { const o = []; for (const l of legs) for (const q of l) { const e = o[o.length - 1]; if (!e || e[0] !== q[0] || e[1] !== q[1]) o.push(q); } return o; };
const angle = (a, b) => Math.abs(G.norm(a - b));
function dest(q, b, m) { return [q[0] + Math.cos(b * RAD) * m / 111195, q[1] + Math.sin(b * RAD) * m / 111195 / Math.cos(q[0] * RAD)]; }
function random(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h | 0; }
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
const metres = m => m < 950 ? Math.max(50, Math.round(m / 50) * 50) + ' m' : num(m / 1000) + ' km';
const WIND = ['norte', 'nordeste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];
const wind = b => WIND[Math.round(((b % 360) + 360) % 360 / 45) % 8];

/* ---- medir una línea ---- */
// punto (con altura) a la distancia d
function atZ(p, c, d) { const L = c[c.length - 1]; if (d <= 0) return p[0].slice(); if (d >= L) return p[p.length - 1].slice(); let a = 0, b = c.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (c[m] <= d) a = m; else b = m; }
  const t = (d - c[a]) / ((c[b] - c[a]) || 1), x = p[a], y = p[b], z = x[2] != null && y[2] != null ? x[2] + (y[2] - x[2]) * t : null; return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, z, y[3]]; }
function cut(p, a, b) { const c = G.cumul(p), o = [atZ(p, c, a)]; for (let i = 0; i < p.length; i++) if (c[i] > a + .5 && c[i] < b - .5) o.push(p[i]); o.push(atZ(p, c, b)); return o; }
function samples(p, step = STEP) { const c = G.cumul(p), L = c[c.length - 1], n = Math.max(1, Math.round(L / step)), o = []; let j = 1; for (let i = 0; i < n; i++) { const d = (i + .5) * L / n; while (j < c.length - 1 && c[j] < d) j++; const t = (d - c[j - 1]) / ((c[j] - c[j - 1]) || 1); o.push([p[j - 1][0] + (p[j][0] - p[j - 1][0]) * t, p[j - 1][1] + (p[j][1] - p[j - 1][1]) * t, d]); } return o; }
// índice por cuadros para preguntar "¿qué muestras hay a menos de r metros?"
function index(s, r) { const ky = r / 111195, kx = ky / Math.cos((s[0] || [40])[0] * RAD), m = new Map(); for (const q of s) { const k = Math.floor(q[0] / ky) + ',' + Math.floor(q[1] / kx); let l = m.get(k); if (!l) m.set(k, l = []); l.push(q); }
  return (q, f) => { const a = Math.floor(q[0] / ky), b = Math.floor(q[1] / kx); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const x of m.get((a + i) + ',' + (b + j)) || []) if (G.dist(x, q) <= r && f(x)) return true; return false; }; }
// muestras de la ruta que caen en un camino por el que se pasa dos veces
function repeats(p) { const s = samples(p), near = index(s, NEAR); return s.map(q => near(q, x => Math.abs(x[2] - q[2]) > 80)); }
function overlap(p) { const r = repeats(p); return r.filter(Boolean).length / r.length; }
// parte de a que va por el mismo sitio que b
function shared(a, b) { const s = samples(a, 30), near = index(samples(b, 15), 25); return s.filter(q => near(q, () => true)).length / s.length; }
const alike = (a, b) => Math.max(shared(a, b), shared(b, a));

/* ---- sitios de interés ---- */
const WORTH = { viewpoint: 1, waterfall: 1, castle: 1, cave_entrance: .8, spring: .7, peak: .8, aqueduct: .7, ruins: .55, archaeological_site: .55, attraction: .55, picnic_site: .5, wilderness_hut: .5, alpine_hut: .4, drinking_water: .2 };
const PLAIN = { viewpoint: 'un mirador', waterfall: 'una cascada', castle: 'un castillo', cave_entrance: 'una cueva', spring: 'una fuente', peak: 'un alto', aqueduct: 'un acueducto', ruins: 'unas ruinas', picnic_site: 'un merendero' };
const ART = [['la', /^(fuente|fuentecilla|atalaya|ermita|torre|antigua torre|cueva|chorrera|cascada|laguna|casa|casona|basílica|iglesia|biblioteca|peña|puerta|plaza|presa|cruz|necrópolis|garganta|charca|poza|villa|calzada|piedra|ciudad|cabaña|majada|font)\b/i], ['el', /^(castillo|puente|mirador|cerro|cortijo|molino|risco|pico|refugio|yacimiento|alto|puerto|merendero|monasterio|convento|palacio|dolmen|pozo|manantial|santuario|teatro|museo|parque|jardín|chorro|salto|caserío|monumento|acueducto|castro|área|hospital|taller)(?=\s|$)/i], ['los', /^(restos|molinos|templos|baños|jardines|chorros|riscos)\b/i], ['las', /^(ruinas|aceñas|cuevas|murallas|termas|chorreras|casas)\b/i]];
function named(n) { for (const [a, r] of ART) if (r.test(n)) return a + ' ' + n; return n; }
function visited(p, pts) { // sitios junto a la ruta, en el orden en que se pasa
  let a = 90, b = -90, x = 180, y = -180; for (const q of p) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); x = Math.min(x, q[1]); y = Math.max(y, q[1]); } const c = G.cumul(p), o = [], m = .001;
  for (const t of pts) { if (!WORTH[t[0]] || t[2] < a - m || t[2] > b + m || t[3] < x - m || t[3] > y + m) continue; const r = G.nearest(p, c, [t[2], t[3]]); if (r.d <= 60) o.push({ t: t[0], n: t[1] || '', q: [t[2], t[3]], w: WORTH[t[0]] * (t[1] ? 1 : .5), along: r.along }); }
  return o.sort((u, v) => u.along - v.along); }

/* ---- formas: puntos de paso de una vuelta ideal ---- */
// arco de longitud A que va de e a s por el lado indicado (1 derecha, -1 izquierda), partido en n puntos
function arc(e, s, A, side, n) {
  const d = Math.max(1, G.dist(e, s)), k = Math.max(1.02, A / d); let lo = .01, hi = Math.PI - .001; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (m / Math.sin(m) < k) lo = m; else hi = m; }
  const f = lo, R = d / 2 / Math.sin(f), b = G.bearing(e, s), mid = dest(e, b, d / 2), c = dest(mid, b - side * 90, R * Math.cos(f)), from = G.bearing(c, e), o = [];
  for (let i = 1; i <= n; i++) o.push(dest(c, from - side * 2 * f / RAD * i / (n + 1), R)); return o; }
function circle(s, C, dir, side, n) { const R = C / 2 / Math.PI, c = dest(s, dir, R), o = []; for (let i = 1; i <= n; i++) o.push(dest(c, dir + 180 + side * 360 * i / (n + 1), R)); return o; }

/* ---- red conocida: con todo lo que ya han contestado se arma un mapa de cruces y tramos, y de ahí salen las vueltas ---- */
function web() {
  const N = new Map(), S = new Map(), key = q => q[0].toFixed(6) + ',' + q[1].toFixed(6); let ids = 0;
  const node = q => { const k = key(q); let n = N.get(k); if (!n) N.set(k, n = { id: ids++, q: [q[0], q[1], q[2] == null ? null : q[2]], nb: new Map() }); return n; };
  const tie = (a, b, r) => { if (a === b) return; const o = a.nb.get(b), e = { d: G.dist(a.q, b.q), r: r == null ? (o ? o.r : null) : r }; a.nb.set(b, e); b.nb.set(a, e); }, untie = (a, b) => { a.nb.delete(b); b.nb.delete(a); };
  function add(l) { let a = node(l[0]); for (let i = 1; i < l.length; i++) { const b = node(l[i]); if (a !== b && G.dist(a.q, b.q) < .3) { N.set(key(l[i]), a); continue; } tie(a, b, l[i][3]); a = b; } }
  // un punto de paso en mitad de un tramo recto a-b: se apunta para no tener el mismo tramo dos veces
  function split(p, x, q) { const a = node(p), m = node(x), b = node(q); if (a === b || a === m || b === m || G.dist(a.q, m.q) + G.dist(m.q, b.q) - G.dist(a.q, b.q) > .5) return; const [u, v] = a.id < b.id ? [a, b] : [b, a], k = u.id + '-' + v.id; let s = S.get(k); if (!s) S.set(k, s = { u, v, m: [] }); if (!s.m.includes(m)) s.m.push(m); }
  function mend() { for (const { u, v, m } of S.values()) { const o = u.nb.get(v), r = o ? o.r : (u.nb.get(m[0]) || {}).r; m.sort((x, y) => G.dist(u.q, x.q) - G.dist(u.q, y.q)); const c = [u, ...m, v]; for (let i = 0; i < c.length; i++) for (let j = i + 2; j < c.length; j++) untie(c[i], c[j]); for (let i = 1; i < c.length; i++) tie(c[i - 1], c[i], r); } }
  // cruces (y nodos marcados) con los tramos que los unen
  function graph(marks) { mend(); const J = [], C = [], at = new Map(), all = new Set(N.values()), put = n => { let i = at.get(n); if (i == null) { at.set(n, i = J.length); J.push({ n, q: n.q, e: [] }); } return i; };
    const isJ = n => n.nb.size !== 2 || marks.has(n), chain = P => { const c = { i: C.length, a: put(P[0]), b: put(P[P.length - 1]), P, L: 0, road: 0, unk: 0 }; for (let i = 1; i < P.length; i++) { const e = P[i - 1].nb.get(P[i]); c.L += e.d; if (e.r == null) c.unk += e.d; else c.road += e.d * e.r; } C.push(c); J[c.a].e.push(c); J[c.b].e.push(c); };
    for (const n of all) if (isJ(n) && n.nb.size) { put(n); for (const m of n.nb.keys()) { const P = [n, m]; while (!isJ(P[P.length - 1])) { const z = P[P.length - 1], y = P[P.length - 2]; for (const x of z.nb.keys()) if (x !== y) { P.push(x); break; } } const z = P[P.length - 1], y = P[P.length - 2]; if (n.id > z.id || (n === z && m.id > y.id)) continue;
        if (n === z) { const h = P.length >> 1; chain(P.slice(0, h + 1)); chain(P.slice(h)); } else chain(P); } }
    return { J, C, of: n => at.get(n) }; }
  const list = () => [...new Set(N.values())];
  return { add, split, graph, node, list }; }
// caminos más cortos desde s con el peso w de cada tramo; para en t si se da
function short(g, s, w, t) { const n = g.J.length, D = new Float64Array(n).fill(Infinity), U = new Array(n).fill(null), done = new Uint8Array(n), H = [[0, s]]; D[s] = 0;
  while (H.length) { const [d, u] = H[0], z = H.pop(); if (H.length) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= H.length) break; if (j + 1 < H.length && H[j + 1][0] < H[j][0]) j++; if (z[0] <= H[j][0]) break; H[i] = H[j]; i = j; } H[i] = z; }
    if (done[u]) continue; done[u] = 1; if (u === t) break;
    for (const c of g.J[u].e) { const v = c.a === u ? c.b : c.a, x = d + w[c.i]; if (done[v] || x >= D[v]) continue; D[v] = x; U[v] = c; let i = H.length; H.push([x, v]); while (i) { const j = (i - 1) >> 1; if (H[j][0] <= x) break; H[i] = H[j]; i = j; } H[i] = [x, v]; } }
  return { D, path(v) { const o = []; while (v !== s) { const c = U[v]; if (!c) return null; o.push(c); v = c.a === v ? c.b : c.a; } return o.reverse(); } }; }
// los tramos seguidos, como línea; at: metros a los que se pasa por cada cruce
function walk(g, s, cs) { const p = [], at = [[s, 0]]; let u = s, L = 0; for (const c of cs) { const f = c.a === u, P = f ? c.P : c.P.slice().reverse(); for (let i = p.length ? 1 : 0; i < P.length; i++) { const e = i ? P[i - 1].nb.get(P[i]) : null; p.push([P[i].q[0], P[i].q[1], P[i].q[2], e ? e.r : null]); } L += c.L; u = f ? c.b : c.a; at.push([u, L]); } return { p, at }; }
// proporción de asfalto; null si se desconoce más de una quinta parte
function paved(p) { let r = 0, u = 0, L = 0; for (let i = 1; i < p.length; i++) { const d = G.dist(p[i - 1], p[i]), v = p[i][3]; L += d; if (v == null) u += d; else r += v * d; } return L && u <= L * .2 ? r / (L - u) : null; }

// metros de subida por metro andado, con las alturas que traiga el camino
function steep(p, L) { let up = 0, h = null; for (const q of p) { if (q[2] == null) continue; if (h == null) h = q[2]; else if (q[2] > h + 4) { up += q[2] - h; h = q[2]; } else if (q[2] < h - 4) h = q[2]; } return L ? up / L : 0; }

/* ---- motor ---- */
async function propose(ask, io) {
  let W = clamp(+ask.km > 0 ? +ask.km : 8, 1, 60) * 1000; const seed = ask.seed | 0, all0 = (ask.pts || []).filter(t => t && isFinite(t[2]) && isFinite(t[3])), K = ask.kind || '', RW = ask.soft ? 2.2 : .7, worth = t => like0 && like0.has(t) ? 1 : WORTH[t] || 0; let locked = [], like0 = Array.isArray(ask.via) && ask.via.length ? new Set(ask.via) : null, pts = all0;
  const ok2 = q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]) ? [+q[0], +q[1]] : null;
  let S = ok2(ask.start), E = ok2(ask.end); const out = (items, note, err) => ({ items, note: note || '', err: err || '' });
  if (!S && !E) return out([], 'Marca una salida o un destino.', 'nopath');
  if (S && E && G.dist(S, E) < 150) E = null; // inicio y final juntos: es una vuelta
  if (S && E && !(+ask.km > 0)) W = clamp(2.6 * G.dist(S, E), 1000, 90000); // entre dos puntos la distancia la ponen ellos
  let lack = false; if (like0) { const c = [S, E].filter(Boolean), R = S && E ? .75 * G.dist(S, E) + 1500 : .55 * W; if (all0.some(t => like0.has(t[0]) && c.some(q => G.dist(q, [t[2], t[3]]) < R))) pts = all0.filter(t => t[0] === 'parking' || like0.has(t[0])); else { like0 = null; lack = true; } } // no hay sitios de esos cerca
  const notes = lack ? ['No conozco ningún sitio de los que pides cerca de ahí.'] : [], both = !!(S && E), free = both && !(+ask.km > 0), only = !S, rnd = random(hash([S, E, W].join('|')) + Math.imul(seed, 7919));
  const stop = () => { try { return !!(io.cancelled && io.cancelled()); } catch (x) { return false; } }, say = t => { try { if (io.progress) io.progress(t); } catch (x) {} };
  // el móvil no se queda parado: cada pocos milisegundos de cálculo se suelta la pantalla
  let t0 = Date.now(); const rest = async () => { if (Date.now() - t0 < SLICE) return; await new Promise(r => setTimeout(r, 0)); t0 = Date.now(); };

  /* consultas */
  const net = web(), done = new Set(), marks = new Set(), doubt = []; let calls = 0, good = 0, netBad = 0, noPath = 0;
  const left = () => MAX - calls, dead = () => stop() || left() <= 0 || (good ? netBad >= 4 : netBad >= 3) || (!good && noPath >= 6);
  async function route(q, opt) { if (left() <= 0 || stop()) return null; q = q.map(x => [x[0], x[1]]); const k = JSON.stringify([q.map(x => x.map(v => +v.toFixed(5))), opt || 0]); if (done.has(k)) return null; done.add(k); calls++;
    let r; try { r = await io.route(q, opt || {}); } catch (x) { r = { ok: false, net: true }; } t0 = Date.now();
    const fine = r && r.ok && Array.isArray(r.legs) && r.legs.length === q.length - 1 && r.legs.every(l => Array.isArray(l) && l.length && l.every(p => isFinite(p[0]) && isFinite(p[1])));
    if (!fine) { if (r && !r.ok && r.net) netBad++; else { noPath++; if (!opt) doubt.push(...q.slice(1, -1)); } return null; }
    const legs = r.legs.map(l => l.length > 1 ? l : [l[0], l[0]]);
    // dos tramos que no se tocan o un camino lejísimos: no vale
    if (legs.some((l, i) => i && G.dist(legs[i - 1][legs[i - 1].length - 1], l[0]) > 30) || G.dist(q[0], legs[0][0]) > 3000) { noPath++; return null; }
    good++; // si solo dan la proporción de asfalto, sirve cuando es casi todo o casi nada
    const flat = typeof r.road === 'number' && (r.road <= .02 || r.road >= .98) ? Math.round(r.road) : null, L = legs.map(l => l.map(p => [p[0], p[1], p[2] == null ? null : p[2], p[3] == null ? flat : p[3]]));
    L.forEach((l, i) => { net.add(l); if (i) { const a = L[i - 1]; net.split(a[a.length - 2], l[0], l[1]); const x = a[a.length - 1]; if (G.dist(x, l[0]) > .3) net.add([x, l[0]]); } }); return L; }
  const two = l => Promise.all(l.slice(0, 2).map(f => f()));
  const end = l => l[l.length - 1];

  /* medir y comparar */
  const own = q => (S && G.dist(S, q) < 100) || (E && G.dist(E, q) < 100);
  const sights = p => { const v = visited(p, pts); for (const x of v) x.own = own(x.q); return v; };
  const smp = c => c.smp || (c.smp = samples(c.p, 30)), idx = c => c.idx || (c.idx = index(samples(c.p, 15), 25)), part = (a, b) => { const n = idx(b), s = smp(a); return s.filter(q => n(q, () => true)).length / s.length; }, like = (a, b) => Math.max(part(a, b), part(b, a));
  function measure(c, T) { const p = c.p, L = c.L = len(p), s = samples(p, STEP * Math.max(1, L / 16000)), n = index(s, 60); let o = 0, thin = 0;
    for (const q of s) { let hit = false; if (n(q, x => { const d = Math.abs(x[2] - q[2]); if (d > 80 && G.dist(x, q) <= NEAR) return hit = true; if (d > 250 && L - d > 250) c.t = 1; return false; })) o++; else if (c.t) thin++; c.t = 0; }
    c.over = o / s.length; c.thin = thin / s.length; c.road = paved(p); c.vis = sights(p); c.ratio = L / T; c.err = Math.abs(c.ratio - 1); const m = [sum(s.map(q => q[0])) / s.length, sum(s.map(q => q[1])) / s.length]; c.dir = both ? null : G.bearing(only ? E : S, m);
    // redonda (1) o estirada y con lazos (0); y si vuelve a pasar por la salida a mitad de camino
    let A = 0, back = 0; const o0 = p[0], kx = Math.cos(o0[0] * RAD); for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i]; A += ((a[1] - o0[1]) * (b[0] - o0[0]) - (b[1] - o0[1]) * (a[0] - o0[0])) * kx * 111195 * 111195; if (!both && b[2] > L * .2 && b[2] < L * .8 && G.dist(b, o0) < Math.min(200, L * .025)) back = 1; } c.round = 2 * Math.PI * Math.abs(A) / L / L;
    c.cost = 2.2 * Math.max(0, c.err - .07) + 1.6 * c.over + .8 * c.thin + .5 * Math.max(0, .4 - c.round) + .25 * back + RW * (c.road == null ? .35 : c.road) - (like0 ? (c.vis.some(v => like0.has(v.t)) ? 1.2 : 0) + .15 * Math.min(3, c.vis.filter(v => like0.has(v.t)).length) : .2 * Math.min(2, sum(c.vis.filter(v => !v.own).map(v => v.w)))) + (ask.flat ? 9 * steep(p, L) : 0) + (c.extra || 0); return c; }
  // límites: error de distancia, parte repetida, parecido entre propuestas, grados entre sus rumbos
  const LIM = { ideal: [.16, .2, .35, 40], fair: [.25, .3, .45, 0], any: [.4, .45, .55, 0] }; if (both) { LIM.ideal[2] = .55; LIM.fair[2] = .65; LIM.any[2] = .65; }
  const apart = (a, b, l) => (a.dir == null || b.dir == null || angle(a.dir, b.dir) >= LIM[l][3]) && like(a, b) <= LIM[l][2];
  async function pick(cs, n, l, r = []) { const [e, o] = LIM[l]; r = r.slice(); for (const c of cs) { if (r.length >= n) break; await rest(); if (c.err <= e && c.over <= o && !r.includes(c) && r.every(x => apart(x, c, l))) r.push(c); } return r; }
  // las que se quedan lejos de lo pedido solo salen si no hay ninguna que cumpla
  async function choose(cs, n) { const v = like0 ? cs.filter(hits) : cs; let r = await pick(v, n, 'fair', await pick(v, n, 'ideal', locked)); if (like0 && !r.length) r = await pick(v, 1, 'any'); if (like0 && r.length < n) r = await pick(cs, n, 'fair', r); if (!r.length) { r = await pick(cs, 2, 'any'); if (r.some(c => c.err <= .25)) r = r.filter(c => c.err <= .3); else r = r.slice(0, 1); } return r; }

  /* vueltas con la red conocida: de h, por un cruce v (y por e, si se da), y a casa por otro lado */
  async function loops(h, e, T, deep) {
    const g = net.graph(marks), n = g.J.length, H = g.of(h), F = e ? g.of(e) : null; if (H == null || (e && F == null)) return []; const base = (await rest(), g.C).map(c => c.L * (1 + RW * (c.road + .35 * c.unk) / (c.L || 1))), best = new Map();
    const use = (w, p) => { const x = w.slice(); for (const c of p) x[c.i] = w[c.i] * 5 + 50; return x; };
    const turns = (s, cs, i, j) => { let u = s, a = 0; for (let k = 0; k <= j; k++) { if (k === i) a = u; u = cs[k].a === u ? cs[k].b : cs[k].a; } return u === a; }; // el tramo i se desanda en j
    const keep = (legs, stops) => { // legs: caminos encadenados; se quitan los ramales en los puntos que no lo merecen
      legs = legs.map(l => l.slice()); for (let i = 1; i < legs.length; i++) { const z = stops[i - 1]; if (z === 1) continue; if (z) { let m = 0; for (let k = 1; k <= legs[i].length && k <= legs[i - 1].length && legs[i - 1][legs[i - 1].length - k] === legs[i][k - 1]; k++) m += legs[i][k - 1].L; if (m <= (z[1] ? Math.min(450, 150 + T * .03) : 90)) continue; } while (legs[i - 1].length && legs[i].length && end(legs[i - 1]) === legs[i][0]) { legs[i - 1].pop(); legs[i].shift(); } }
      let cs = [].concat(...legs); const want = []; { let k = 0; for (let i = 0; i < legs.length - 1; i++) { k += legs[i].length; if (stops[i]) want.push(k); } }
      // entrar y salir por el mismo tramo para dar una vueltecita: fuera, salvo que allí esté lo que se busca
      for (let i = 0; i < cs.length; i++) { let m = 0; for (let j = i + 1; j < cs.length && m < T * .12; j++) { if (cs[j] === cs[i]) { if (want.some(k => k > i && k <= j)) break; const n = j - i + (turns(H, cs, i, j) ? 1 : 0); cs.splice(i, n); for (let q = 0; q < want.length; q++) if (want[q] > i) want[q] -= n; i = Math.max(-1, i - 2); break; } m += cs[j].L; } }
      let L = 0, twice = 0, road = 0; const seen = new Set(); for (const c of cs) { L += c.L; road += c.road + .35 * c.unk; if (seen.has(c.i)) twice += 2 * c.L; seen.add(c.i); }
      if (L < 300 || Math.abs(L / T - 1) > (deep > 1 ? 1.2 : .4)) return; const o = twice / L; if (o > .5) return; const id = [...seen].sort((a, b) => a - b).join(), q = 2.2 * Math.max(0, Math.abs(L / T - 1) - .07) + 1.6 * o + RW * road / L - .15 * Math.min(3, spots.filter(i => cs.some(c => c.a === i || c.b === i)).length), old = best.get(id); if (!old || q < old.q) best.set(id, { q, cs, seen, L }); };
    const spots = []; for (let i = 0; i < n; i++) if (g.J[i].n.poi) spots.push(i);
    const V = []; for (let i = 0; i < n; i++) { const j = g.J[i]; if (i !== H && i !== F && (j.e.length > 1 || marks.has(j.n))) V.push(i); }
    for (let k = 0; k < (deep ? 5 : 2); k++) { const w = Float64Array.from(base, x => k ? x * (1 + 1.1 * rnd()) : x), A = short(g, H, w), Z = F == null ? A : short(g, F, w), P0 = F == null ? null : A.path(F); if (F != null && !P0) return [];
      if (F != null) { const w1 = use(w, P0), b = short(g, F, w1, H).path(H); if (b) keep([P0, b], [1]); }
      const lim = T * 1.15; let c = V.filter(v => A.D[v] + Z.D[v] + (F == null ? 0 : A.D[F]) < lim * 1.35 && (F != null || A.D[v] > T * .1)); const most = deep ? 260 : 120; if (c.length > most) { const s = c.length / most; c = Array.from({ length: most }, (_, i) => c[Math.floor(i * s)]); }
      for (const v of c) { await rest(); const poi = g.J[v].n.poi, p = A.path(v); if (!p) continue; const w1 = use(w, p);
        if (F == null) { const b = short(g, v, w1, H).path(H); if (b) keep([p, b], [poi]); }
        else { const m = short(g, v, w1, F).path(F); if (!m) continue; const b = short(g, F, use(w1, m), H).path(H); if (b) keep([p, m, b], [poi, 1]); } }
      // con dos cruces intermedios salen vueltas más redondas
      if (F == null && c.length > 2) for (let i = 0; i < (deep ? 160 : 60); i++) { await rest(); const v = c[Math.floor(rnd() * c.length)], u = c[Math.floor(rnd() * c.length)], q = G.dist(g.J[v].q, g.J[u].q); if (u === v || A.D[v] > T * .5 || q > T * .5 || q < T * .08 || A.D[v] + q + A.D[u] > T * 1.3) continue; const p = A.path(v), w1 = use(w, p), m = short(g, v, w1, u).path(u); if (!m) continue; const b = short(g, u, use(w1, m), H).path(H); if (b) keep([p, m, b], [g.J[v].n.poi, g.J[u].n.poi]); } }
    const R = [], most = deep ? 45 : 24, inside = (a, b) => { let s = 0, t = 0; for (const c of a.cs) { t += c.L; if (b.seen.has(c.i)) s += c.L; } return s / t; };
    for (const c of [...best.values()].sort((a, b) => a.q - b.q)) { if (R.length >= most) break; await rest(); if (R.some(x => inside(x, c) > .85)) continue; R.push(c); }
    const O = []; for (const c of R) { await rest(); const { p, at } = walk(g, H, c.cs); O.push(measure({ p, at: at.map(([i, d]) => [g.J[i].n, d]) }, T)); }
    return O; }

  /* puntos de partida */
  const C0 = W / 1.12, hub0 = only ? E : S; let anchors;
  if (only) { const P = pts.filter(t => t[0] === 'parking').map(t => ({ q: [t[2], t[3]], n: t[1] || 'Aparcamiento', d: G.dist(E, [t[2], t[3]]) })).sort((x, y) => x.d - y.d), ok = P.filter(x => x.d <= .4 * C0); anchors = ok.slice(0, 1);
    // si el más cercano está al lado, también uno desde el que haya que andar
    const o = ok.filter(x => anchors[0].d < .12 * C0 ? x.d > .14 * C0 : angle(G.bearing(E, x.q), G.bearing(E, anchors[0].q)) > 60); if (o.length) anchors.push(o[seed ? Math.floor(rnd() * Math.min(4, o.length)) : 0]);
    if (!anchors.length) { anchors = [{ q: E, n: '', free: 1 }]; notes.push((P[0] ? 'El aparcamiento más cercano que conocemos está a ' + metres(P[0].d) : 'No conocemos ningún aparcamiento cerca') + ': la salida es un punto del camino. Mira antes cómo llegar.'); } }
  else anchors = [{ q: S, n: '' }];

  /* qué preguntar: vueltas ideales en varias direcciones, o de camino a un sitio con interés */
  let f = 1.12; const jobs = [], tried = [], count = W < 14000 ? 2 : 3; let T = W, eNode = null;
  function snapPoi(q, r) { let b = null, bs = 0; for (const t of pts) { const w = worth(t[0]) * (t[1] ? 1 : .6); if (!w || Math.abs(t[2] - q[0]) > r / 1e5) continue; const d = G.dist(q, [t[2], t[3]]), s = w * (1 - d / r); if (d < r && s > bs) { bs = s; b = t; } } return b ? { q: [b[2], b[3]], poi: b } : { q }; }
  function shapes(A) {
    const near = only && !A.free && A.d >= .1 * C0, dir0 = rnd() * 360, hub = only ? E : A.q;
    if (near) { for (const side of [1, -1]) jobs.push({ A, bonus: .3, dir: G.bearing(A.q, E) + side * 50, mk: C => arc(E, A.q, Math.max(C - A.d, A.d * 1.08), side, C - A.d > A.d * 1.9 ? 2 : 1) });
      // el sitio pedido a mitad de camino: ida por un lado y vuelta por el otro
      for (const side of [1, -1]) jobs.push({ A, bonus: .1, dir: G.bearing(A.q, E) + side * 10, pre: C => arc(A.q, E, Math.max(C / 2, A.d * 1.08), side, 1), mk: C => arc(E, A.q, Math.max(C / 2, A.d * 1.08), side, C / 2 > A.d * 1.9 ? 2 : 1) });
      return; }
    for (let i = 0; i < 8; i++) { const dir = dir0 + i * 45, side = rnd() < .5 ? 1 : -1; jobs.push({ A, bonus: rnd() * .1, dir, mk: C => circle(hub, C, dir, side, count) }); }
    const L = []; for (const t of pts) { const w = worth(t[0]) * (t[1] ? 1 : .55); if (w < .25) continue; const q = [t[2], t[3]], d = G.dist(hub, q); if (d < (like0 ? .03 : .1) * C0 || d > (like0 ? .44 : .4) * C0) continue; L.push({ t, q, d, w: w * (1 - .5 * Math.min(1, Math.abs(d / C0 - .27) / .17)) * (seed ? .35 + rnd() * .65 : .9 + rnd() * .1) }); }
    L.sort((x, y) => y.w - x.w); for (const x of L.slice(0, 8)) for (const side of [1, -1]) jobs.push({ A, bonus: (like0 ? 1.4 : .15) + .35 * x.w, dir: G.bearing(hub, x.q) + side * 35, spot: x, mk: C => arc(x.q, hub, Math.max(C - x.d, x.d * 1.08), side, count === 2 && C - x.d < x.d * 2.2 ? 1 : 2) }); }
  function points(j, C) { const w = [{ q: j.A.q }], put = l => { for (const q of l) { const x = snapPoi(q, C * .06); if (G.dist(x.q, end(w).q) > 60) w.push(x); } }; if (j.pre) put(j.pre(C)); if (only && !j.A.free) w.push({ q: E, e: 1 }); if (j.spot) w.push({ q: j.spot.q, poi: j.spot.t }); put(j.mk(C)); w.push({ q: j.A.q }); return w; }
  // apunta qué nodo de la red corresponde a cada punto pedido
  function note(w, L) { w.forEach((x, i) => { const q = i ? end(L[i - 1]) : L[0][0], n = net.node(q); if (!x.poi && !x.e && !x.a && i && i < w.length - 1) return; if (x.poi) { if (G.dist(q, x.q) > 60 || own(x.q)) return; n.poi = x.poi; } marks.add(n); if (x.e) eNode = n; if (x.a) x.a.at = n; }); }
  const shaky = w => w.some(x => doubt.some(d => G.dist(d, x.q) < W * .06) && !(nodes || []).some(n => G.dist(n.q, x.q) < 250)); let nodes = null;
  function explore() { let b = null, bs = -99; const must = tried.length === 1 && jobs.some(j => !j.used && j.spot); // la segunda siempre va a un sitio con interés, si lo hay
    for (const j of jobs) { if (j.used || (must && !j.spot)) continue; let s = j.bonus - (j.A.at ? 0 : .5 * (j.A.bad || 0)); const t = tried.filter(x => x.A === j.A); s += t.length ? Math.min(100, Math.min(...t.map(x => angle(x.dir, j.dir)))) / 100 : 1; s -= .35 * t.length / Math.max(1, tried.length); if (j.spot && tried.some(x => x.spot && x.spot.t === j.spot.t)) s -= .5; if (doubt.length && shaky(points(j, W / f))) s -= .8; if (s > bs) { bs = s; b = j; } }
    if (!b && only && !anchors.some(A => A.free)) { const A = { q: E, n: '', free: 1 }; anchors.push(A); shapes(A); return explore(); } // desde los aparcamientos no sale: vueltas que pasan por el sitio y salen de otro punto
    if (!b) return null; b.used = 1; tried.push(b); return b; }
  const ratios = [];
  async function first(j) { const C = W / f * (good ? 1 : noPath >= 4 ? .45 : noPath >= 2 ? .75 : 1), w = points(j, C); w[0].a = end(w).a = j.A; if (j.A.free && only) w[0].e = 1; const L = await route(w.map(x => x.q)); if (!L) { j.A.bad = (j.A.bad || 0) + 1; return; } return () => { note(w, L); ratios.push(sum(L.map(len)) / C); }; }
  // enlaces: dos puntos conocidos que están cerca pero mal comunicados; preguntar por ahí cierra vueltas nuevas
  async function links(h) {
    const g = net.graph(marks), H = g.of(h); if (H == null) return []; const w = Float64Array.from(g.C, c => c.L), J = []; for (let i = 0; i < g.J.length; i++) if (G.dist(g.J[i].q, h.q) < T * .42) J.push([i, g.J[i].q]);
    for (const c of g.C) if (c.L > T * .06) { const m = c.P[c.P.length >> 1]; if (G.dist(m.q, h.q) < T * .42) J.push([c.a, m.q, G.dist(m.q, g.J[c.a].q)]); }
    await rest(); const step = Math.max(1, J.length / 70), K = []; for (let i = 0; i < J.length; i += step) K.push(J[Math.floor(i)]); const O = [];
    for (const a of K) { await rest(); const t = short(g, a[0], w); for (const b of K) { const d = G.dist(a[1], b[1]); if (b === a || d < Math.max(120, T * .03) || d > T * .22) continue; const x = t.D[b[0]] + (a[2] || 0) + (b[2] || 0); if (x < d * 2.2) continue; O.push([Math.min(5, x / d) + 6 * d / T + rnd() * .5, a[1], b[1]]); } }
    O.sort((a, b) => b[0] - a[0]); return O; }
  // anillos alrededor: cruzan los caminos ya conocidos y los unen entre sí; si algún punto ha fallado antes, se va por lo ya conocido
  async function ring(A, [r, a0]) { const c = A.free || !eNode ? A.at.q : [(A.at.q[0] + eNode.q[0]) / 2, (A.at.q[1] + eNode.q[1]) / 2], w = []; for (let i = 0; i < 9; i++) { let x = dest(c, a0 + 40 * i, T / f * r); if (doubt.length) { let b = null, bd = T / f * r * .35; for (const n of nodes || net.list()) { const d = G.dist(n.q, x); if (d < bd) { bd = d; b = n.q; } } if (!b) continue; if (bd > 250) x = b; } if (!w.length || G.dist(end(w), x) > 60) w.push(x); } if (w.length > 2) await route([...w, w[0]]); }
  const asked = [];
  async function link(O) { // hasta tres enlaces en una sola consulta, uno detrás de otro
    const q = []; let L = 0; for (const [, a, b] of O) { if (q.length >= 6) break; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (asked.some(m => G.dist(m, mid) < T * .06)) continue; const [x, y] = q.length && G.dist(end(q), b) < G.dist(end(q), a) ? [b, a] : [a, b], d = G.dist(a, b) + (q.length ? G.dist(end(q), x) : 0); if (q.length && L + d > T * .9) continue; L += d; asked.push(mid); q.push(x, y); }
    if (q.length > 1) await route(q); }
  // lo que la mejor vuelta repite al salir o al llegar: se busca otro paso
  async function detour(c, h) { const s = repeats(c.p), P = samples(c.p), hit = P.filter((q, i) => s[i] && q[2] < c.L * .5); if (hit.length < 8) return; const far = c.p[Math.floor(c.p.length / 2)], g = Math.max(1, Math.floor(hit.length / 5)), av = hit.filter((q, i) => i % g === (g >> 1) && G.dist(q, h.q) > 120 && G.dist(q, far) > 120 && (!eNode || G.dist(q, eNode.q) > 120)).slice(0, 6).map(q => [+q[0].toFixed(6), +q[1].toFixed(6), 35]); c.fixd = 1; if (!av.length) return; await route([far, h.q], { avoid: av }); }

  /* textos */
  const best1 = c => c.vis.filter(x => !x.own).sort((a, b) => b.w - a.w)[0], title = v => v && (v.n ? named(v.n) : PLAIN[v.t]);
  function why(c, kind) {
    const S0 = c.p[0], place = title(best1(c)), soft = c.road != null && c.road <= .2, hard = c.road != null && c.road >= .5;
    const far = c.p.reduce((a, q) => { const d = G.dist(S0, q); return d > a[0] ? [d, q] : a; }, [0, S0])[1], dir = wind(kind === 'loop' && c.dir != null ? c.dir : G.bearing(S0, far));
    if (kind === 'outback') return (place ? 'Llega hasta ' + place : both ? 'Va al destino' : only ? 'Llega desde el ' + wind(G.bearing(E, S0)) : 'Ida hacia el ' + dir) + ' y vuelve por el mismo camino';
    const road = soft ? 'casi todo por caminos' : hard ? 'con bastante calle o carretera' : '';
    if (kind === 'oneway') return place ? 'Solo ida, pasa por ' + place : 'Solo ida' + (road ? ', ' + road : ', lo más directo');
    const off = !both && c.err > .25 ? (c.ratio > 1 ? ', más larga de lo que pides' : ', más corta de lo que pides') : '', rep = c.over * c.L / 2, back = c.over < .06 ? 'vuelve por otro camino' : 'repite ' + metres(rep);
    if (c.over > .3) return 'Circular solo en parte: ' + metres(rep) + ' se andan dos veces' + (place && !off && place.length < 34 ? '. Pasa por ' + place : '') + off;
    return place && !(off && place.length > 30) ? 'Pasa por ' + place + ' y ' + back + off : 'Vuelta por el ' + dir + (c.over >= .06 ? ', ' + back : road ? ', ' + road : ' sin repetir camino') + off; }
  // corta la línea en tramos con sus puntos de paso
  function item(c, kind, from) {
    const P = [[0, c.a || '']], L = c.L, put = (d, n) => { if (d > 40 && d < L - 40 && P.every(x => Math.abs(x[0] - d) > 40)) P.push([d, n]); };
    if (kind === 'loop') { if (c.e != null) put(c.e, ''); for (const [n, d] of c.at || []) if (n.poi && n.poi[1] && P.length < 5) put(d, n.poi[1]); for (const k of [1 / 3, 2 / 3]) { const d = L * k; if (P.length < 4 && !P.some(x => x[0] && Math.abs(x[0] - d) < L * .16)) put(d, ''); } if (P.length < 3) put(L / 2, ''); } else if (kind === 'outback') P.push([L / 2, c.b || '']);
    P.push([L, kind === 'oneway' ? '' : c.a || '']); P.sort((a, b) => a[0] - b[0]);
    const legs = P.slice(1).map((x, i) => cut(c.p, P[i][0], x[0]).map(q => q.slice(0, 3))), wps = P.map((x, i) => { const q = i ? end(legs[i - 1]) : legs[0][0]; let u = q; if (kind !== 'loop' || i === 0 || i === P.length - 1) for (const z of [S, E, c.A && c.A.q]) if (z && G.dist(z, q) <= 30) { u = z; break; } return [u[0], u[1], x[1]]; });
    if (kind !== 'oneway') wps[wps.length - 1] = wps[0].slice();
    const seen = new Set(), via = []; for (const v of c.vis) if (v.n && !seen.has(v.n) && via.length < 8) { seen.add(v.n); via.push(v.n); }
    return { kind, km: Math.round(L / 10) / 100, wps, legs, over: Math.round(c.over * 100) / 100, road: c.road == null ? null : Math.round(c.road * 100) / 100, via, ...(like0 && c.vis.some(v => like0.has(v.t)) ? { vis0: 1 } : {}), from: only ? c.a || '' : '', why: why(c, kind) }; }
  const there = (p, a, b, W2) => { const r = []; for (let i = p.length - 1; i >= 0; i--) r.push([p[i][0], p[i][1], p[i][2], i < p.length - 1 ? p[i + 1][3] : null]); const c = measure({ p: p.concat(r.slice(1)), a, b }, W2); c.over = 1; return c; };
  const apart2 = l => l.forEach((x, i) => { const o = l.slice(0, i).find(y => y.why === x.why); if (o && Math.abs(o.km - x.km) >= .1) x.why += x.km > o.km ? ' (más larga)' : ' (más corta)'; }); // dos frases iguales
  const snapNote = (q, c, what) => { const d = G.dist(q, c); if (d > 150) notes.push('El camino más cercano está a ' + metres(d) + ' ' + what + ' que has marcado.'); };
  const lost = () => { if (netBad && good) notes.push('Algunas consultas han fallado: puede haber más opciones.'); };
  const fail = () => stop() ? out([]) : netBad && !good ? out([], '', 'net') : out([], '', 'nopath');
  const startName = q => 'Camino a ' + metres(G.dist(q, E)) + ' al ' + wind(G.bearing(E, q));
  // la vuelta pasa por el sitio pedido y se puede empezar en cualquier punto: mejor lejos de él y donde llegue una calle o carretera
  function restart(c, T) { const p = c.p, C = G.cumul(p), L = end(C); let k = 0, bs = -1; for (let i = 1; i < p.length - 1; i++) { const d = G.dist(p[i], E), s = d + (p[i][3] >= .5 || p[i + 1][3] >= .5 ? T * .06 : 0); if (d > 300 && s > bs) { bs = s; k = i; } } if (!k) return null;
    const q = p.slice(k).concat(p.slice(1, k + 1)); q[0] = q[0].slice(); const at = c.at.slice(1).map(([n, d]) => [n, d <= C[k] ? d + L - C[k] : d - C[k]]); return { ...c, smp: null, idx: null, p: q, at, a: startName(q[0]), e: L - C[k] }; }

  /* ---- a preguntar ---- */
  let one = null, D = 0;
  if (both) {
    say('Buscando el camino entre los dos puntos…'); const d = G.dist(S, E), A = anchors[0], wide = W > 3.2 * d; let alt = null, dir = null;
    const run = opt => route([S, E], opt); [dir, alt] = await two(wide ? [() => run()] : [() => run(), () => run({ alt: 1 })]); if (!dir) dir = alt; for (let i = 0; !dir && !dead() && i < 3; i++) dir = await run(i ? { alt: i } : undefined);
    if (stop() || !dir) return fail(); if (G.dist(E, end(dir[0])) > 3000) return out([], '', 'nopath');
    const go = dir[0]; D = len(go); T = free ? 2.3 * D : Math.max(W, 2.1 * D); f = clamp(D / d, 1.05, 2); snapNote(S, go[0], 'de la salida'); snapNote(E, end(go), 'del destino'); A.at = net.node(go[0]); eNode = net.node(end(go)); marks.add(A.at); marks.add(eNode); one = measure({ p: go }, T); if (K === 'oneway') { const l = [item(one, 'oneway')]; if (alt && alt !== dir) { const z = measure({ p: alt[0] }, T); if (like(z, one) < .8 && z.L < one.L * 1.6) l.push(item(z, 'oneway')); } apart2(l); lost(); return out(l, notes.join(' ')); } if (K !== 'loop' && io.partial) io.partial([item(one, 'oneway')]);
    // evitar toda la ida, o solo su parte central
    const block = max => { const c = G.cumul(go), g = Math.max(120, D / (max + 1)), o = []; for (let x = g; x < D - 100 && o.length < max; x += g) { const q = G.at(go, c, x); if (G.dist(q, S) > 140 && G.dist(q, E) > 140) o.push([+q[0].toFixed(6), +q[1].toFixed(6), 35]); } return o; }, no = [null, block(6), block(9).filter((q, i, a) => i >= a.length * .3 && i < a.length * .72)], turn = rnd() < .5 ? 1 : -1;
    for (const [side, av] of [[turn, 1], [-turn, 1], [0, 1], [turn, 2], [-turn, 2], [turn, 0], [-turn, 0]]) if (side || !wide) jobs.push({ A, side, av, run: async () => { const a = Math.max((T - D) / f * (seed ? .85 + rnd() * .3 : 1), d * 1.08), m = side ? arc(E, S, a, side, a > d * 1.9 ? 2 : 1).map(q => snapPoi(q, a * .12)) : [], w = [{ q: E, e: 1 }, ...m, { q: S, a: A }], L = await route(w.map(x => x.q), av && no[av].length ? { avoid: no[av] } : undefined); return L && (() => note(w, L)); } });
  } else { for (const A of anchors) shapes(A); say(only ? 'Buscando cómo llegar hasta aquí…' : 'Buscando caminos alrededor…'); }

  const tell = () => { if (io.partial && !stop()) io.partial([...(both && K !== 'loop' ? [item(one, 'oneway')] : []), ...locked.map(c => item(c, 'loop'))]); };
  const hits = c => !like0 || c.vis.some(v => like0.has(v.t));
  let pool = []; const order = l => l.sort((a, b) => a.cost - b.cost), want = both ? 2 : 3;
  async function weave(deep) { pool = []; for (const A of anchors) { if (!A.at) continue; const l = await loops(A.at, both || (only && !A.free) ? eNode : null, T, deep); for (let c of l) { await rest(); if (stop()) return; if (only) { if (A.free) { c = restart(c, T); if (!c) continue; if (!anchors[0].free) c.cost += .25; } else { c.a = A.n; c.A = A; c.e = (c.at.find(x => x[0] === eNode) || [0, null])[1]; } } else if (both) c.e = (c.at.find(x => x[0] === eNode) || [0, null])[1]; pool.push(c); } } order(pool); if (only) { const p = pool.filter(c => c.A); if (p.length && (await pick(p, 1, 'fair')).length) pool = p; } } // desde un aparcamiento, si se puede
  const seen = () => tried.length >= 7 || (tried.length >= 4 && ratios.length >= 4); // ya hay varias direcciones miradas
  let turnN = 0; const rings = [.2, .12, .28].map(r => [r, rnd() * 360]);
  while (!dead()) {
    if (calls >= 4 || both) { await weave(0); if (stop()) return out([]); if (K === 'outback' && !both && calls >= 6) break; if (!(K === 'outback' && !both)) { let l = await pick(like0 ? pool.filter(hits) : pool, want, 'ideal', locked); if (!l.length && calls >= 5) l = await pick(like0 ? pool.filter(hits) : pool, 1, 'fair'); if (!l.length && like0 && calls >= 8) l = await pick(pool, 1, 'fair'); /* mejor ir enseñando una buena que esperar a la perfecta */ if (l.length > locked.length) { locked = l; tell(); } } if (locked.length >= want || (calls >= 9 && (await pick(pool, want, 'fair')).length >= want)) break; if (left() <= 2 && !both && !(await pick(pool, 1, 'any')).length) break; } // se guardan dos consultas para una ida y vuelta
    say(calls < 5 ? 'Comparando vueltas…' : 'Buscando otros pasos… (' + Math.min(MAX, calls + 2) + ' de ' + MAX + ')');
    const run = [], A = anchors.filter(a => a.at)[turnN % Math.max(1, anchors.filter(a => a.at).length)];
    const o = A && (!both || calls >= 4) && (both || seen()) && rings.shift(); if (o) run.push(() => ring(A, o));
    if (both) for (const j of jobs) { if (!j.used && run.length < (calls < 6 ? 2 : 1)) { j.used = 1; run.push(j.run); } }
    else if (!seen() || !A) { while (run.length < 2) { const j = explore(); if (!j) break; run.push(() => first(j)); } }
    else if (run.length < 2 && !o) { const j = explore(); if (j) run.push(() => first(j)); }
    if (A && run.length < 2) { const c = pool.find(c => c.over > .15 && !c.fixd && c.err < .3 && !A.free); if (c && !(await pick(pool, 1, 'fair')).length) run.push(() => detour(c, A.at)); if (run.length < 2) { const O = await links(A.at); while (run.length < 2 && O.length) { const o = O.splice(0, 1 + (O.length >> 1)); run.push(() => link(o)); } } }
    if (!run.length) break; turnN++; const c0 = calls; for (const g of await two(run)) if (g) g();
    if (ratios.length) { const s = ratios.slice().sort((a, b) => a - b); f = clamp(s[s.length >> 1], .8, 2); } if (doubt.length) nodes = net.list();
    if (calls === c0 && !jobs.some(j => !j.used)) break; }
  if (stop()) return out([]); if (!good) return fail();
  await weave(1); if (stop()) return out([]);
  let res = K === 'outback' && !both ? [] : await choose(pool, want); const none = l => { if (like0 && l.length && !l.some(x => x.vis0)) notes.push('No sale ninguna que pase por los sitios que pides.'); l.forEach(x => delete x.vis0); };

  /* ---- inicio y final ---- */
  if (both) { const items = [item(one, 'oneway')]; let far = false;
    if (!res.length) { await weave(2); res = pool.filter(c => c.over <= .45 && c.err <= 1).slice(0, 1); far = true; } // no de la medida pedida, pero es otra vuelta
    if (stop()) return out([]); for (const c of res) items.push(item(c, 'loop'));
    if (items.length > 1 && far && res[0].err > .3 && (free || 2.1 * D < W)) items.push(item(there(one.p, '', '', T), 'outback'));
    if (items.length < 2) { items.push(item(there(one.p, '', '', T), 'outback')); notes.push('No hemos encontrado otro camino para volver: la vuelta es por el mismo.'); }
    apart2(items); const r = items.slice(1); if (free) { /* no se pidió ninguna distancia */ } else if (D > W * 1.15) notes.push('Solo la ida ya son ' + num(D / 1000) + ' km, más de lo que pedías.'); else if (2.1 * D < W && r[0].kind === 'loop' && Math.abs(r[0].km * 1000 / W - 1) > .25) notes.push('No hemos encontrado una vuelta de ' + num(W / 1000) + ' km; ' + 'esto es lo más parecido.'); else if (r.every(x => x.km * 1000 > W * 1.25)) notes.push('Ir y volver sale más largo de lo que pedías.'); else if (r.every(x => x.km * 1000 < W * .75)) notes.push(r[0].kind === 'loop' ? 'La vuelta sale más corta de lo que pedías.' : 'Ir y volver sale más corto de lo que pedías.');
    if (K === 'loop') items.shift(); none(items); lost(); return out(items, notes.join(' ')); }

  /* ---- solo inicio, o solo final ---- */
  const items = res.map(c => item(c, 'loop'));
  if (res.length < 2 && !(K === 'loop' && res.length)) { // pocas vueltas: también una ida y vuelta por el mejor camino conocido
    const extra = [], need = K === 'outback' ? 3 : res.length ? 1 : 2, cand = [], home = anchors.filter(A => A.at);
    const gather = async () => { cand.length = 0; cand.push(...extra); const g = net.graph(marks), w = Float64Array.from(g.C, c => c.L * (1 + RW * (c.road + .35 * c.unk) / (c.L || 1))), add = (t, i, v, A, max) => { const cs = t.path(v); if (!cs || !cs.length) return; let { p } = walk(g, i, cs); const L = len(p); if (L < 300) return; if (L > max) p = cut(p, 0, max); if (only && A.free) { const n = startName(end(p)), r = there(p, '', '', W); const c = there(r.p.slice((r.p.length - 1) / 2), n, '', W); cand.push(c); } else if (only) { const c = there(p, A.n, '', W); c.A = A; cand.push(c); } else { const n = g.J[v].n.poi && L <= max ? g.J[v].n.poi[1] : ''; const c = there(p, '', n || '', W); cand.push(c); } };
      for (const A of home) { const i = g.of(A.at), t = short(g, i, w); if (only && !A.free) { if (eNode && g.of(eNode) != null) add(t, i, g.of(eNode), A, Infinity); continue; } const V = []; for (let v = 0; v < g.J.length; v++) { const d = t.D[v]; if (d > W * .3 && isFinite(d)) V.push(v); } if (!V.length) { let b = 0; for (let v = 0; v < g.J.length; v++) if (isFinite(t.D[v]) && t.D[v] > t.D[b]) b = v; if (b !== i) V.push(b); } const s = Math.max(1, V.length / 40); for (let k = 0; k < V.length; k += s) { await rest(); add(t, i, V[Math.floor(k)], A, W / 2); } } order(cand); if (like0) cand.sort((a, b) => hits(b) - hits(a)); cand.forEach(c => { c.tip = G.bearing(only ? E : S, only && A0free(c) ? c.p[0] : c.p[(c.p.length - 1) / 2]); }); }, A0free = c => !c.A;
    const sel = async () => { const r = []; for (const c of cand) if (await rest(), r.length < need && c.err <= .3 && r.every(x => like(x, c) < .5 && (only || angle(x.tip, c.tip) >= 35)) && res.every(x => part(c, x) < .5)) r.push(c); return r; };
    if (home.length) await gather(); let r = await sel();
    if (like0 && !only && !r.concat(res).some(hits) && !dead()) { const z = pts.filter(t => like0.has(t[0])).map(t => ({ t, q: [t[2], t[3]], d: G.dist(S, [t[2], t[3]]) })).filter(x => x.d > 250 && x.d < .55 * W).sort((a, b) => Math.abs(a.d - .38 * W) - Math.abs(b.d - .38 * W)).slice(0, 2); const A = anchors[0], l = z.length ? await two(z.map(x => () => route([A.q, x.q]))) : []; l.forEach((L, i) => { if (!L) return; A.at = net.node(L[0][0]); marks.add(A.at); const n = net.node(end(L[0])); if (G.dist(n.q, z[i].q) < 90) n.poi = z[i].t; marks.add(n); if (!home.includes(A)) home.push(A); const c = there(L[0], '', z[i].t[1] || '', W); c.err = Math.min(c.err, c.L < W * 1.5 ? .29 : c.err); extra.push(c); }); if (home.length) { await gather(); r = await sel(); } }
    const poor = r.length >= need && r[0].err > .15; if ((r.length < need || poor) && !dead()) { say('Buscando una ida y vuelta…'); const b = cand.length ? cand[0].tip + 180 : rnd() * 360, A = home[0] || anchors[0]; const l = await two((only && !A.free ? [() => route([A.q, E])] : (poor ? r.map(c => c.tip) : [b, b + 90]).map(b => () => route([A.q, dest(A.q, b, W / 2 / (poor ? 1 : 1.25))])))); if (stop()) return out([]); for (const L of l) if (L) { A.at = net.node(L[0][0]); marks.add(A.at); if (only && !A.free) { eNode = net.node(end(L[0])); marks.add(eNode); } if (!home.includes(A)) home.push(A); } if (home.length) await gather(); r = await sel(); }
    if (stop()) return out([]); if (!r.length && !items.length) r = cand.filter(c => c.L > 600).sort((a, b) => a.err - b.err).slice(0, 1);
    if (r.some(c => c.err <= .15)) for (let i = items.length - 1; i >= 0; i--) if (res[i].err > .3) items.splice(i, 1);
    for (const c of r) items.push(item(c, 'outback')); if (!items.some(x => x.kind === 'loop') && r.length && K !== 'outback') notes.push('No hemos encontrado una vuelta circular razonable: te proponemos ir y volver por el mismo camino.'); }
  if (!items.length) return fail();
  apart2(items);
  if (items.every(x => Math.abs(x.km * 1000 / W - 1) > .22)) notes.push('No hemos encontrado nada de ' + num(W / 1000) + ' km; esto es lo más parecido.');
  if (only && !anchors[0].free && items.some(x => /^Camino a /.test(x.from))) notes.push('Alguna salida es un punto del camino, no un aparcamiento: mira antes cómo llegar.');
  const p0 = [].concat(...items[0].legs); if (!only) snapNote(S, p0[0], 'de la salida');
  else { const d = G.nearest(p0, G.cumul(p0), E).d; if (d > 150) notes.push('El camino más cercano pasa a ' + metres(d) + ' del destino que has marcado.'); }
  none(items); lost(); return out(items, notes.join(' '));
}

/* ---- rutas que ya existen, cerca de un punto ---- */
function near(q, routes, max) {
  const ky = 111195, kx = ky * Math.cos(q[0] * RAD), M = max == null ? Infinity : max, o = [];
  for (const r of routes || []) { let b = Infinity; for (const l of r.lines || []) { let px = 0, py = 0; for (let i = 0; i < l.length; i++) { const x = (l[i][1] - q[1]) * kx, y = (l[i][0] - q[0]) * ky; let d; if (!i) d = Math.hypot(x, y); else { const m = Math.min(b, M); if ((x > m && px > m) || (x < -m && px < -m) || (y > m && py > m) || (y < -m && py < -m)) { px = x; py = y; continue; } const dx = x - px, dy = y - py, s = dx * dx + dy * dy, t = s ? clamp(-(px * dx + py * dy) / s, 0, 1) : 0; d = Math.hypot(px + t * dx, py + t * dy); } if (d < b) b = d; px = x; py = y; } }
    if (b <= M && b < Infinity) o.push({ r, d: Math.round(b) }); }
  return o.sort((a, b) => a.d - b.d || (a.r.km || 0) - (b.r.km || 0)); }

const api = { propose, near, _: { overlap, alike, arc, circle, len, line, repeats } };
if (typeof module !== 'undefined') module.exports = api; root.PL = api;
})(typeof window !== 'undefined' ? window : globalThis);
