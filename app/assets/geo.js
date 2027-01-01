// Vereda · geometría, avisos de cruce, tiempos y ficheros GPX. Sin dependencias (se prueba también en Node).
(function (root) {
'use strict';
const K = Math.PI / 180, RT = 6371008;
function dist(a, b) { const x = (b[1] - a[1]) * K * Math.cos((a[0] + b[0]) * K / 2), y = (b[0] - a[0]) * K; return Math.hypot(x, y) * RT; }
function bearing(a, b) { const x = (b[1] - a[1]) * Math.cos((a[0] + b[0]) * K / 2), y = b[0] - a[0]; return (Math.atan2(x, y) / K + 360) % 360; }
function norm(d) { return ((d + 540) % 360) - 180; }
function cumul(p) { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + dist(p[i - 1], p[i])); return c; }
function at(p, c, d) { // punto a la distancia d
  const L = c[c.length - 1]; if (d <= 0) return p[0].slice(0, 2); if (d >= L) return p[p.length - 1].slice(0, 2);
  let a = 0, b = c.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (c[m] <= d) a = m; else b = m; }
  const t = (d - c[a]) / ((c[b] - c[a]) || 1); return [p[a][0] + (p[b][0] - p[a][0]) * t, p[a][1] + (p[b][1] - p[a][1]) * t];
}
function sample(p, n) { const c = cumul(p), L = c[c.length - 1], o = []; for (let i = 0; i < n; i++) o.push(at(p, c, L * i / (n - 1))); return o; }
function enc(p, f = 1e6) { let o = '', a = 0, b = 0; const g = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const q of p) { const x = Math.round(q[0] * f), y = Math.round(q[1] * f); o += g(x - a) + g(y - b); a = x; b = y; } return o; }
function dec(s, f = 1e6) { const o = []; let i = 0, a = 0, b = 0; const g = () => { let r = 0, sh = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 31) << sh; sh += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { a += g(); b += g(); o.push([a / f, b / f]); } return o; }
function simplify(p, tol) { if (p.length < 3) return p.slice(); const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let m = 0, mi = -1; for (let i = a + 1; i < b; i++) { const d = segProj(p[i], p[a], p[b]).d; if (d > m) { m = d; mi = i; } } if (m > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return p.filter((_, i) => keep[i]); }
function segProj(q, a, b) { const cx = Math.cos(q[0] * K) * K * RT, cy = K * RT, ax = (a[1] - q[1]) * cx, ay = (a[0] - q[0]) * cy, bx = (b[1] - q[1]) * cx, by = (b[0] - q[0]) * cy, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0; return { d: Math.hypot(ax + t * dx, ay + t * dy), t }; }
function nearest(p, c, q) { let bd = 1e12, ba = 0; for (let i = 1; i < p.length; i++) { const r = segProj(q, p[i - 1], p[i]); if (r.d < bd) { bd = r.d; ba = c[i - 1] + r.t * (c[i] - c[i - 1]); } } return { d: bd, along: ba }; }
// todas las veces que la ruta pasa junto a q
function passes(p, c, q, tol) { const o = []; let cur = null; const dl = tol / 80000; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i];
    if (Math.min(a[0], b[0]) - dl > q[0] || Math.max(a[0], b[0]) + dl < q[0] || Math.min(a[1], b[1]) - dl > q[1] || Math.max(a[1], b[1]) + dl < q[1]) continue;
    const r = segProj(q, a, b); if (r.d <= tol) { const al = c[i - 1] + r.t * (c[i] - c[i - 1]); if (cur && al - cur.last < 30) { cur.last = al; if (r.d < cur.d) { cur.d = r.d; cur.along = al; } } else { cur = { d: r.d, along: al, last: al }; o.push(cur); } } }
  return o; }
// Cruces: nodos de la red de caminos donde sale algún camino que NO es el de la ruta
function junctions(p, ways, tol) {
  const c = cumul(p), L = c[c.length - 1], N = new Map();
  for (const w of ways) { const g = w.g; for (let i = 0; i < g.length; i++) { const k = g[i][0].toFixed(6) + g[i][1].toFixed(6); let n = N.get(k); if (!n) N.set(k, n = { q: g[i], nb: [] }); if (i) n.nb.push([g[i - 1], w]); if (i < g.length - 1) n.nb.push([g[i + 1], w]); } }
  const out = [];
  for (const n of N.values()) { if (n.nb.length < 3) continue;
    for (const ps of passes(p, c, n.q, tol)) { const d = ps.along; if (d < 8 || d > L - 8) continue;
      const here = at(p, c, d), back = bearing(here, at(p, c, d - 14)), fwd = bearing(here, at(p, c, d + 14));
      const br = []; let name = '';
      for (const [q, w] of n.nb) { const b = bearing(n.q, q), db = Math.abs(norm(b - back)), df = Math.abs(norm(b - fwd)); if (df < 28 && df <= db) { if (w.n) name = w.n; } else if (db >= 28) br.push(Math.round(b)); }
      if (br.length) out.push({ d: Math.round(d), i: Math.round((back + 180) % 360), o: Math.round(fwd), b: br, n: name }); } }
  out.sort((a, b) => a.d - b.d);
  return out.filter((j, i) => !i || j.d - out[i - 1].d > 3);
}
const TXT = { L: 'gira a la izquierda', R: 'gira a la derecha', l: 'sigue por la izquierda', r: 'sigue por la derecha', H: 'gira cerrado a la izquierda', J: 'gira cerrado a la derecha', U: 'da media vuelta', N: 'nota', S: 'sigue recto', F: 'final de la ruta' };
function turnKind(t, br) { const a = Math.abs(t);
  if (a > 160) return 'U'; if (a > 125) return t < 0 ? 'H' : 'J'; if (a > 52) return t < 0 ? 'L' : 'R';
  const comp = br.filter(x => Math.abs(x) < 60 && Math.abs(x - t) < 75); // bifurcación: otro camino también sale "casi recto"
  if (comp.length) { const left = comp.every(x => t < x), right = comp.every(x => t > x); if (left) return 'l'; if (right) return 'r'; return 'S'; }
  if (a > 32) return t < 0 ? 'l' : 'r'; return 'S'; }
// juncs = null -> no hay red de caminos: se avisa de las curvas marcadas
function cues(p, juncs, reversed) {
  const c = cumul(p), L = c[c.length - 1]; let o = [];
  if (juncs) { for (const j of juncs) { const inn = reversed ? (j.o + 180) % 360 : j.i, ou = reversed ? (j.i + 180) % 360 : j.o, d = reversed ? L - j.d : j.d;
      const k = turnKind(norm(ou - inn), j.b.map(b => norm(b - inn))); o.push({ d, k, n: reversed ? '' : j.n }); }
    // ramal de ida y vuelta (un mirador, una ermita): hay que avisar de la media vuelta aunque no haya cruce
    for (let i = 1; i < c.length - 1; i++) { const d = c[i]; if (d < 50 || d > L - 50 || dist(at(p, c, d - 20), at(p, c, d)) < 12 || [15, 30, 50].some(w => dist(at(p, c, d - w), at(p, c, d + w)) > 7)) continue; if (!o.some(x => x.k !== 'S' && Math.abs(x.d - d) < 45)) o.push({ d, k: 'U', n: '' }); }
    o.sort((a, b) => a.d - b.d); }
  else { for (let d = 25; d < L - 25; d += 8) { const q = at(p, c, d), t = norm(bearing(q, at(p, c, d + 22)) - bearing(at(p, c, d - 22), q)); if (Math.abs(t) > 48) { const last = o[o.length - 1]; if (last && d - last.d < 45) { if (Math.abs(t) > Math.abs(last.t)) { last.d = d; last.t = t; last.k = turnKind(t, []); } } else o.push({ d, t, k: turnKind(t, []) }); } } }
  // la vuelta de un "ida y vuelta" no es un cruce; los giros pegados se juntan
  const r = [];
  for (const q of o) { const last = r[r.length - 1]; if (last && q.d - last.d < 28) { if (q.k === 'S') continue; if (last.k === 'S') { r.pop(); } else { if (!last.m) { last.t2 = ' y enseguida ' + TXT[q.k]; last.m = 1; } continue; } } r.push(q); }
  const res = r.map(q => ({ d: Math.round(q.d), k: q.k, t: TXT[q.k] + (q.n && q.k !== 'S' ? ' por ' + q.n : '') + (q.t2 || '') }));
  res.push({ d: Math.round(L), k: 'F', t: TXT.F }); return res;
}
function climb(e, h = 5) { let u = 0, d = 0, r = e[0]; for (const z of e) { if (z - r >= h) { u += z - r; r = z; } else if (r - z >= h) { d += r - z; r = z; } } return [Math.round(u), Math.round(d)]; }
function minutes(km, up, down) { const h = km / 4.2, v = up / 350 + down / 600; return Math.round((Math.max(h, v) + Math.min(h, v) / 2) * 60); }
function effort(km, up) { const e = km + up / 100; return e < 10 ? 'Fácil' : e < 18 ? 'Moderada' : e < 28 ? 'Exigente' : 'Muy exigente'; }
// firme: 0 calle · 1 carretera o camino asfaltado · 2 pista · 3 senda
function way(t) { const h = t.highway || '', s = t.surface || '', hard = /^(asphalt|concrete|paved|paving|sett|cobble)/.test(s), soft = /^(unpaved|gravel|fine_gravel|dirt|ground|compacted|earth|grass|pebble|sand)/.test(s);
  if (/^(residential|living_street|pedestrian|steps|service)$/.test(h) || (h === 'footway' && !soft)) return 0; if (/^(primary|secondary|tertiary|unclassified|road|cycleway)/.test(h)) return soft ? 2 : 1; if (h === 'track') return hard ? 1 : 2; return hard ? 0 : 3; }
function pct(a) { const T = a.reduce((x, y) => x + y, 0) || 1; return a.map(v => Math.round(v / T * 100)); }
function surf(p, ways) { const a = [0, 0, 0, 0], n = Math.min(160, Math.max(12, p.length)); for (const q of sample(p, n)) { let b = 25, k = -1; for (const w of ways) for (let i = 1; i < w.g.length; i++) { if (Math.abs(w.g[i][0] - q[0]) > .02) continue; const d = segProj(q, w.g[i - 1], w.g[i]).d; if (d < b) { b = d; k = w.k; } } if (k >= 0) a[k]++; } return a.some(v => v) ? pct(a) : null; }
function env(s) { return !s ? '' : s[0] >= 45 ? 'Urbana' : s[0] + s[1] >= 45 ? 'Mixta' : 'Naturaleza'; }
// Waymarked Trails (OpenStreetMap): une los tramos ya ordenados
// une trozos sueltos (con solapes y huecos cortos) en una sola línea, empezando por el más cercano a q
function stitch(lines, q) { const L = lines.filter(l => l.length > 1).map(l => ({ p: l, c: cumul(l) })); if (!L.length) return null; const len = o => o.c[o.c.length - 1]; let s = L[0], bd = 1e12; for (const o of L) { const d = (q ? nearest(o.p, o.c, q).d : 0) - Math.min(len(o), 400) / 100; if (d < bd) { bd = d; s = o; } }
  let ch = s.p.slice(), gap = 0; const used = new Set([s]);
  const grow = () => { for (;;) { const end = ch[ch.length - 1], cc = cumul(ch); let best = null, bg = 0; for (const tol of [25, 160]) { let bl = 12; for (const o of L) { if (used.has(o)) continue; const n = nearest(o.p, o.c, end); if (n.d > tol) continue; for (const dir of [1, -1]) { const p = dir > 0 ? o.p : o.p.slice().reverse(), oc = dir > 0 ? o.c : cumul(p), al = dir > 0 ? n.along : len(o) - n.along, rem = [at(p, oc, al)].concat(p.filter((_, i) => oc[i] > al + .5)); if (rem.length < 2) continue; const rl = cumul(rem).pop(); if (rl <= bl) continue; const pr = sample(rem, 6).slice(1); if (pr.filter(x => nearest(ch, cc, x).d < 12).length > 2) continue; bl = rl; best = [o, rem]; bg = n.d; } } if (best) break; } if (!best) return; used.add(best[0]); if (bg > gap) gap = bg; ch = ch.concat(dist(end, best[1][0]) < 1 ? best[1].slice(1) : best[1]); } };
  grow(); ch.reverse(); grow(); return { p: ch, gap: Math.round(gap) }; }
// reparte una línea entre cuadros del mapa: {cuadro: [líneas]}
function split(p, key) { const o = {}; let k = null, l = null; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = key((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); if (n !== k) { k = n; l = [a]; (o[k] = o[k] || []).push(l); } l.push(b); } return o; }
function merc(q) { return [(2 * Math.atan(Math.exp(q[1] / 6378137)) - Math.PI / 2) / K, q[0] / 6378137 / K]; }
function fromWMT(d) { const ws = []; (function f(m) { for (const s of m || []) { if (s.geometry) ws.push(s); else f(s.ways || s.main || s.forward); } })(d.route && d.route.main);
  const p = [], mix = [0, 0, 0, 0]; let gap = 0, nw = 0; for (const w of ws) { mix[way(w.tags || {})] += w.length || 0; let g = w.geometry.coordinates.map(merc); if (nw++ === 1) { const m = q => Math.min(dist(q, g[0]), dist(q, g[g.length - 1])); if (m(p[0]) < m(p[p.length - 1]) - 1) p.reverse(); } if (p.length) { const e = p[p.length - 1], a = dist(e, g[0]), b = dist(e, g[g.length - 1]); if (a > 1 && b < a) g.reverse(); const x = Math.min(a, b); if (x > gap) gap = x; if (x < 1) g.shift(); } for (const q of g) p.push(q); }
  return { p, gap: Math.round(gap), sf: pct(mix) }; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]); }
function toGPX(name, pts, pois) { // pts: [lat,lon,ele?,ms?]
  return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Vereda" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>' + (name = String(name || '').replace(/[\x00-\x1f]+/g, ' '), esc(name)) + '</name></metadata>\n' +
    (pois || []).map(q => `<wpt lat="${q.lat}" lon="${q.lon}"><name>${esc(String(q.n || '').replace(/[\x00-\x1f]+/g, ' '))}</name></wpt>\n`).join('') + '<trk><name>' + esc(name) + '</name><trkseg>\n' +
    pts.map(q => q === null ? '</trkseg><trkseg>' : `<trkpt lat="${q[0].toFixed(6)}" lon="${q[1].toFixed(6)}">${q[2] ? '<ele>' + (+q[2]).toFixed(1) + '</ele>' : ''}${q[3] ? '<time>' + new Date(q[3]).toISOString() + '</time>' : ''}</trkpt>`).join('\n') + '\n</trkseg></trk>\n</gpx>\n'; }
function parseTrack(text, P) { const x = new P().parseFromString(text.trim(), 'text/xml'), all = t => Array.from(x.getElementsByTagNameNS ? x.getElementsByTagNameNS('*', t) : x.getElementsByTagName(t));
  const kid = (e, t) => { for (const c of Array.from(e.childNodes)) if (c.localName === t || c.nodeName === t) return c.textContent.trim(); return ''; };
  let pts = all('trkpt'); if (!pts.length) pts = all('rtept');
  const num = s => parseFloat(String(s).replace(',', '.')), pt = e => { const z = num(kid(e, 'ele')); return [num(e.getAttribute('lat')), num(e.getAttribute('lon')), isFinite(z) ? z : null]; };
  // varios recorridos en un archivo: se unen si uno empieza donde acaba el otro; si no, se coge el más largo
  let more = false; const join = l => { l = l.map(a => a.filter(q => isFinite(q[0]) && isFinite(q[1]))).filter(a => a.length > 1); if (!l.some((a, i) => i && dist(l[i - 1][l[i - 1].length - 1], a[0]) > 300)) return [].concat(...l); more = true; return l.reduce((a, b) => cumul(b).pop() > cumul(a).pop() ? b : a); };
  const tk = all('trk'); let p = tk.length > 1 && pts[0] && pts[0].localName === 'trkpt' ? join(tk.map(t => Array.from(t.getElementsByTagNameNS('*', 'trkpt')).map(pt))) : pts.map(pt);
  if (!p.length) { const best = []; for (const e of all('coordinates')) { const q = e.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(a => a.length > 1 && isFinite(a[0]) && isFinite(a[1])).map(a => [a[1], a[0], isFinite(a[2]) && a[2] ? a[2] : null]); best.push(q); } p = join(best); }
  if (!p.length) p = all('coord').map(e => e.textContent.trim().split(/\s+/).map(Number)).map(a => [a[1], a[0], a[2] || null]); // KML gx:Track
  if (!p.length) p = all('Trackpoint').map(e => { const g = t => { const x = e.getElementsByTagNameNS('*', t)[0]; return x ? parseFloat(x.textContent) : NaN; }; return [g('LatitudeDegrees'), g('LongitudeDegrees'), g('AltitudeMeters') || null]; }); // TCX
  p = p.filter(q => isFinite(q[0]) && isFinite(q[1]) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180);
  const w = all('wpt').map(e => ({ n: kid(e, 'name') || 'Punto', lat: +e.getAttribute('lat'), lon: +e.getAttribute('lon'), t: 'wpt' })).filter(q => isFinite(q.lat) && isFinite(q.lon) && Math.abs(q.lat) <= 90);
  const trk = all('trk')[0] || all('rte')[0] || all('metadata')[0] || all('Placemark').find(e => ['LineString', 'Track'].some(t => e.getElementsByTagNameNS('*', t).length)) || all('Placemark')[0] || all('Course')[0]; return { name: trk ? kid(trk, 'name') || kid(trk, 'Name') : '', p, w, more, bad: all('parsererror').length > 0 }; }
// teselas que cubren la ruta
function tileXY(q, z) { const n = 2 ** z, s = Math.sin(q[0] * K); return [(q[1] + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; }
const LEV = { v: [[6, 0], [7, 0], [8, 0], [9, 0], [10, 6000], [11, 6000], [12, 4000], [13, 2000], [14, 1200]], d: [[6, 0], [7, 0], [8, 0], [9, 0], [10, 0], [11, 4000], [12, 3000]], x: [[11, 4000], [12, 3000], [13, 1500], [14, 900], [15, 500], [16, 350], [17, 130]] };
function corridor(p, layer) { const S = new Set(), c = cumul(p), L = c[c.length - 1]; for (const [z, m] of LEV[layer] || LEV.x) { const mpt = 40075016 * Math.cos(p[0][0] * K) / 2 ** z, r = m / mpt; for (let d = 0; d <= L + 1; d += Math.max(40, mpt / 4)) { const [x, y] = tileXY(at(p, c, d), z); for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) for (let j = Math.floor(y - r); j <= Math.floor(y + r); j++) S.add(layer + '/' + z + '/' + i + '/' + j); } } return [...S]; }
// salida y puesta de sol del día de t, en milisegundos; dawn y dusk son el principio y el final de la claridad
function sun(lat, lon, t) { const T = 2 * Math.PI, lw = -lon * K, d = t / 864e5 - 10957.5, ds = .0009 + lw / T + Math.round(d - .0009 - lw / T), M = K * (357.5291 + .98560028 * ds), l = M + K * (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M) + .0003 * Math.sin(3 * M)) + K * 102.9372 + Math.PI, de = Math.asin(Math.sin(l) * Math.sin(K * 23.4397)), n = ds + .0053 * Math.sin(M) - .0069 * Math.sin(2 * l);
  const H = h => Math.acos(Math.max(-1, Math.min(1, (Math.sin(h * K) - Math.sin(lat * K) * Math.sin(de)) / (Math.cos(lat * K) * Math.cos(de))))) / T, ms = x => (x + 10957.5) * 864e5, a = H(-.833), b = H(-6); return { rise: ms(n - a), set: ms(n + a), dawn: ms(n - b), dusk: ms(n + b) }; }
// Volver por donde se ha venido: del rastro grabado (null = corte) al camino de regreso, sin repetir vueltas ni desvíos. r = ruta que se seguía ({p, j}): donde coincide se usa su trazado, que es más limpio
function retrace(trk, here, r) {
  const raw = []; let gap = 0, cut = false; for (const q of trk) { if (!q) { cut = true; continue; } if (cut && raw.length) gap = Math.max(gap, dist(raw[raw.length - 1], q)); cut = false; raw.push(q); }
  if (!raw.length) return null; if (here && dist(raw[raw.length - 1], here) > 1) raw.push([here[0], here[1], raw[raw.length - 1][2]]);
  const S = [raw[0]]; for (let i = 1; i < raw.length; i++) { const a = raw[i - 1], b = raw[i], n = Math.max(1, Math.ceil(dist(a, b) / 8)); for (let k = 1; k <= n; k++) S.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, k * 2 > n ? b[2] : a[2]]); }
  // desde aquí se salta siempre al punto más antiguo que esté al lado: así no se repiten bucles ni ramales
  const cy = 111195 / 12, cx = cy * Math.cos(S[0][0] * K), M = new Map(), kk = (y, x) => y + ',' + x, cell = q => [Math.floor(q[0] * cy), Math.floor(q[1] * cx)];
  S.forEach((q, i) => { const k = kk(...cell(q)), a = M.get(k); if (a) a.push(i); else M.set(k, [i]); });
  let i = S.length - 1; const o = [S[i]]; while (i > 0) { let j = i - 1; const [y, x] = cell(S[i]); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const k of M.get(kk(y + u, x + v)) || []) { if (k >= j) break; if (dist(S[k], S[i]) <= 12) { j = k; break; } } o.push(S[j]); i = j; }
  let p = [], ra = []; const plain = a => { const m = simplify(a.map(q => [q[0], q[1]]), 5); ra.push([p.length ? p[p.length - 1] : m[0], m[m.length - 1]]); p.push(...m); };
  if (r && r.p.length > 1) { const c = cumul(r.p), at0 = []; let m = null;
    for (const q of o) { const w = passes(r.p, c, q, 18); let b = null; for (const z of w) if (!b || (m == null ? z.d < b.d : Math.abs(z.along - m) < Math.abs(b.along - m))) b = z; m = b && (m == null || Math.abs(b.along - m) <= 45) ? b.along : b ? w.reduce((a, z) => z.d < a.d ? z : a).along : null; at0.push(m); }
    let k = 0, free = []; while (k < o.length) { let e = k; if (at0[k] != null) while (e + 1 < o.length && at0[e + 1] != null && Math.abs(at0[e + 1] - at0[e]) <= 45) e++;
      const a = at0[k], b = at0[e], len = at0[k] == null ? 0 : cumul(o.slice(k, e + 1)).pop(), d = Math.abs(b - a);
      if (e > k + 2 && d > 30 && Math.abs(len - d) < len * .35 + 30) { if (free.length) { plain(free); free = []; } const lo = Math.min(a, b), hi = Math.max(a, b), s = [at(r.p, c, lo), ...r.p.filter((_, i) => c[i] > lo + 1 && c[i] < hi - 1).map(q => [q[0], q[1]]), at(r.p, c, hi)]; p.push(...(a > b ? s.reverse() : s)); }
      else free.push(...o.slice(k, e + 1)); k = e + 1; }
    if (free.length) plain(free); } else plain(o);
  p = p.filter((q, i) => !i || dist(q, p[i - 1]) > .5); if (p.length < 2) return null; const cp = cumul(p), L = cp[cp.length - 1];
  let cu; if (r && r.j && r.j.length) { const c = cumul(r.p), js = []; for (const j of r.j) for (const ps of passes(p, cp, at(r.p, c, j.d), 10)) { const d = ps.along; if (d < 8 || d > L - 8) continue; const h = at(p, cp, d), bk = bearing(h, at(p, cp, d - 14)), fw = bearing(h, at(p, cp, d + 14)), br = [...j.b, j.o, (j.i + 180) % 360].filter(b => Math.abs(norm(b - bk)) >= 28 && Math.abs(norm(b - fw)) >= 28); if (br.length) js.push({ d: Math.round(d), i: Math.round((bk + 180) % 360), o: Math.round(fw), b: br, n: '' }); }
    js.sort((a, b) => a.d - b.d); cu = cues(p, js.filter((j, i) => !i || j.d - js[i - 1].d > 3), false); cu.pop(); const fr = ra.map(z => z.map(q => nearest(p, cp, q).along)); cues(p, null, false).forEach(q => { if (q.k !== 'F' && fr.some(z => q.d > Math.min(...z) && q.d < Math.max(...z)) && !cu.some(x => Math.abs(x.d - q.d) < 45)) cu.push(q); }); cu.sort((a, b) => a.d - b.d); }
  else { cu = cues(p, null, false); cu.pop(); }
  cu.push({ d: Math.round(L), k: 'F', t: 'punto de salida' });
  let el = o.map(q => q[2]).filter(z => z); if (el.length > 9) { const f = el.map((_, i) => { const w = el.slice(Math.max(0, i - 6), i + 7); return w.reduce((a, b) => a + b, 0) / w.length; }); el = Array.from({ length: 80 }, (_, i) => Math.round(f[Math.round(i * (f.length - 1) / 79)])); } else el = null;
  return { p, ele: el, cues: cu, km: L / 1000, gap }; }
// ---- teselas vectoriales (MVT) de líneas: [{ l: capa, p: propiedades, g: [[[lat, lon], …], …] }], cortadas justo en el borde de la tesela
function mvt(buf, z, x, y) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), td = new TextDecoder(), out = []; let i = 0;
  const vi = () => { let r = 0, m = 1, c; do { c = b[i++]; r += (c & 127) * m; m *= 128; } while (c > 127 && i < b.length + 1); return r; }, zz = n => n % 2 ? -(n + 1) / 2 : n / 2;
  const each = (end, f) => { while (i < end) { const t = vi(), w = t & 7, k = t >>> 3; if (w === 2) { const n = vi(), e = i + n; if (e > b.length) throw new Error('tesela cortada'); f(k, w, e); i = e; } else { const s = i; f(k, w, 0); i = s; if (w === 0) vi(); else if (w === 5) i += 4; else if (w === 1) i += 8; else throw new Error('tesela rara'); } } };
  const str = e => td.decode(b.subarray(i, e)), N = 2 ** z;
  each(b.length, (k, w, e) => { if (k !== 3) return; let name = '', ext = 4096; const keys = [], vals = [], fe = [];
    each(e, (k, w, e) => { if (k === 1) name = str(e); else if (k === 3) keys.push(str(e)); else if (k === 5) ext = vi(); else if (k === 2) fe.push([i, e]);
      else if (k === 4) { let v = null; each(e, (k, w, e) => { v = k === 1 ? str(e) : k === 2 ? dv.getFloat32(i, true) : k === 3 ? dv.getFloat64(i, true) : k === 6 ? zz(vi()) : k === 7 ? !!vi() : vi(); }); vals.push(v); } });
    const ll = q => [Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + q[1] / ext) / N))) / K, (x + q[0] / ext) / N * 360 - 180];
    for (const [s, e] of fe) { const p = {}, L = []; let ty = 0, id = 0; i = s;
      each(e, (k, w, e) => { if (k === 1) id = vi(); else if (k === 3) ty = vi(); else if (k === 2) { while (i < e) { const a = vi(), c = vi(); p[keys[a]] = vals[c]; } } else if (k === 4) { let px = 0, py = 0, cur = null; while (i < e) { const c = vi(), op = c & 7; for (let n = c >>> 3; n > 0; n--) { if (op === 7) continue; px += zz(vi()); py += zz(vi()); if (op === 1) L.push(cur = [[px, py]]); else if (cur) cur.push([px, py]); } } } });
      if (ty === 2) out.push({ l: name, id, p, g: L.flatMap(l => clip(l, ext)).map(l => Object.assign(l.map(ll), { a: l.a, z: l.z, t: x + '/' + y })) }); } });
  return out; }
function clip(l, E) { const o = []; let cur = null; for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], dx = l[i][0] - ax, dy = l[i][1] - ay; let a = 0, z = 1, ok = true;
    for (const [p, q] of [[-dx, ax], [dx, E - ax], [-dy, ay], [dy, E - ay]]) { if (!p) { if (q < 0) ok = false; } else { const r = q / p; if (p < 0) a = Math.max(a, r); else z = Math.min(z, r); } }
    if (!ok || a > z || (a === z && (dx || dy))) { cur = null; continue; } const A = [ax + a * dx, ay + a * dy], B = [ax + z * dx, ay + z * dy]; if (!cur || a > 0) { o.push(cur = [A]); cur.a = a > 0 || i > 1; } cur.push(B); cur.z = z < 1; if (z < 1) cur = null; }
  return o; }
// une los trozos de una misma línea repartida en teselas: cada uno sigue donde acaba el anterior, en su sentido
function weave(parts, tol = 20, st) { const w = weave0(parts, tol), p = w && w.p; if (!p || !st || dist(p[0], p[p.length - 1]) > 60 || dist(p[0], st) < 60) return w; // al recortar un circuito se pierde dónde empezaba
  let k = 0; p.forEach((q, i) => { if (dist(q, st) < dist(p[k], st)) k = i; }); if (k && k < p.length - 1) w.p = p.slice(k).concat(p.slice(dist(p[0], p[p.length - 1]) < 1 ? 1 : 0, k + 1)); return w; }
function weave0(parts, tol) { const L = parts.filter(l => l.length > 1); if (!L.length) return null; const pr = [];
  L.forEach((a, i) => L.forEach((b, j) => { if (i === j || (a.t && a.t === b.t && a.z && b.a)) return; const d = dist(a[a.length - 1], b[0]); if (d < tol) pr.push([d + (a.z && b.a ? 0 : 1000), i, j]); })); // primero los cortes del borde; entre trozos de la misma tesela no hay corte pr.sort((a, b) => a[0] - b[0]);
  const nx = new Map(), pv = new Map(), up = L.map((_, i) => i), root = i => up[i] === i ? i : up[i] = root(up[i]);
  for (const [, i, j] of pr) if (!nx.has(i) && !pv.has(j) && root(i) !== root(j)) { nx.set(i, j); pv.set(j, i); up[root(i)] = root(j); }
  const ch = []; L.forEach((_, i) => { if (pv.has(i)) return; const c = []; for (let k = i; k != null; k = nx.get(k)) for (const q of L[k]) if (!c.length || dist(c[c.length - 1], q) > .05) c.push(q); if (c.length > 1) ch.push(c); });
  if (!ch.length) return null; if (ch.length === 1) return { p: ch[0], gap: 0 };
  // varias partes de verdad: se empieza por la más larga y se va cogiendo la más cercana por cualquiera de las dos puntas
  ch.sort((a, b) => cumul(b).pop() - cumul(a).pop()); let p = ch.shift(), gap = 0; while (ch.length) { let b = null; ch.forEach((c, i) => { const s = c[0], e = c[c.length - 1], a = p[0], z = p[p.length - 1]; for (const [d, m] of [[dist(z, s), 0], [dist(z, e), 1], [dist(a, e), 2], [dist(a, s), 3]]) if (!b || d < b[0]) b = [d, m, i]; });
    const c = ch.splice(b[2], 1)[0]; if (b[1] === 1 || b[1] === 3) c.reverse(); if (b[0] > 1500) continue; gap = Math.max(gap, b[0]); p = b[1] < 2 ? p.concat(c) : c.concat(p); }
  return { p, gap: Math.round(gap) }; }
// «PR-TO 021. Ruta tal», «GR-7. Etapa 75S. Uno-Otro» -> { ref, n, e }
function refOf(s) { const m = /^\s*(GR|PR|SL)(?:C(?=-[A-Z]))?[\s.-]*(?:([A-Z]{1,3})[\s.-]*)?0*(\d+(?:\.\d+)?)(?:\s?([A-Z]{1,2})(?![A-Za-zÀ-ÿ]))?(.*)$/i.exec(String(s || '').replace(/\s+/g, ' ')); if (!m || (m[2] && m[2] !== m[2].toUpperCase() && !/^\s*\w\wC?[\s.-]/.test(s))) return null;
  let n = m[5].replace(/^[\s.,:;_–-]+/, ''), e = ''; const t = /^((?:etapa|tramo|variante|derivaci[oó]n|enlace)\s*[\dA-Z.]{0,5}?)(?:[.:,]\s*|\s+-\s*|\s+(?=[A-ZÁÉÍÓÚÑ])|$)/i.exec(n); if (t) { e = t[1].replace(/\b0+(\d)/, '$1').trim(); n = n.slice(t[0].length); }
  n = n.replace(/[\s.,:;_–-]+$/, '').trim(); const h = n.split(/\s*[-–]\s*/); if (h.length === 2 && h[0] && h[0].toLowerCase() === h[1].toLowerCase()) n = h[0];
  return { ref: `${m[1].toUpperCase()}${m[2] ? '-' + m[2].toUpperCase() : ''} ${m[3]}${m[4] ? ' ' + m[4].toUpperCase() : ''}`, n, e }; }
// el folleto o topoguía enlazado en la página de una ruta
function pdfIn(html, base, ref) { const k = refKey(ref).replace(/^(..)([A-Z]*)(.*)$/, (_, a, b, c) => c), o = new Map(); for (const m of String(html || '').matchAll(/(?:href|src|data-[a-z-]+)\s*=\s*["']([^"'<>]+?\.pdf(?:[?#][^"'<>]*)?)["']|["'(]((?:https?:)?\/[^"'()<>\s]+?\.pdf(?:\?[^"'()<>\s]*)?)["')]/gi)) { let u; try { u = new URL((m[1] || m[2]).replace(/&amp;/g, '&').trim(), base).href; } catch (x) { continue; } if (!/^https?:/.test(u)) continue; let n = decodeURIComponent(u.replace(/%(?![0-9a-f]{2})/gi, '')).toLowerCase(); n = n.slice(n.indexOf('/', 8));
    if (/reglament|normativ|senali[sz]aci|privaci|cookie|legal|estatut|licenci|manual|convocator|tarifa|inscripci|calendari/.test(n)) continue; const f = n.split('/').pop(), s = (/topogu|folleto|ficha|tr[ií]ptico|d[ií]ptico/.test(f) ? 4 : 0) + (/ruta|sender|itinerar|recorrid|(^|[^a-z])(pr|gr|sl)[^a-z]/.test(f) ? 2 : 0) + (k && new RegExp('(^|\\D)0*' + k.replace('.', '\\.') + '(\\D|$)').test(f) ? 3 : 0); if (s > (o.get(u) || 0)) o.set(u, s); }
  return ([...o].sort((a, b) => b[1] - a[1])[0] || [''])[0]; }
const refKey = s => { const r = refOf(s); return r ? r.ref.replace(/[^A-Z0-9.]/g, '') : ''; };
const api = { mvt, weave, refOf, refKey, pdfIn, retrace, sun, dist, bearing, norm, cumul, at, sample, enc, dec, simplify, nearest, passes, junctions, cues, climb, minutes, effort, way, surf, env, fromWMT, merc, stitch, split, toGPX, parseTrack, corridor, tileXY, esc, TXT };
if (typeof module !== 'undefined') module.exports = api; root.G = api;
})(typeof window !== 'undefined' ? window : globalThis);
