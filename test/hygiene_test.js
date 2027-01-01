/* Comprueba el reporte de limpieza con un catálogo de juguete. */
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = SRC.indexOf('window.buildHygieneReport=function()');
if (start < 0) { console.error('no está buildHygieneReport'); process.exit(1); }

const data = [
  {id:'A1', d:'1. TOMATE', inactive:false, updatedAt:'2020-01-01T00:00:00.000Z', lc:1},
  {id:'A2', d:'2. CEBOLLA', inactive:false, updatedAt:new Date().toISOString()},
  {id:'A3', d:'3. TOMATE', inactive:true, lc:2},
  {id:'A4', d:'4. AJO', inactive:true}
];
const store = { tampa_precios_alias_v1: JSON.stringify({'lc|TOMATE':'A3', 'lc|AJO':'NOPE'}) };
global.data = data;
global.coKeys = function(){ return ['lc','aa','lm','bm']; };
global.currentLang = 'es';
global.localStorage = { getItem:function(k){ return store[k] || null; } };
global.window = global;

const helpersStart = SRC.indexOf('function nameKey(s)');
const helpers = SRC.slice(helpersStart, start);
eval('function jget(k,d){ try{ var v=JSON.parse(localStorage.getItem(k)||"null"); return v==null?d:v; }catch(e){ return d; } }\n' + helpers);
const fn = SRC.slice(start, SRC.indexOf('function csvEscape', start));
eval(fn);
const r = buildHygieneReport();
let fail = 0;
function ok(c, m){ if (c) console.log('  ok   - ' + m); else { fail++; console.log('  FAIL - ' + m); } }
ok(r.stale.some(function(p){ return p.id === 'A1'; }), 'detecta activo viejo');
ok(r.noPrice.some(function(p){ return p.id === 'A2'; }), 'detecta activo sin precio');
ok(r.inactiveSame.some(function(p){ return p.id === 'A3'; }), 'detecta inactivo con mismo nombre');
ok(r.badAlias.length === 2, 'detecta alias a inactivo e inexistente');
ok(SRC.indexOf('No borra ni desactiva nada') >= 0, 'el reporte dice que no borra');
if (fail) process.exit(1);
console.log('RESULTADO higiene: ok');
