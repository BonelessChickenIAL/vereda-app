// Vereda · mapa propio: datos de OpenStreetMap, relieve de Mapterhorn y estilo hecho para andar
(function () {
'use strict';
const O = location.origin, get = async (u, a) => { const r = await fetch(u, { signal: a && a.signal }); if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); };
maplibregl.addProtocol('vt', async (p, a) => ({ data: await get(O + '/t/v/' + p.url.slice(5), a) }));
const dem = new mlcontour.DemSource({ url: O + '/t/d/{z}/{x}/{y}', encoding: 'terrarium', maxzoom: 12, minzoom: 6, sparse: true, worker: false, cacheSize: 60, timeoutMs: 25000 });
dem.setupMaplibre(maplibregl);
// iconos (24x24, trazo blanco sobre círculo de color)
const ICO = {
  water: ['#2A7FB8', 'M12 4.500c3 3.800 4.800 6.200 4.800 8.700a4.800 4.800 0 0 1-9.600 0c0-2.500 1.800-4.900 4.800-8.700z', 1], castle: ['#7A5C3E', 'M7 18V7h2v2h2V7h2v2h2V7h2v11z', 1], church: ['#7A5C3E', 'M12 4.500v5M10 6.500h4M7.500 18v-5.500L12 9.500l4.500 3V18z'],
  view: ['#5B5BB0', 'M5 12c2-3.300 4.300-5 7-5s5 1.700 7 5c-2 3.300-4.300 5-7 5s-5-1.700-7-5zM12 10.200a1.800 1.800 0 1 0 .01 0z'], food: ['#C4622D', 'M8.500 5.500v5M8.500 10.500V18.500M6.500 5.500v3.500a2 2 0 0 0 4 0V5.500M15.500 18.500v-13c-1.700 1-2.500 3-2.500 6h2.500'], park: ['#3569B5', 'M9.500 18V6.500h3.300a3.200 3.200 0 0 1 0 6.400H9.500'],
  picnic: ['#3F8A4B', 'M6.500 8.500h11M5.500 12.500h13M9.500 8.500L7.500 17.500M14.500 8.500l2 9'], peak: ['#6B4A2F', 'M12 6l6.500 11.500h-13z', 1], dam: ['#4C7D94', 'M6 7.500h12M8 7.500L6.500 17.500h11L16 7.500'], bus: ['#5F6B73', 'M7 6.500h10v9.500H7zM7 11.500h10M9 16v2M15 16v2'], fuel: ['#5F6B73', 'M7.500 18V6.500h6V18M6 18h9M13.500 10h2.500v5.500'], star: ['#5B5BB0', 'M12 5.500l2 4.200 4.500.600-3.300 3.200.800 4.600-4-2.200-4 2.200.800-4.600-3.300-3.200 4.500-.600z', 1], danger: ['#C4321F', 'M12 6v7M12 16.900v.100'], closed: ['#C4321F', 'M7 12h10'], photo: ['#5B5BB0', 'M6 9h2.500l1.200-2h4.600l1.200 2H18v8H6zM12 10.800a2.100 2.100 0 1 0 .010 0z'], animal: ['#8A5A2B', 'M12 12.500c2 0 3.800 1.900 3.800 3.500 0 1.300-1.200 1.500-3.800 1.500s-3.800-.200-3.800-1.500c0-1.600 1.800-3.500 3.800-3.500zM7.300 10v.010M10.300 7.500v.010M13.700 7.500v.010M16.700 10v.010'],
  rest: ['#3F8A4B', 'M6 8.500h12M6 11.500h12M7.500 11.500v6M16.500 11.500v6'], sign: ['#94683A', 'M12 5.500v13M12 7h4.500L18 8.500 16.500 10H12M12 11.500H7.500L6 13l1.500 1.500H12'], heart: ['#D3006B', 'M12 17.500s-5.500-3.300-5.500-7a3 3 0 0 1 5.500-1.600 3 3 0 0 1 5.500 1.600c0 3.700-5.500 7-5.500 7z', 1], mud: ['#2A7FB8', 'M5.500 10c2-2 4 2 6.500 0s4.500 2 6.500 0M5.500 14.500c2-2 4 2 6.500 0s4.500 2 6.500 0'], note: ['#33413A', 'M7.500 6.500h9v11h-9zM10 10h4M10 13h4'],
  camp: ['#3F8A4B', 'M12 6.500L5.500 17.500h13zM12 12.500l-2.500 5M12 12.500l2.500 5'], pin: ['#B3261E', 'M12 5a4.700 4.700 0 0 0-4.700 4.700c0 3.500 4.700 9 4.700 9s4.700-5.500 4.700-9A4.700 4.700 0 0 0 12 5z', 1],
  house: ['#6B7A5A', 'M6.500 12L12 7l5.500 5M8 11v6.500h8V11']
};
const TYPE = { spring: 'water', drinking_water: 'water', fountain: 'water', waterfall: 'water', castle: 'castle', ruins: 'castle', tower: 'castle', archaeological_site: 'castle', aqueduct: 'dam', bridge: 'dam', monastery: 'church', place_of_worship: 'church', wayside_shrine: 'church', wayside_cross: 'church', viewpoint: 'view', attraction: 'star', cave_entrance: 'star', bar: 'food', restaurant: 'food', parking: 'park', picnic_site: 'picnic', picnic_table: 'picnic', peak: 'peak', dam: 'dam', watermill: 'dam', windmill: 'house', alpine_hut: 'house', wilderness_hut: 'house', hostel: 'house', camp_site: 'camp', saddle: 'peak', wpt: 'pin' };
const icoSVG = k => { const i = ICO[k] || ICO.star; return `<svg viewBox="0 0 24 24" style="background:${i[0]};${i[2] ? 'fill:#fff;stroke:none' : ''}"><path d="${i[1]}"/></svg>`; };
function images(map) {
  for (const k in ICO) { const s = 60, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'), [col, d, fill] = ICO[k]; x.fillStyle = '#fff'; x.beginPath(); x.arc(30, 30, 29, 0, 7); x.fill(); x.fillStyle = col; x.beginPath(); x.arc(30, 30, 25, 0, 7); x.fill(); x.translate(6, 6); x.scale(2, 2); const p = new Path2D(d); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 1.9; x.lineCap = x.lineJoin = 'round'; if (fill) x.fill(p); else x.stroke(p); map.addImage('i-' + k, c.getContext('2d').getImageData(0, 0, s, s), { pixelRatio: 3 }); }
}
const z = (...a) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a], li = (...a) => ['interpolate', ['linear'], ['zoom'], ...a];
const cls = (...c) => ['match', ['get', 'class'], c, true, false], name = ['coalesce', ['get', 'name:es'], ['get', 'name']];
const F = { r: ['Regular'], m: ['Medium'], s: ['SemiBold'], i: ['Italic'] };
const WHITE = '#FFFFFF', TRACK = '#94683A', PATH = '#B5451F';
const L = [];
// g: 'v' solo en el mapa propio · 'h' también encima de la foto aérea
const add = (g, id, type, sl, o) => L.push({ id: 'b-' + id, type, source: sl === 'c' ? 'cont' : 'v', 'source-layer': sl === 'c' ? 'contours' : sl, metadata: { g }, ...o });
const line = (g, id, sl, filter, color, width, ex = {}, lay = {}, o = {}) => add(g, id, 'line', sl, { filter, paint: { 'line-color': color, 'line-width': width, ...ex }, layout: { 'line-cap': 'round', 'line-join': 'round', ...lay }, ...o });
const notBr = ['!=', ['get', 'brunnel'], 'tunnel'];
L.push({ id: 'b-bg', type: 'background', metadata: { g: 'v' }, paint: { 'background-color': '#EFF1E0' } });
add('v', 'cover', 'fill', 'landcover', { paint: { 'fill-color': ['match', ['get', 'class'], 'wood', '#B9D9A3', 'grass', ['match', ['get', 'subclass'], ['heath', 'scrub'], '#DCE5C1', '#DDEBCB'], 'farmland', ['match', ['get', 'subclass'], ['orchard', 'vineyard'], '#E3E9C6', '#F1ECD0'], 'wetland', '#D3E6DC', 'sand', '#F3E7C6', 'rock', '#E2DED5', 'ice', '#EFF6FA', '#EFF1E0'], 'fill-opacity': li(6, .6, 11, .9), 'fill-antialias': false } });
add('v', 'use', 'fill', 'landuse', { filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial', 'quarry', 'school', 'hospital', 'cemetery', 'pitch', 'stadium'), paint: { 'fill-color': ['match', ['get', 'class'], ['commercial', 'retail'], '#F0E3DC', 'industrial', '#E6E3E6', 'quarry', '#DDD7CC', ['school', 'hospital'], '#F2EAD0', 'cemetery', '#D3E0C8', ['pitch', 'stadium'], '#BFDFBF', '#E9E4DB'], 'fill-opacity': li(9, .5, 12, .95) } });
L.push({ id: 'b-shade', type: 'hillshade', source: 'dem', metadata: { g: 'v' }, paint: { 'hillshade-exaggeration': li(7, .45, 11, .68, 14, .6, 17, .35), 'hillshade-shadow-color': '#3F5A48', 'hillshade-highlight-color': '#FFFBE6', 'hillshade-accent-color': '#6F7F62', 'hillshade-illumination-anchor': 'viewport' } });
add('v', 'natpark', 'line', 'park', { filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#5E9A57', 'line-width': li(8, 1, 14, 2.5), 'line-opacity': .45 } });
line('v', 'cont', 'c', ['!=', ['get', 'level'], 1], '#A98A60', li(11, .5, 16, .9), { 'line-opacity': li(11, .3, 13, .5) });
line('v', 'contM', 'c', ['==', ['get', 'level'], 1], '#9A7848', li(11, .8, 16, 1.5), { 'line-opacity': li(11, .45, 13, .75) });
line('v', 'stream', 'waterway', cls('stream', 'ditch', 'drain'), '#6DB3DB', li(12, .7, 17, 2.6), { 'line-dasharray': ['literal', [1, 0]], 'line-opacity': ['match', ['get', 'class'], 'stream', 1, .6] }, {}, { minzoom: 11.5 });
line('v', 'river', 'waterway', cls('river', 'canal'), '#6DB3DB', z(8, 1, 13, 2.6, 17, 7));
add('v', 'water', 'fill', 'water', { filter: ['!=', ['get', 'class'], 'swimming_pool'], paint: { 'fill-color': '#A4D4EC' } });
add('v', 'pool', 'fill', 'water', { minzoom: 14.5, filter: ['==', ['get', 'class'], 'swimming_pool'], paint: { 'fill-color': '#8FD0EE' } });
line('v', 'shore', 'water', ['!=', ['get', 'class'], 'swimming_pool'], '#6DB3DB', li(10, .5, 15, 1.4));
add('v', 'build', 'fill', 'building', { minzoom: 13.5, paint: { 'fill-color': '#DACFC3', 'fill-outline-color': '#C2B5A6', 'fill-opacity': li(13.5, 0, 14.5, 1) } });
// carreteras
const RD = [['minor', ['minor', 'service', 'raceway'], '#C9C0B0', WHITE, z(11.5, .8, 14, 2.6, 17, 11), 11.5], ['ter', ['tertiary'], '#C2B08C', '#FFFBEA', z(9, .7, 13, 3, 17, 14), 9], ['sec', ['secondary'], '#D0A24A', '#FFE59A', z(8, .8, 13, 3.6, 17, 16), 8], ['pri', ['primary', 'trunk'], '#C98436', '#FFCE84', z(7, 1, 13, 4.4, 17, 18), 6], ['mot', ['motorway'], '#B9603B', '#F8A177', z(6, 1, 13, 5, 17, 19), 5]];
const wide = (w, d) => w.map((v, i) => i > 3 && i % 2 === 0 && typeof v === 'number' ? v + d : v);
for (const r of RD) line('v', 'rc' + r[0], 'transportation', ['all', cls(...r[1]), notBr], r[2], wide(r[4], 1.6), {}, {}, { minzoom: r[5] });
for (const r of RD) line('v', 'rf' + r[0], 'transportation', ['all', cls(...r[1]), notBr], r[3], r[4], {}, {}, { minzoom: r[5] });
line('v', 'rail', 'transportation', cls('rail'), '#7C8085', li(9, .8, 15, 2.2)); line('v', 'rail2', 'transportation', cls('rail'), WHITE, li(12, .5, 15, 1.3), { 'line-dasharray': [4, 4] }, { 'line-cap': 'butt' }, { minzoom: 12 });
// lo importante: pistas y sendas
const isP = ['all', cls('path'), ['match', ['get', 'subclass'], ['pedestrian', 'platform', 'corridor', 'steps'], false, true]];
line('h', 'trackc', 'transportation', cls('track'), WHITE, z(12, 2, 14, 4, 17, 8.5), { 'line-opacity': .85 }, {}, { minzoom: 11.5 });
line('h', 'track', 'transportation', cls('track'), TRACK, z(12, 1, 14, 2, 17, 4.4), { 'line-dasharray': [5, 1.6] }, { 'line-cap': 'butt' }, { minzoom: 11.5 });
line('h', 'pathc', 'transportation', isP, WHITE, z(12, 2, 14, 3.8, 17, 7.5), { 'line-opacity': .85 }, {}, { minzoom: 11.5 });
line('h', 'path', 'transportation', isP, PATH, z(12, 1.1, 14, 1.9, 17, 3.8), { 'line-dasharray': [1.6, 1.5] }, { 'line-cap': 'butt' }, { minzoom: 11.5 });
line('v', 'ped', 'transportation', ['all', cls('path'), ['match', ['get', 'subclass'], ['pedestrian', 'steps'], true, false]], '#CFC5B8', z(14, 1.2, 17, 5), {}, {}, { minzoom: 13.5 });
line('v', 'prov', 'boundary', ['all', ['<=', ['get', 'admin_level'], 6], ['!=', ['get', 'maritime'], 1]], '#8C7B94', li(6, .8, 12, 1.6), { 'line-dasharray': [5, 2, 1, 2], 'line-opacity': .6 }, { 'line-cap': 'butt' });
// textos
const halo = (c, w = 1.6, h = '#FFFFFFE6') => ({ 'text-color': c, 'text-halo-color': h, 'text-halo-width': w });
const sym = (g, id, sl, filter, layout, paint, o = {}) => add(g, id, 'symbol', sl, { ...(filter ? { filter } : {}), layout: { 'text-font': F.m, 'text-field': name, 'text-size': 13, ...layout }, paint, ...o });
sym('v', 'contT', 'c', ['==', ['get', 'level'], 1], { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['concat', ['number-format', ['get', 'ele'], { 'max-fraction-digits': 0, locale: 'en' }], ''], 'text-size': 11, 'text-font': F.r }, halo('#7F6034', 1.4, '#F6F5ECE0'), { minzoom: 12.5 });
sym('v', 'streamT', 'waterway', ['has', 'name'], { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-font': F.i, 'text-size': li(12, 12, 16, 14.5), 'text-letter-spacing': .04 }, halo('#2A79A8'), { minzoom: 12 });
sym('h', 'roadT', 'transportation_name', cls('minor', 'service', 'tertiary', 'secondary', 'primary', 'trunk', 'track', 'path'), { 'symbol-placement': 'line', 'symbol-spacing': 380, 'text-size': li(13, 11.5, 17, 14), 'text-font': F.r }, halo(['match', ['get', 'class'], 'track', '#6E4B24', 'path', '#8E3315', '#4C4A45']), { minzoom: 13 });
sym('v', 'refT', 'transportation_name', ['all', ['has', 'ref'], cls('motorway', 'trunk', 'primary', 'secondary')], { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'ref'], 'text-size': 11, 'text-font': F.s, 'text-rotation-alignment': 'viewport' }, halo('#7A4A14', 2.2, '#FFFFFF'), { minzoom: 9 });
sym('h', 'poi', 'poi', ['any', ['match', ['get', 'subclass'], ['castle', 'ruins', 'fort', 'tower', 'archaeological_site', 'drinking_water', 'spring', 'fountain', 'viewpoint', 'attraction', 'picnic_site', 'alpine_hut', 'camp_site'], true, false], ['match', ['get', 'class'], ['castle', 'place_of_worship', 'drinking_water', 'campsite'], true, false], ['all', ['match', ['get', 'class'], ['restaurant', 'bar', 'cafe', 'beer', 'parking'], true, false], ['>=', ['zoom'], 15]]],
  { 'icon-image': ['match', ['get', 'subclass'], ['drinking_water', 'spring', 'fountain'], 'i-water', ['viewpoint'], 'i-view', ['picnic_site'], 'i-picnic', ['camp_site'], 'i-camp', ['alpine_hut'], 'i-house', ['attraction'], 'i-star', ['parking'], 'i-park', ['match', ['get', 'class'], ['restaurant', 'bar', 'cafe', 'beer'], 'i-food', 'place_of_worship', 'i-church', 'castle', 'i-castle', 'i-star']], 'icon-size': li(13, .85, 17, 1.15), 'text-size': 12.5, 'text-optional': true, 'text-offset': [0, 1.15], 'text-anchor': 'top', 'text-max-width': 8, 'icon-padding': 4 }, halo('#3E3A34'), { minzoom: 13 });
sym('h', 'waterT', 'water_name', null, { 'text-font': F.i, 'text-size': li(10, 12, 15, 17), 'text-max-width': 7, 'text-letter-spacing': .04 }, halo('#1F6C9C'), { minzoom: 10 });
sym('h', 'peak', 'mountain_peak', ['has', 'name'], { 'icon-image': 'i-peak', 'icon-size': li(11, .7, 15, 1), 'text-field': ['case', ['has', 'ele'], ['concat', name, '\n', ['to-string', ['round', ['to-number', ['get', 'ele']]]], ' m'], name], 'text-offset': [0, .95], 'text-anchor': 'top', 'text-size': li(11, 11.5, 15, 14), 'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 9] }, halo('#5A3C22'), { minzoom: 10.5 });
sym('h', 'hamlet', 'place', cls('hamlet', 'isolated_dwelling', 'neighbourhood', 'suburb', 'quarter', 'locality'), { 'text-size': li(12, 11.5, 16, 15), 'text-max-width': 7 }, halo('#5C5A55'), { minzoom: 12.5 });
sym('h', 'village', 'place', cls('village'), { 'text-font': F.s, 'text-size': li(9, 11.5, 14, 18), 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'] }, halo('#2B2E2A', 1.8), { minzoom: 9 });
sym('h', 'town', 'place', cls('town', 'city'), { 'text-font': F.s, 'text-size': li(6, 12, 10, 16.5, 14, 25), 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, halo('#1B1F1A', 2), { minzoom: 5 });

// ---------- de noche ----------
const NO = { '#EFF1E0': '#18201B', '#B9D9A3': '#1D3425', '#DCE5C1': '#222E20', '#DDEBCB': '#1F2D21', '#E3E9C6': '#262F20', '#F1ECD0': '#24271E', '#D3E6DC': '#1B302C', '#F3E7C6': '#35301F', '#E2DED5': '#2C2D2A', '#EFF6FA': '#2D3A40', '#F0E3DC': '#332A27', '#E6E3E6': '#2B2A2E', '#DDD7CC': '#2F2C27', '#F2EAD0': '#34301F', '#D3E0C8': '#22301F', '#BFDFBF': '#23402B', '#E9E4DB': '#2B2C29',
  '#3F5A48': '#000000', '#FFFBE6': '#46574B', '#6F7F62': '#0A0F0C', '#A98A60': '#8C7550', '#9A7848': '#A88A5C', '#6DB3DB': '#3C82AB', '#A4D4EC': '#17405A', '#8FD0EE': '#1F5674', '#DACFC3': '#3B3833', '#C2B5A6': '#4B4740', '#C9C0B0': '#0E130F', '#C2B08C': '#0E130F', '#D0A24A': '#0E130F', '#C98436': '#0E130F', '#B9603B': '#0E130F',
  '#FFFBEA': '#5E5D4E', '#FFE59A': '#7C6732', '#FFCE84': '#8C602B', '#F8A177': '#9C5236', '#94683A': '#D3A566', '#B5451F': '#FF9466', '#CFC5B8': '#57554C', '#8C7B94': '#9C8AA6' };
const lite = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return '#' + c.map(v => Math.round(214 + (v - Math.max(...c)) * .45).toString(16).padStart(2, '0')).join(''); };
const tint = (id, k, v) => JSON.parse(JSON.stringify(v).replace(/"(#[0-9A-Fa-f]{6})([0-9A-Fa-f]{2})?"/g, (_, h) => '"' + (/halo/.test(k) ? '#101612E6' : /^text/.test(k) ? lite(h) : h === WHITE ? (/^b-rf/.test(id) ? '#4C544E' : '#0E1410') : NO[h] || h) + '"'));
const isCol = k => /color/.test(k);

window.BASE = {
  // colores del mapa, de día o de noche: para empezar así o para cambiarlos con el mapa ya puesto
  day(n) { return n ? L.map(l => l.paint ? { ...l, paint: Object.fromEntries(Object.entries(l.paint).map(([k, v]) => [k, isCol(k) ? tint(l.id, k, v) : v])) } : l) : L; },
  paint(map, n) { for (const l of L) for (const k in l.paint || {}) if (isCol(k)) map.setPaintProperty(l.id, k, n ? tint(l.id, k, l.paint[k]) : l.paint[k]); },
  images, icoSVG, TYPE, ICO,
  sources: { v: { type: 'vector', tiles: ['vt://{z}/{x}/{y}'], minzoom: 0, maxzoom: 14 }, dem: { type: 'raster-dem', tiles: [dem.sharedDemProtocolUrl], encoding: 'terrarium', tileSize: 512, minzoom: 6, maxzoom: 12 }, cont: { type: 'vector', tiles: [dem.contourProtocolUrl({ thresholds: { 11: [50, 250], 12: [40, 200], 13: [20, 100], 14: [10, 50] }, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours', buffer: 1, overzoom: 1 })], minzoom: 11, maxzoom: 15 } },
  layers: L, demTiles: dem.sharedDemProtocolUrl,
  show(map, mode) { for (const l of L) map.setLayoutProperty(l.id, 'visibility', mode === 'vereda' || (mode === 'sat' && l.metadata.g === 'h') ? 'visible' : 'none'); }
};
})();
