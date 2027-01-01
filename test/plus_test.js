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
const sandbox = {
  window: windowObj,
  document: documentObj,
  localStorage: localStorage,
  currentLang: 'es',
  CLOUD_KEYS: [],
  data: [],
  loadPack: function(){ return pack; },
  coKeys: function(){ return ['lc', 'aa']; },
  coPick: function(item){ return { lc: item.lc, aa: item.aa }; },
  coDays: function(co){ return co === 'lc' ? [1, 3] : []; },
  _isCoBlocked: function(){ return false; },
  dispName: function(s){ return String(s || '').replace(/^\d+\.\s*/, ''); },
  showToast: function(){},
  orderItems: []
};

const fn = new Function(
  'window','document','localStorage','currentLang','CLOUD_KEYS','data','loadPack','coKeys','coPick','coDays','_isCoBlocked','dispName','showToast','orderItems',
  SRC + '\nreturn window._ppTest;'
);
const api = fn(windowObj, documentObj, localStorage, 'es', sandbox.CLOUD_KEYS, sandbox.data, sandbox.loadPack, sandbox.coKeys, sandbox.coPick, sandbox.coDays, sandbox._isCoBlocked, sandbox.dispName, sandbox.showToast, sandbox.orderItems);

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
ok(api.deliversOn('aa', 1) == null, 'sin días cargados queda por configurar');
ok(api.isClosed('2026-12-25') === 'feriado', 'Navidad cuenta como feriado');

console.log('\nRESULTADO PLUS: ' + pass + ' ok, ' + fail + ' fallas');
if (fail) process.exit(1);
