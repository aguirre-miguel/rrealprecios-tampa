/* Prueba local de la sincronización segura de Tampa. NO toca Supabase real.
   Correr desde la raíz:  node test/safe_sync_test.js
   o:  sh test/run_safe_sync_test.sh */
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function region(){
  const a = SRC.indexOf('// SAFE-SYNC:BEGIN'), b = SRC.indexOf('// SAFE-SYNC:END');
  if (a < 0 || b < 0) throw new Error('marcadores SAFE-SYNC no encontrados');
  return SRC.slice(a, b);
}
function fnSrc(name){
  const i = SRC.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('no encontré ' + name);
  let depth = 0, j = SRC.indexOf('{', i), str = null;
  for (let k = j; k < SRC.length; k++){
    const c = SRC[k];
    if (str){ if (c === '\\'){ k++; continue; } if (c === str) str = null; continue; }
    if (c === "'" || c === '"' || c === '`'){ str = c; continue; }
    if (c === '{') depth++;
    else if (c === '}'){ depth--; if (depth === 0) return SRC.slice(i, k + 1); }
  }
  throw new Error('llaves sin cerrar en ' + name);
}
const APP = ['coKeys','coPick','normalizeCompanies','_editEntry','saveCustomProducts','loadCustomProducts','normalizeProteinUnits'].map(fnSrc).join('\n') + '\n' + region();

const SERVER = { row:null, calls:[], beforeWrite:null, patchStatus:200 };
function resp(status, body, range){
  const text = body == null ? '' : JSON.stringify(body);
  return {
    ok: status>=200 && status<300,
    status: status,
    headers: { get: function(name){ return String(name).toLowerCase()==='content-range' ? (range || '') : null; } },
    text: function(){ return Promise.resolve(text); },
    json: function(){ return Promise.resolve(body); }
  };
}
function pgStamp(v){
  const t = Date.parse(String(v || ''));
  if (isNaN(t)) return String(v || '');
  return new Date(t).toISOString().replace('Z', '+00:00');
}
function sameStamp(a, b){
  const ta = Date.parse(String(a || '')), tb = Date.parse(String(b || ''));
  return !isNaN(ta) && !isNaN(tb) && ta === tb;
}
function fakeFetch(url, opts){
  opts = opts || {};
  const m = (opts.method || 'GET').toUpperCase();
  SERVER.calls.push(m + ' ' + url);
  const q = {};
  (url.split('?')[1] || '').split('&').forEach(function(p){ const i = p.indexOf('='); if (i > 0) q[p.slice(0,i)] = decodeURIComponent(p.slice(i+1)); });
  const clone = function(o){ return JSON.parse(JSON.stringify(o)); };
  if (m === 'GET'){
    if (!SERVER.row) return Promise.resolve(resp(200, []));
    if (q.select === 'updated_at') return Promise.resolve(resp(200, [{updated_at: pgStamp(SERVER.row.updated_at)}]));
    return Promise.resolve(resp(200, [clone(SERVER.row)]));
  }
  if (SERVER.beforeWrite){ const f = SERVER.beforeWrite; SERVER.beforeWrite = null; f(); }
  if (m === 'PATCH'){
    if (SERVER.patchStatus !== 200) return Promise.resolve(resp(SERVER.patchStatus, {message:'no'}));
    const b = JSON.parse(opts.body), cond = q.updated_at || '';
    const match = SERVER.row && (cond === 'is.null' ? !SERVER.row.updated_at : sameStamp(cond.replace(/^eq\./, ''), SERVER.row.updated_at));
    if (!match) return Promise.resolve(resp(204, null, '*/0'));
    SERVER.row.data = b.data; SERVER.row.updated_at = pgStamp(b.updated_at);
    return Promise.resolve(resp(204, null, '0-0/1'));
  }
  if (m === 'POST'){
    if (SERVER.row) return Promise.resolve(resp(409, {message:'duplicate'}));
    const arr = JSON.parse(opts.body);
    SERVER.row = {id:'tampa', data: arr[0].data, updated_at: pgStamp(arr[0].updated_at)};
    return Promise.resolve(resp(201, null, '*/1'));
  }
  return Promise.resolve(resp(400, null));
}
function cloudEdits(){ return JSON.parse(SERVER.row.data.tampa_precios_edits_v1 || '{}'); }
function cloudKey(k){ return SERVER.row.data[k]; }

const CATALOG = [{cat:'PROTEIN'},
  {id:'ITM001',d:'1. CHICKEN THIGH BONELESS',f:'Semanal',lc:2.19,aa:null,lm:2.09,bm:null,unit:'lb'},
  {id:'ITM012',d:'2. SHRIMP 26/30 WHT P&D T-OFF',f:'Semanal',lc:5.85,aa:null,lm:5.65,bm:5.75,unit:'lb'},
  {cat:'PRODUCE'},
  {id:'ITM014',d:'3. AVOCADO X 60 CT RIPE',f:'Semanal',lc:57.5,aa:57.0,lm:57.35,bm:null},
  {id:'ITM015',d:'4. AVOCADO X 48 CT RIPE',f:'Semanal',lc:57.5,aa:54.0,lm:null,bm:null}];
let clock = Date.parse('2026-11-18T15:00:00.000Z');
const RealDate = Date;
function FakeDate(a){ if (arguments.length) return new RealDate(a); return new RealDate(clock); }
FakeDate.now = function(){ return clock; }; FakeDate.parse = RealDate.parse;
function tick(ms){ clock += (ms || 1000); }

function makeDevice(name, devId, store){
  const ls = store || {};
  const timers = [];
  const env = {
    localStorage: { getItem:function(k){ return (k in ls) ? ls[k] : null; }, setItem:function(k,v){ ls[k] = String(v); }, removeItem:function(k){ delete ls[k]; } },
    sessionStorage: { getItem:function(){return null;}, setItem:function(){}, removeItem:function(){} },
    document: { activeElement:null, getElementById:function(){return null;}, querySelector:function(){return null;}, createElement:function(){ return {style:{}}; }, body:{appendChild:function(){}} },
    location: { reloads:0, reload:function(){ this.reloads++; } },
    fetch: fakeFetch, Date: FakeDate,
    setTimeout: function(f){ timers.push(f); return timers.length; }, clearTimeout: function(){},
    stats: { builds:0 }
  };
  if (!store){
    env.localStorage.setItem('tampa_precios_device_id', devId);
    env.localStorage.setItem('tampa_preciospro_cloud_cfg', JSON.stringify({url:'https://stub.invalid', key:'fake-test-key'}));
  }
  const body =
    'var BASE_CO_KEYS=["lc","aa","lm","bm"], EXTRA_CO=[], CUSTOM_KEY="tampa_precios_custom_v1", EDITS_KEY="tampa_precios_edits_v1", currentLang="es", itemIndex={};\n' +
    'var data=JSON.parse(' + JSON.stringify(JSON.stringify(CATALOG)) + ');\n' +
    'function showToast(){} function _markPendingChanges(){} function rebuildIndexes(){} function renderDevices(){} function renderRecipes(){} function buildTable(){ stats.builds++; }\n' +
    APP + '\n' +
    'return { data:function(){return data;}, item:function(id){ return data.find(function(r){return r.id===id;}); },\n' +
    '  save:saveCustomProducts, push:cloudPush, pull:cloudPull, merge:cloudMergeData,\n' +
    '  startup: async function(){ loadCustomProducts(); normalizeCompanies(); normalizeProteinUnits(); _ssSnapshotMem(); await cloudPull(true); } };';
  const f = new Function('localStorage','sessionStorage','document','location','fetch','Date','setTimeout','clearTimeout','stats', body);
  const app = f(env.localStorage, env.sessionStorage, env.document, env.location, env.fetch, env.Date, env.setTimeout, env.clearTimeout, env.stats);
  app.name = name; app.ls = ls; app.env = env;
  app.runTimers = async function(){ let n = 0; while (timers.length && n < 20){ const t = timers.shift(); n++; await t(); } };
  app.reloads = function(){ return env.location.reloads; };
  return app;
}

let pass = 0, fail = 0, failures = [];
function ok(cond, msg){ if (cond){ pass++; console.log('  ok   - ' + msg); } else { fail++; failures.push(msg); console.log('  FAIL - ' + msg); } }
async function scenario(title, fn){
  console.log('\n# ' + title);
  SERVER.row = null; SERVER.calls = []; SERVER.beforeWrite = null; SERVER.patchStatus = 200;
  try { await fn(); } catch (e) { fail++; failures.push(title + ': ' + e); console.log('  FAIL - excepción: ' + e + '\n' + (e.stack || '')); }
}

async function twoDevices(){
  const A = makeDevice('Mac','dMAC'), B = makeDevice('TPA','dTPA');
  await A.startup(); A.save(); await A.push(true);
  tick(); await B.startup(); B.save(); await B.push(true);
  tick(); return [A,B];
}

(async function main(){
  await scenario('1. Copia vieja guarda Y y NO revierte X ni la unidad de ITM012', async function(){
    const d = await twoDevices(), A = d[0], B = d[1];
    A.item('ITM012').unit = 'caja'; A.item('ITM001').lc = 2.50; A.save(); tick(); await A.push(true);
    ok(cloudEdits().ITM012.unit === 'caja' && cloudEdits().ITM001.lc === 2.5, 'A sube ITM012=caja e ITM001 lc=2.50');
    ok(cloudEdits().ITM012.updatedAt !== '' && cloudEdits().ITM012.by === 'dMAC', 'A marca updatedAt y dispositivo');
    ok(cloudEdits().ITM015.updatedAt === '', 'productos NO editados no reciben fecha nueva');
    tick(5000);
    B.item('ITM014').aa = 60; B.save(); tick(); await B.push(true);
    const e = cloudEdits();
    ok(e.ITM012.unit === 'caja', 'nube: ITM012 sigue en caja');
    ok(e.ITM001.lc === 2.5, 'nube: precio de ITM001 de A se conserva');
    ok(e.ITM014.aa === 60, 'nube: precio de ITM014 de B se guardó');
    ok(B.item('ITM012').unit === 'caja' && B.item('ITM001').lc === 2.5, 'B ve los cambios de A sin recargar');
    ok(B.reloads() === 0, 'B no recargó la página');
  });

  await scenario('2. Datos viejos sin updatedAt y sin base: gana la nube', async function(){
    const cloud = {};
    CATALOG.forEach(function(r){ if (r.id) cloud[r.id] = {d:r.d,unit:r.unit||'',notes:'',inactive:false,locks:null,updatedAt:'',f:r.f,lc:r.lc,aa:r.aa,lm:r.lm,bm:r.bm}; });
    cloud.ITM012.unit = 'caja'; cloud.ITM001.lc = 2.5;
    SERVER.row = {id:'tampa', updated_at:'2026-11-18T14:00:00.000+00:00', data:{tampa_precios_edits_v1: JSON.stringify(cloud)}};
    const stale = JSON.parse(JSON.stringify(cloud)); stale.ITM012.unit = 'lb'; stale.ITM001.lc = 2.19;
    const B = makeDevice('TPA','dTPA');
    B.ls.tampa_precios_edits_v1 = JSON.stringify(stale);
    B.ls.tampa_cloudSeenRemote = '2026-11-18T13:00:00.000Z';
    B.ls.tampa_cloudSig = 'x';
    await B.startup();
    ok(cloudEdits().ITM012.unit === 'caja' && cloudEdits().ITM001.lc === 2.5, 'la nube no se revierte con la copia vieja');
    ok(B.item('ITM012').unit === 'caja' && B.item('ITM001').lc === 2.5, 'B adopta los valores de la nube');
  });

  await scenario('3. Los dos editan el MISMO producto: gana el más nuevo', async function(){
    const d = await twoDevices(), A = d[0], B = d[1];
    A.item('ITM014').lc = 50; A.save(); tick(1000);
    B.item('ITM014').lc = 51; B.save(); tick(1000);
    await A.push(true); tick(); await B.push(true);
    ok(cloudEdits().ITM014.lc === 51, 'nube queda con el valor más nuevo');
    tick(); await A.pull(false);
    ok(A.item('ITM014').lc === 51, 'A se actualiza al valor más nuevo');
  });

  await scenario('4. Otro dispositivo guarda entre lectura y escritura: se reintenta', async function(){
    const d = await twoDevices(), A = d[0], B = d[1];
    A.item('ITM001').lc = 3.00; A.save(); tick();
    B.item('ITM015').aa = 55; B.save(); tick();
    let pending = null;
    SERVER.beforeWrite = function(){ pending = A.push(true); };
    await B.push(true); await pending; tick(); await B.pull(false); await B.runTimers();
    const e = cloudEdits();
    ok(e.ITM001.lc === 3 && e.ITM015.aa === 55, 'ambos cambios quedan en la nube');
    ok(SERVER.calls.filter(function(c){ return c.indexOf('PATCH') === 0; }).length >= 3, 'hubo choque y reintento de PATCH');
  });

  await scenario('5. Productos nuevos, historial completo y borrados', async function(){
    const d = await twoDevices(), A = d[0], B = d[1];
    A.data().push({id:'CUSTOM_A1',d:'5. NUEVO DE A',f:'Semanal',lc:1,aa:null,lm:null,bm:null,unit:'cs'}); A.save();
    const histA = []; for (let i = 0; i < 30; i++) histA.push({date:'2026-11-18T15:00:' + String(i).padStart(2,'0') + '.000Z', lc:2.5});
    A.ls.tampa_precios_price_history_v1 = JSON.stringify({ITM001: histA});
    tick(); await A.push(true); tick();
    B.data().push({id:'CUSTOM_B1',d:'6. NUEVO DE B',f:'Semanal',lc:2,aa:null,lm:null,bm:null,unit:'cs'}); B.save();
    B.ls.tampa_precios_price_history_v1 = JSON.stringify({ITM014:[{date:'2026-11-18T15:00:05.000Z',aa:60}]});
    tick(); await B.push(true);
    const cu = JSON.parse(cloudKey('tampa_precios_custom_v1')).map(function(x){ return x.id; });
    ok(cu.indexOf('CUSTOM_A1') >= 0 && cu.indexOf('CUSTOM_B1') >= 0, 'los dos productos nuevos quedan en la nube');
    const ph = JSON.parse(cloudKey('tampa_precios_price_history_v1'));
    ok(ph.ITM001 && ph.ITM001.length === 30, 'el historial de 30 entradas no se recorta a 24');
    ok(ph.ITM014, 'historial de precios de ambos dispositivos se conserva');
    tick(); await A.pull(false);
    const i = A.data().findIndex(function(r){ return r.id === 'CUSTOM_B1'; }); A.data().splice(i, 1);
    A.ls.tampa_precios_deleted_v1 = JSON.stringify(['CUSTOM_B1']); A.save(); tick(); await A.push(true);
    tick(); B.item('ITM015').lc = 60; B.save(); tick(); await B.push(true);
    const cu2 = JSON.parse(cloudKey('tampa_precios_custom_v1')).map(function(x){ return x.id; });
    ok(cu2.indexOf('CUSTOM_B1') < 0 && !cloudEdits().CUSTOM_B1, 'un producto borrado a propósito no revive');
  });

  await scenario('6. Otras llaves: la copia vieja no pisa la nube', async function(){
    const d = await twoDevices(), A = d[0], B = d[1];
    A.ls.tampa_precios_companies_v1 = JSON.stringify([{key:'xms205mdo', name:'Nueva'}]); tick(); await A.push(true); tick();
    B.item('ITM014').bm = 40; B.save(); tick(); await B.push(true);
    ok(cloudKey('tampa_precios_companies_v1') === A.ls.tampa_precios_companies_v1, 'compañías de A se conservan aunque B guarde');
  });

  await scenario('7. Si PATCH falla, NO se hace upsert ciego', async function(){
    const d = await twoDevices(), A = d[0], B = d[1];
    A.item('ITM012').unit = 'caja'; A.save(); tick(); await A.push(true); tick();
    const before = JSON.stringify(SERVER.row.data);
    const stampBefore = SERVER.row.updated_at;
    SERVER.patchStatus = 405;
    const callsBefore = SERVER.calls.length;
    B.item('ITM014').aa = 61; B.save(); tick(); await B.push(true);
    ok(JSON.stringify(SERVER.row.data) === before, 'la nube no cambió cuando el PATCH fue rechazado');
    ok(SERVER.row.updated_at === stampBefore, 'updated_at de la nube se mantiene');
    ok(SERVER.calls.slice(callsBefore).filter(function(c){ return c.indexOf('POST') === 0; }).length === 0, 'no hubo POST/upsert de respaldo');
    ok(cloudEdits().ITM012.unit === 'caja', 'el cambio previo de A sigue en la nube');
  });

  await scenario('8. Conserva llaves desconocidas que una automatización REST dejó en la nube', async function(){
    const d = await twoDevices(), A = d[0];
    SERVER.row.data.automation_note_v1 = 'no-borrar';
    SERVER.row.updated_at = '2026-11-18T16:00:00.000Z';
    A.item('ITM001').lc = 2.77; A.save(); tick(); await A.push(true);
    ok(cloudKey('automation_note_v1') === 'no-borrar', 'la llave extra de la automatización sigue en la fila');
    ok(cloudEdits().ITM001.lc === 2.77, 'el cambio local sí se guardó');
  });

  await scenario('9. El código público ya no trae contraseñas por defecto ni recorte de historial', async function(){
    ok(SRC.indexOf('DEFAULT_PW') < 0, 'no hay DEFAULT_PW');
    ok(!/rreal2024|rreal2023/.test(SRC), 'no quedan las contraseñas viejas en el HTML');
    ok(SRC.indexOf('slice(-24)') < 0, 'savePriceHistEntry ya no recorta a 24');
    const histCut = /price_history[\s\S]{0,180}slice\(-6\)/.test(SRC);
    ok(!histCut, 'la limpieza de espacio ya no recorta el historial a 6');
    ok(SRC.indexOf('Si el chequeo falla, NO hay upsert ciego') >= 0, 'el comentario de no-upsert está en el código');
  });

  await scenario('10. Sin cambios no se baja la fila completa', async function(){
    const d = await twoDevices(), A = d[0];
    const before = SERVER.calls.length;
    await A.pull(false);
    const later = SERVER.calls.slice(before);
    ok(later.some(function(c){ return c.indexOf('select=updated_at') >= 0; }), 'primero pregunta solo updated_at');
    ok(later.every(function(c){ return c.indexOf('select=data') < 0; }), 'si no cambió, no baja data');
    ok(SRC.indexOf("return=minimal") >= 0 && SRC.indexOf('return=representation') < 0, 'las escrituras piden return=minimal');
    ok(SRC.indexOf('_CLOUD_POLL_MIN=5*60*1000') >= 0 && SRC.indexOf('document.hidden') >= 0, 'el sondeo espera 5 minutos y se detiene si la pestaña está oculta');
  });

  await scenario('11. Tras el propio guardado no se vuelve a bajar la fila', async function(){
    const d = await twoDevices(), A = d[0];
    ok(/\+00:00$/.test(SERVER.row.updated_at), 'el mock devuelve updated_at en formato Postgres');
    const before = SERVER.calls.length;
    await A.pull(false);
    const later = SERVER.calls.slice(before);
    ok(later.every(function(c){ return c.indexOf('select=data') < 0; }), 'aunque el formato sea +00:00, no se baja data otra vez');
  });

  await scenario('12. Un guardado local no baja la fila si updated_at no cambió', async function(){
    const d = await twoDevices(), A = d[0];
    A.item('ITM001').lc = 2.61; A.save(); tick();
    const before = SERVER.calls.length;
    await A.push(true);
    const later = SERVER.calls.slice(before);
    ok(later.some(function(c){ return c.indexOf('PATCH') === 0; }), 'el guardado hace PATCH condicional');
    ok(later.every(function(c){ return c.indexOf('select=data') < 0; }), 'si updated_at coincide, no baja data antes de escribir');
    ok(cloudEdits().ITM001.lc === 2.61, 'el precio local sí quedó en la nube');
  });

  await scenario('13. Heartbeat, historial y catálogo de Atlanta', async function(){
    ok(/function\(\)\{\s*try\{\s*if\(typeof cloudOn!=='function'\|\|!cloudOn\(\)\)return;\s*if\(typeof document!=='undefined' && document.hidden\) return;/.test(SRC), 'el heartbeat no escribe con la pestaña oculta');
    ok(SRC.indexOf('tampa_devBeat_') >= 0, 'el heartbeat queda limitado a una vez al día');
    ok(SRC.indexOf("select=data,updated_at',{headers:hdr}") < 0 && SRC.indexOf('data->') >= 0, 'el catálogo de Atlanta pide solo los campos necesarios');
    const plus = fs.readFileSync(path.join(__dirname, '..', 'js', 'preciospro-plus.js'), 'utf8');
    ok(plus.indexOf("if(k!=='date')") >= 0, 'el historial compara precios y no la fecha');
  });

  await scenario('14. Una llave de la base que falta en local no se borra', async function(){
    const d = await twoDevices(), A = d[0];
    A.ls.tampa_precios_companies_v1 = JSON.stringify([{key:'keep', name:'Queda'}]);
    tick(); await A.push(true); tick();
    delete A.ls.tampa_precios_companies_v1;
    A.item('ITM001').lc = 2.66; A.save(); tick();
    const before = SERVER.calls.length;
    await A.push(true);
    ok(SERVER.calls.slice(before).some(function(c){ return c.indexOf('select=data') >= 0; }), 'si falta una llave de la base, baja y mezcla');
    ok(cloudKey('tampa_precios_companies_v1') === JSON.stringify([{key:'keep', name:'Queda'}]), 'la llave que faltaba en local sigue en la nube');
    ok(cloudEdits().ITM001.lc === 2.66, 'el cambio local sí se guardó');
  });

  await scenario('15. Sin caché de esta versión no se borran llaves desconocidas', async function(){
    const d = await twoDevices(), A = d[0];
    delete A.ls.tampa_cloudPatchReady_v1;
    delete A.ls.tampa_cloudUnknown_v1;
    delete A.ls.tampa_cloudBaseData_v1;
    SERVER.row.data.automation_note_v1 = 'sigue';
    A.item('ITM014').aa = 58; A.save(); tick();
    const before = SERVER.calls.length;
    await A.push(true);
    ok(SERVER.calls.slice(before).some(function(c){ return c.indexOf('select=data') >= 0; }), 'sin caché, baja la fila antes de escribir');
    ok(cloudKey('automation_note_v1') === 'sigue', 'la llave desconocida no se borra');
    ok(cloudEdits().ITM014.aa === 58, 'el cambio local sí se guardó');
  });

  console.log('\nRESULTADO: ' + pass + ' ok, ' + fail + ' fallas');
  if (fail){ console.log('Fallas: ' + failures.join(' | ')); process.exit(1); }
})().catch(function(e){ console.error('ERROR: ' + e); process.exit(1); });
