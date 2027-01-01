/* Pruebas de empaque, reglas y modo acordado. Sin red. */
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'preciospro-plus.js'), 'utf8');

const store = {};
const localStorage = {
  getItem: function(k){ return (k in store) ? store[k] : null; },
  setItem: function(k,v){ store[k] = String(v); },
  removeItem: function(k){ delete store[k]; }
};
const windowObj = { localStorage: localStorage };
const documentObj = {
  readyState: 'complete',
  getElementById: function(){ return null; },
  createElement: function(){ return { style:{}, appendChild:function(){} }; },
  body: { appendChild: function(){} },
  addEventListener: function(){}
};
const pack = {
  ITM167: { q: 3600, u: 'pza', byCo: { lc: { q: 4800, u: 'pza' } } }
};
const days = { lc: [1, 3, 5, 6], aa: [1, 2, 3, 4, 5, 6] };
const notes = { innerHTML: '' };
const nfs = { style: { display: 'none' } };
const elements = {
  notesContent: notes,
  notFoundSection: nfs,
  orderDeliveryDate: { value: '2026-10-06' },
  orderLocation: { value: '1. Tampa' },
  resultTbody: { innerHTML: '' }
};
documentObj.getElementById = function(id){ return elements[id] || null; };
const catalog = [
  { id: 'ITM108', d: '108. SODA MEXICAN COCA COLA 24/12 OZ', lcid: '101843', lc: 28, aa: 30 },
  { id: 'ITM189', d: '217. COCA COLA PLASTIC 24/20 OZ', lcid: '101899', lc: 22, aa: 24 }
];
const sandbox = {
  window: windowObj,
  document: documentObj,
  localStorage: localStorage,
  currentLang: 'es',
  CLOUD_KEYS: [],
  data: catalog,
  loadPack: function(){ return pack; },
  coKeys: function(){ return ['lc', 'aa', 'greenside', 'lm', 'bm', 'mol', 'usf', 'mrg']; },
  coPick: function(item){
    var out = {};
    sandbox.coKeys().forEach(function(k){ out[k] = item[k] == null ? null : item[k]; });
    return out;
  },
  coDays: function(co){ return days[co] || []; },
  _isCoBlocked: function(){ return false; },
  dispName: function(s){ return String(s || '').replace(/^\d+\.\s*/, ''); },
  showToast: function(){},
  orderItems: [],
  lastAnalysis: null,
  getLocation: function(){ return '1. Tampa'; },
  DELIVERY_DAYS: days,
  saveDeliveryDays: function(){},
  CO_NAMES: { lc: 'La Cosecha', aa: 'All American', greenside: 'Greenside', lm: 'Legendary Meats', bm: 'Buckhead Meat', mol: 'El Molino', usf: 'US Foods', mrg: "Mr. Green" }
};

const fn = new Function(
  'window','document','localStorage','currentLang','CLOUD_KEYS','data','loadPack','coKeys','coPick','coDays','_isCoBlocked','dispName','showToast','orderItems','lastAnalysis','getLocation','DELIVERY_DAYS','saveDeliveryDays','CO_NAMES',
  SRC + '\nreturn {api: window._ppTest, analyze: window.analyzeOrder, last: function(){ return lastAnalysis; }};'
);
const loaded = fn(windowObj, documentObj, localStorage, 'es', sandbox.CLOUD_KEYS, sandbox.data, sandbox.loadPack, sandbox.coKeys, sandbox.coPick, sandbox.coDays, sandbox._isCoBlocked, sandbox.dispName, sandbox.showToast, sandbox.orderItems, sandbox.lastAnalysis, sandbox.getLocation, sandbox.DELIVERY_DAYS, sandbox.saveDeliveryDays, sandbox.CO_NAMES);
const api = loaded.api;

let pass = 0, fail = 0;
function ok(cond, msg){ if (cond){ pass++; console.log('  ok   - ' + msg); } else { fail++; console.log('  FAIL - ' + msg); } }

console.log('\n# empaque');
ok(api.parsePackFromName('FRENCH FRIES STRAIGHT 3/8THS') == null, '3/8THS no es empaque');
ok(api.parsePackFromName('STEAM TABLE PAN 1/3 - DEEP - 100CT') == null, '1/3 de bandeja no es empaque');
ok(api.parsePackFromName('FOIL SHEETS 9x10 3/4" 6/500 CT').q === 3000, '3/4" no se lee como 12; gana 6/500');
ok(api.parsePackFromName('TOWEL C-FOLD 12/4,000').q === 48000, '12/4,000 usa el millar completo');
ok(api.parsePackFromName('CENTER PULL TOWEL WHITE 6/600').q === 3600, '6/600 sí es empaque');
ok(api.parsePackFromName('SHRIMP 26/30 WHT P&D T-OFF') == null, '26/30 de camarón no es empaque');
ok(Math.abs(api.parsePackFromName('CHEESE COTIJA GRATED SIERRA 6/2.2LB').q - 13.2) < 1e-9, '6/2.2LB sí es empaque');
ok(api.packOf({ id:'ITM167', d:'CENTER PULL TOWEL WHITE 6/600' }, 'lc').q === 4800, 'el empaque del proveedor gana');
ok(api.packOf({ id:'ITM167', d:'CENTER PULL TOWEL WHITE 6/600' }, 'aa').q === 3600, 'si el proveedor no tiene empaque, usa el del producto');

console.log('\n# reglas');
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins:{}, fixed:[{ match:'STRAWS', co:'lc', fallback:'aa' }], agreedMode:true });
store.tampa_precios_agreed_v1 = JSON.stringify({ ITM143:'lc' });
store.tampa_precios_oos_v1 = JSON.stringify({ ITM143:['aa'] });
const item = { id:'ITM143', d:'STRAWS BLK JUMBO', qty:1, lc:26.33, aa:20 };
const pickOos = api.chooseVendor(item, 1);
ok(pickOos && pickOos.co === 'lc', 'agotado en aa deja el proveedor acordado');
store.tampa_precios_oos_v1 = JSON.stringify({});
const pickFlag = api.chooseVendor({ id:'ITM143', d:'STRAWS', qty:1, lc:26.33, aa:20 }, 1);
ok(pickFlag && pickFlag.co === 'lc' && pickFlag.flag && pickFlag.flag.save >= 5, 'modo acordado avisa si otro está $5 o más barato');
const pickQuiet = api.chooseVendor({ id:'ITM143', d:'STRAWS', qty:1, lc:26.33, aa:23 }, 1);
ok(pickQuiet && pickQuiet.co === 'lc' && !pickQuiet.flag, 'si la diferencia es menor a $5, no avisa');
ok(api.deliversOn('mol', 1) == null, 'sin días cargados queda por configurar');
ok(api.isClosed('2026-12-25') === 'feriado', 'Navidad cuenta como feriado');

console.log('\n# defaults');
Object.keys(store).forEach(function(k){ delete store[k]; });
days.lc = []; days.aa = []; days.greenside = []; days.lm = []; days.bm = []; days.mol = [];
api.mergeDefaults();
var merged = JSON.parse(store.tampa_precios_vendor_rules_v1);
ok(merged.agreedMode === true, 'modo acordado queda prendido por defecto');
ok(merged.mins.aa === 500 && merged.mins.greenside === 500 && merged.mins.lc === 700 && merged.mins.lm === 750, 'mínimos por defecto');
ok(merged.mins.bm == null, 'Buckhead Meat queda sin mínimo');
ok(days.lc.join(',') === '1,3,5,6', 'LC entrega lunes, miércoles, viernes y sábado');
ok(days.aa.join(',') === '1,2,3,4,5,6' && days.greenside.join(',') === '1,2,3,4,5,6' && days.lm.join(',') === '1,2,3,4,5,6', 'Greenside, Legendary y AA de lunes a sábado');
ok(days.bm.join(',') === '1,2,3,4,5', 'Buckhead Meat de lunes a viernes');
ok(days.lc.indexOf(0) < 0 && days.bm.indexOf(0) < 0, 'nadie entrega domingo');
var cuts = JSON.parse(store.tampa_precios_cutoffs_v1);
ok(cuts.lc.time === '17:00' && cuts.lc.byDow[5] === '13:00', 'LC corta a las 5 PM y el viernes a la 1 PM');
ok(cuts.greenside.time === '18:00', 'Greenside corta a las 6 PM');
ok(cuts.lm.time === '18:00' && cuts.lm.byDow[5] === '12:00' && cuts.aa.byDow[5] === '12:00', 'Legendary y AA cortan a las 6 PM y el viernes a las 12 PM');
ok(cuts.bm.time === '17:00' && cuts.bm.byDow[0] === '15:00', 'Buckhead corta domingo 3 PM y entre semana 5 PM');
ok(cuts.mol.time === '16:00', 'El Molino corta a las 4 PM');
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins: { lc: 900 }, fixed: [], agreedMode: false });
days.lc = [2];
api.mergeDefaults();
ok(JSON.parse(store.tampa_precios_vendor_rules_v1).mins.lc === 900, 'un mínimo ya guardado no se pisa');
ok(JSON.parse(store.tampa_precios_vendor_rules_v1).agreedMode === false, 'si el modo acordado ya estaba apagado, se respeta');
ok(days.lc.join(',') === '2', 'unos días ya guardados no se pisan');
ok(api.cutoffTime('lc', '2026-10-10') === '13:00', 'entrega sábado usa el corte del viernes');
ok(api.cutoffTime('bm', '2026-10-05') === '15:00', 'entrega lunes usa el corte del domingo');
ok(api.cutoffTime('bm', '2026-10-06') === '17:00', 'entrega martes usa el corte de lunes a viernes');

console.log('\n# sustitución y análisis');
sandbox.orderItems.length = 0;
sandbox.orderItems.push(
  { id: 'ITM108', d: '108. SODA MEXICAN COCA COLA 24/12 OZ', qty: 2, lc: 28, aa: 30 },
  { id: 'ITM200', d: 'SIN PRECIO', qty: 1 },
  { id: 'ITM201', d: 'NO ESTA', qty: 1, notFound: true },
  { id: 'ITM202', d: 'SOLO LC', qty: 1, lc: 10 }
);
store.tampa_precios_closures_v1 = JSON.stringify({ global: [], byCo: { lc: ['2026-10-06'] } });
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins: {}, fixed: [], agreedMode: true });
var analysis = loaded.analyze();
ok(analysis && analysis.noPrice && analysis.totals && analysis.byCompany && analysis.orderItems && 'winnerCo' in analysis, 'lastAnalysis conserva totals, byCompany, noPrice, winnerCo y orderItems');
ok(loaded.last() === analysis || (loaded.last() && loaded.last().noPrice), 'analyzeOrder deja lastAnalysis');
ok(analysis.orderItems.length === 4, 'orderItems del análisis es la copia del pedido');
ok(analysis.noPrice.some(function(i){ return i.id === 'ITM200' && i._why === 'noprice'; }), 'el artículo sin precio queda en noPrice');
ok(analysis.noPrice.some(function(i){ return i.id === 'ITM201' && i.notFound; }), 'el artículo no encontrado queda en noPrice');
ok(analysis.noPrice.some(function(i){ return i.id === 'ITM202' && i._why === 'blocked'; }), 'el artículo sin proveedor disponible queda en noPrice');
ok(nfs.style.display === 'block' && /SIN PRECIO/.test(notes.innerHTML) && /NO ESTA/.test(notes.innerHTML) && /SOLO LC/.test(notes.innerHTML), 'la pantalla muestra sin precio, no encontrado y no disponible');
ok(analysis.byCompany.aa.some(function(i){ return i.id === 'ITM189'; }) || analysis.byCompany.lc.some(function(i){ return i.id === 'ITM189'; }), 'la Coca-Cola mexicana se analiza como plástico 24/20 oz');
ok(api.applySubstitution({ id: 'ITM108', d: 'SODA MEXICAN COCA COLA' }).lcid === '101899', 'la sustitución usa LC 101899');

console.log('\n# acordado, empaque y cierres');
days.lc = [1, 3, 5, 6]; days.aa = [1, 2, 3, 4, 5, 6];
store.tampa_precios_closures_v1 = JSON.stringify({ global: [], byCo: {} });
store.tampa_precios_agreed_v1 = JSON.stringify({ ITM143: 'lc|aa' });
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins: {}, fixed: [], agreedMode: true });
pack.ITM143 = { q: 24, u: 'pza', byCo: { aa: { q: 12, u: 'pza' } } };
var packed = api.chooseVendor({ id: 'ITM143', d: 'STRAWS', qty: 1, lc: 30, aa: 14 }, 1, '2026-10-06');
ok(packed && packed.co === 'lc' && !packed.flag, 'con empaque distinto, $14 la media caja no cuenta como $5 menos');
var packedFlag = api.chooseVendor({ id: 'ITM143', d: 'STRAWS', qty: 1, lc: 30, aa: 10 }, 1, '2026-10-06');
ok(packedFlag && packedFlag.flag && packedFlag.flag.save >= 5, 'el aviso de $5 compara el precio ya llevado a la misma caja');
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins: {}, fixed: [{ match: 'STRAWS', co: 'lc', fallback: 'aa' }], agreedMode: false });
store.tampa_precios_agreed_v1 = JSON.stringify({});
var fixedFlag = api.chooseVendor({ id: 'ITM150', d: 'STRAWS BLK', qty: 1, lc: 30, aa: 20 }, 1, '2026-10-06');
ok(fixedFlag && fixedFlag.co === 'lc' && fixedFlag.flag && fixedFlag.flag.save >= 5, 'la regla fija por texto también avisa si otro está $5 más barato');
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins: {}, fixed: [], agreedMode: true });
store.tampa_precios_agreed_v1 = JSON.stringify({ ITM143: 'lc|aa' });
var fallback = api.chooseVendor({ id: 'ITM143', d: 'STRAWS', qty: 1, lc: 20, aa: 21 }, 2, '2026-10-06');
ok(fallback && fallback.co === 'aa', 'si el acordado no entrega ese día, usa el respaldo');
store.tampa_precios_closures_v1 = JSON.stringify({ global: [], byCo: { aa: ['2026-10-06'] } });
var closedPick = api.chooseVendor({ id: 'ITM143', d: 'STRAWS', qty: 1, lc: 40, aa: 10 }, 1, '2026-10-06');
ok(closedPick && closedPick.co === 'lc', 'un cierre del proveedor lo saca de la asignación');
ok(api.vendorClosed('aa', '2026-10-06') === true, 'el cierre queda guardado por proveedor');

console.log('\n# sustitución, tabla y días');
catalog[1].aa = null;
var sub = api.applySubstitution({ id: 'ITM108', d: 'SODA MEXICAN COCA COLA', lc: 28, aa: 30 });
ok(sub.lc === 22 && sub.aa == null, 'si el reemplazo no tiene precio en un proveedor, no se copia el precio original');
catalog[1].aa = 24;

store.tampa_precios_closures_v1 = JSON.stringify({ global: [], byCo: { lc: ['2026-10-06'] } });
store.tampa_precios_vendor_rules_v1 = JSON.stringify({ mins: {}, fixed: [], agreedMode: false });
store.tampa_precios_agreed_v1 = JSON.stringify({});
sandbox.orderItems.length = 0;
sandbox.orderItems.push({ id: 'ITM202', d: 'SOLO LC', qty: 1, lc: 10 });
elements.orderDeliveryDate.value = '2026-10-06';
loaded.analyze();
ok(/—/.test(elements.resultTbody.innerHTML), 'si no hay proveedor disponible, la tabla muestra que falta');
store.tampa_precios_closures_v1 = JSON.stringify({ global: [], byCo: {} });
elements.orderDeliveryDate.value = '2026-10-07';
var again = loaded.analyze();
ok(again.byCompany.lc.some(function(i){ return i.id === 'ITM202'; }), 'al cambiar la fecha, lastAnalysis asigna el proveedor');
ok(/La Cosecha/.test(elements.resultTbody.innerHTML) && !/SOLO LC[\s\S]*—<\/td><\/tr>/.test(elements.resultTbody.innerHTML), 'la tabla muestra el proveedor asignado y no un guion');

days.lc = [1, 3, 5, 6]; days.aa = [1, 2, 3, 4, 5, 6]; days.usf = [0, 1, 3, 4, 6]; days.mrg = [0, 1, 2, 3, 4, 5, 6];
api.mergeDefaults();
ok(days.usf.indexOf(0) >= 0 && days.mrg.indexOf(0) >= 0, 'US Foods y Mr. Green conservan el domingo guardado');
var tue = api.chooseVendor({ id: 'ITM300', d: 'TOMATE', qty: 1, lc: 8, aa: 12 }, 2, '2026-10-06');
ok(tue && tue.co === 'aa', 'sin regla, el martes no se asigna a LC y pasa al siguiente que sí entrega');
var sun = api.chooseVendor({ id: 'ITM300', d: 'TOMATE', qty: 1, lc: 8, aa: 9 }, 0, '2026-10-04');
ok(sun == null, 'el domingo no se asigna a un proveedor que no entrega ese día');
var sunUsf = api.chooseVendor({ id: 'ITM301', d: 'LECHUGA', qty: 1, lc: 8, usf: 11 }, 0, '2026-10-04');
ok(sunUsf && sunUsf.co === 'usf', 'el domingo sí se asigna a US Foods si ese día está guardado');

var plusSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'preciospro-plus.js'), 'utf8');
ok(plusSrc.indexOf('merge-duplicates') < 0 && /app_snapshots[\s\S]{0,180}return=minimal/.test(plusSrc) && plusSrc.indexOf('status===409') >= 0, 'el respaldo diario hace un insert simple y el 409 cuenta como ya guardado');

console.log('\n# empaque general');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
ok(/if\(byCo\) p\[id\]\.byCo=byCo;/.test(html) && /if\(byCo\) p\[id\]=\{byCo:byCo\};/.test(html), 'el editor general conserva el empaque por proveedor');

console.log('\nRESULTADO PLUS: ' + pass + ' ok, ' + fail + ' fallas');
if (fail) process.exit(1);
