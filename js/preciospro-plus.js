/* PreciosPro Tampa — análisis por empaque, reglas de proveedor y respaldo en tablas compartidas.
   No borra datos. La fila app_state id=tampa no cambia de forma. Llaves nuevas son aditivas. */
(function(){
  'use strict';
  var MARKET = 'tampa';
  var RULES_KEY = 'tampa_precios_vendor_rules_v1';
  var CLOSURE_KEY = 'tampa_precios_closures_v1';
  var CUTOFF_KEY = 'tampa_precios_cutoffs_v1';
  var OOS_KEY = 'tampa_precios_oos_v1';
  var AGREED_KEY = 'tampa_precios_agreed_v1';
  var META_KEY = 'tampa_precios_hist_meta_v1';
  var SNAP_KEY = 'tampa_ppLastSnap';
  var PACK_KEY = 'tampa_precios_pack_v1';

  function es(){ try{ return currentLang!=='en'; }catch(e){ return true; } }
  function toast(m){ try{ showToast(m); }catch(e){} }
  function jget(k,d){ try{ var v=JSON.parse(localStorage.getItem(k)||'null'); return v==null?d:v; }catch(e){ return d; } }
  function jset(k,v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function money(v){ return '$'+(Number(v)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  function coName(k){ try{ return (typeof CO_NAMES!=='undefined'&&CO_NAMES[k])||k; }catch(e){ return k; } }
  function keys(){ try{ return coKeys(); }catch(e){ return []; } }

  function addCloudKeys(){
    try{
      if(!Array.isArray(CLOUD_KEYS)) return;
      [RULES_KEY, CLOSURE_KEY, CUTOFF_KEY, OOS_KEY, AGREED_KEY, META_KEY].forEach(function(k){
        if(CLOUD_KEYS.indexOf(k)<0) CLOUD_KEYS.push(k);
      });
    }catch(e){}
  }

  /* Empaque: no leer fracciones de medida ni rangos de talla como si fueran cajas. */
  function parsePackFromName(name){
    var s=String(name||'');
    var best=null;
    var re=/(\d+(?:\.\d+)?)\s*\/\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/g;
    var m;
    while((m=re.exec(s))){
      var a=parseFloat(m[1]);
      var b=parseFloat(String(m[2]).replace(/,/g,''));
      if(!(a>0)||!(b>0)) continue;
      var after=s.slice(m.index+m[0].length);
      var before=s.slice(Math.max(0,m.index-2), m.index);
      if(/^\s*(?:["”″]|''|THS?\b|IN(?:CH(?:ES)?)?\b)/i.test(after)) continue;
      if(/[xX×]\s*$/.test(before)) continue;
      var unitM=after.match(/^\s*(CT|COUNT|PK|PACK|OZ|LB|LBS|#|GL|GAL|DZ|CS|GRAM|GR|LT|ML)\b/i);
      var unit=unitM?unitM[1].toLowerCase():'';
      var comma=String(m[2]).indexOf(',')>=0;
      if(!unit && !comma){
        if(b<12) continue;
        if(Math.abs(a-b)<=5 && a>=9) continue;
      }
      var q=a*b;
      if(!best || q>best.q) best={q:q, u:unit||'pza', parsed:true, raw:m[0]};
    }
    if(best) return best;
    var ct=s.match(/\bX\s*(\d+(?:\.\d+)?)\s*CT\b/i);
    if(ct) return {q:parseFloat(ct[1]), u:'pza', parsed:true};
    return null;
  }

  function loadPackSafe(){
    try{ if(typeof loadPack==='function') return loadPack()||{}; }catch(e){}
    return jget(PACK_KEY,{});
  }
  function packOf(item, co){
    if(!item) return null;
    var p=loadPackSafe()[item.id];
    if(p && co && p.byCo && p.byCo[co] && Number(p.byCo[co].q)>0){
      return {q:Number(p.byCo[co].q), u:p.byCo[co].u||p.u||'', source:'vendor'};
    }
    if(p && Number(p.q)>0) return {q:Number(p.q), u:p.u||'', source:'product'};
    var parsed=parsePackFromName(item.d);
    if(parsed) return parsed;
    return null;
  }
  function unitPrice(item, co, price){
    var pk=packOf(item, co);
    if(pk && pk.q>0) return Number(price)/pk.q;
    return Number(price);
  }

  function rules(){
    var r=jget(RULES_KEY,null);
    if(!r || typeof r!=='object') r={};
    if(!r.mins || typeof r.mins!=='object') r.mins={};
    if(!Array.isArray(r.fixed)) r.fixed=[];
    if(typeof r.agreedMode!=='boolean') r.agreedMode=false;
    return r;
  }
  function saveRules(r){ jset(RULES_KEY, r); }
  function closures(){ var a=jget(CLOSURE_KEY,[]); return Array.isArray(a)?a:[]; }
  function cutoffs(){ var o=jget(CUTOFF_KEY,{}); return (o&&typeof o==='object')?o:{}; }
  function oosMap(){ var o=jget(OOS_KEY,{}); return (o&&typeof o==='object')?o:{}; }
  function agreedMap(){ var o=jget(AGREED_KEY,{}); return (o&&typeof o==='object')?o:{}; }

  function ymd(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function nthWeekday(year, month, weekday, n){
    var d=new Date(year, month, 1), c=0;
    while(d.getMonth()===month){ if(d.getDay()===weekday){ c++; if(c===n) return ymd(d); } d.setDate(d.getDate()+1); }
    return '';
  }
  function lastWeekday(year, month, weekday){
    var d=new Date(year, month+1, 0);
    while(d.getDay()!==weekday) d.setDate(d.getDate()-1);
    return ymd(d);
  }
  function usHolidays(year){
    return [
      year+'-01-01', year+'-06-19', year+'-07-04', year+'-11-11', year+'-12-25',
      nthWeekday(year,0,1,3), nthWeekday(year,1,1,3), lastWeekday(year,4,1),
      nthWeekday(year,8,1,1), nthWeekday(year,10,4,4)
    ];
  }
  function isClosed(dateStr){
    var y=parseInt(String(dateStr||'').slice(0,4),10);
    if(usHolidays(y).indexOf(dateStr)>=0) return 'feriado';
    if(closures().indexOf(dateStr)>=0) return 'cierre';
    return '';
  }
  function deliveryDate(){
    var el=document.getElementById('orderDeliveryDate');
    if(el && el.value) return el.value;
    var d=new Date(); d.setDate(d.getDate()+1);
    return ymd(d);
  }
  function deliversOn(co, day){
    try{
      var days=coDays(co);
      if(!days || !days.length) return null;
      return days.indexOf(day)>=0;
    }catch(e){ return null; }
  }
  function cutoffPassed(co, deliv){
    var c=cutoffs()[co];
    if(!c || !c.time) return false;
    var daysBefore=Number(c.daysBefore);
    if(!isFinite(daysBefore)) daysBefore=1;
    var d=new Date(deliv+'T12:00:00');
    d.setDate(d.getDate()-daysBefore);
    var parts=String(c.time).split(':');
    d.setHours(parseInt(parts[0],10)||0, parseInt(parts[1],10)||0, 0, 0);
    return Date.now()>d.getTime();
  }
  function isOos(item, co){
    var list=oosMap()[item.id];
    return Array.isArray(list) && list.indexOf(co)>=0;
  }

  function fixedRule(item){
    var rs=rules().fixed||[];
    var name=String(item.d||'').toUpperCase();
    for(var i=0;i<rs.length;i++){
      var r=rs[i]; if(!r || !r.co) continue;
      if(r.id && r.id===item.id) return r;
      if(r.match && name.indexOf(String(r.match).toUpperCase())>=0) return r;
    }
    return null;
  }
  function resolveFixed(item, delivDay){
    var r=fixedRule(item);
    if(!r) return '';
    var primary=r.co;
    var ok=deliversOn(primary, delivDay);
    if(ok===false && r.fallback){
      var fb=deliversOn(r.fallback, delivDay);
      if(fb!==false) return r.fallback;
    }
    return primary;
  }

  function availablePrices(item){
    var prices={};
    try{ prices=coPick(item); }catch(e){ prices={}; }
    return Object.keys(prices).filter(function(co){
      if(prices[co]==null) return false;
      try{ if(_isCoBlocked(co)) return false; }catch(e){}
      if(isOos(item, co)) return false;
      return true;
    }).map(function(co){ return [co, Number(prices[co])]; });
  }

  function chooseVendor(item, delivDay){
    var avail=availablePrices(item);
    if(!avail.length) return null;
    var agreed=rules().agreedMode ? (agreedMap()[item.id]||'') : '';
    var fixed=resolveFixed(item, delivDay);
    var prefer=agreed || fixed;
    var best=null;
    avail.forEach(function(kv){
      var score=unitPrice(item, kv[0], kv[1]);
      if(!best || score<best.score-1e-9 || (Math.abs(score-best.score)<1e-9 && kv[1]<best.price)){
        best={co:kv[0], price:kv[1], score:score};
      }
    });
    var flag=null;
    if(prefer){
      var pref=avail.find(function(kv){ return kv[0]===prefer; });
      if(pref){
        if(agreed){
          var cheaper=avail.filter(function(kv){ return kv[0]!==prefer && (pref[1]-kv[1])>=5; })
            .sort(function(a,b){ return a[1]-b[1]; })[0];
          if(cheaper) flag={agreed:prefer, other:cheaper[0], save:pref[1]-cheaper[1], agreedPrice:pref[1], otherPrice:cheaper[1]};
          best={co:prefer, price:pref[1], score:unitPrice(item, prefer, pref[1]), flag:flag};
        } else {
          best={co:prefer, price:pref[1], score:unitPrice(item, prefer, pref[1])};
        }
      }
    }
    best.flag=flag;
    return best;
  }

  window.analyzeOrder=function(){
    if(!orderItems.length) return;
    if(!getLocation()){
      var sel=document.getElementById('orderLocation');
      if(sel){ sel.style.border='2px solid #e74c3c'; sel.focus(); setTimeout(function(){ sel.style.border=''; },2500); }
      toast('⚠️ Selecciona la locación primero'); return;
    }
    var deliv=deliveryDate();
    var delivDay=new Date(deliv+'T12:00:00').getDay();
    var closed=isClosed(deliv);
    var byCompany={}; keys().forEach(function(k){ byCompany[k]=[]; });
    var validItems=orderItems.filter(function(i){ return !i.notFound; });
    var assigned=[];
    var flags=[];
    validItems.forEach(function(item){
      var pick=chooseVendor(item, delivDay);
      if(!pick){ item._why=availablePrices(item).length?'blocked':'noprice'; return; }
      var row=Object.assign({}, item, {bestPrice:pick.price, bestCo:pick.co, unitBest:pick.score, pack:packOf(item, pick.co), flag:pick.flag});
      byCompany[pick.co].push(row);
      assigned.push(row);
      if(pick.flag) flags.push(row);
    });

    var mins=rules().mins||{};
    var assignedTotals={}; keys().forEach(function(k){ assignedTotals[k]=0; });
    assigned.forEach(function(row){ assignedTotals[row.bestCo]+=Number(row.bestPrice)*Number(row.qty||0); });
    var proposals=[];
    keys().forEach(function(co){
      var min=Number(mins[co]||0);
      if(!(min>0) || !(assignedTotals[co]>0) || assignedTotals[co]>=min) return;
      var fill=[], fillGain=0;
      assigned.forEach(function(row){
        if(row.bestCo===co) return;
        if(row[co]==null || isOos(row, co)) return;
        try{ if(_isCoBlocked(co)) return; }catch(e){}
        if(deliversOn(co, delivDay)===false) return;
        if(Number(row[co])<=Number(row.bestPrice)+0.001){
          fill.push(row);
          fillGain+=Number(row[co])*Number(row.qty||0);
        }
      });
      proposals.push({co:co, min:min, total:assignedTotals[co], canFill:assignedTotals[co]+fillGain>=min, fill:fill});
    });

    var box=document.getElementById('deliveryWarn');
    if(box){
      var dN=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
      var html='';
      if(closed) html+='<div style="font-weight:700">⚠️ La fecha de entrega '+esc(deliv)+' cae en '+closed+'. Confirma si el proveedor trabaja ese día.</div>';
      keys().forEach(function(co){
        if(!byCompany[co] || !byCompany[co].length) return;
        var daysUnset=deliversOn(co, delivDay)===null;
        if(daysUnset) html+='<div style="margin-top:4px">'+esc(coName(co))+': días de entrega <b>por configurar</b>.</div>';
        else if(deliversOn(co, delivDay)===false) html+='<div style="margin-top:4px;font-weight:700">⚠️ '+esc(coName(co))+' no entrega el '+dN[delivDay]+'.</div>';
        if(cutoffPassed(co, deliv)) html+='<div style="margin-top:4px;font-weight:700">⚠️ Ya pasó el corte de pedido de '+esc(coName(co))+' para el '+esc(deliv)+'.</div>';
        else if(!cutoffs()[co] || !cutoffs()[co].time) html+='<div style="margin-top:2px;color:#64748b">'+esc(coName(co))+': hora de corte <b>por configurar</b>.</div>';
      });
      proposals.forEach(function(p){
        html+='<div style="margin-top:8px;font-weight:700">⚠️ '+esc(coName(p.co))+' queda en '+money(p.total)+' y el mínimo es '+money(p.min)+'.</div>';
        if(p.canFill) html+='<div>Se puede completar sin subir precio con productos que ese proveedor entrega ese día.</div>';
        else html+='<div>No alcanza el mínimo con proveedores que entregan ese día.</div>';
      });
      flags.forEach(function(row){
        html+='<div style="margin-top:6px">⚑ '+esc(dispName(row.d))+': el proveedor acordado es '+esc(coName(row.flag.agreed))+' ('+money(row.flag.agreedPrice)+'). '+esc(coName(row.flag.other))+' está '+money(row.flag.save)+' más barato por caja.</div>';
      });
      if(html){ box.innerHTML=html; box.style.display='block'; }
      else { box.style.display='none'; box.innerHTML=''; }
    }

    var cards='';
    keys().forEach(function(co){
      if(!assignedTotals[co]) return;
      cards+='<div class="sc"><h3>'+esc(coName(co))+'</h3><div class="tot">'+money(assignedTotals[co])+'</div><div class="sub">'+(byCompany[co]||[]).length+' ítems</div></div>';
    });
    var grid=document.getElementById('summaryGrid');
    if(grid) grid.innerHTML=cards;

    var det='';
    assigned.forEach(function(item){
      det+='<tr><td>'+esc(dispName(item.d))+(item.flag?' ⚑':'')+'</td><td class="num">'+item.qty+'</td>';
      keys().forEach(function(co){
        var v=item[co];
        if(v==null || isOos(item, co)){ det+='<td class="num" style="color:#cbd5e1">'+(isOos(item, co)?'agotado':'—')+'</td>'; return; }
        var pk=packOf(item, co);
        var extra=pk?('<div style="font-size:10px;color:#64748b">'+money(v/pk.q)+' / '+esc(pk.u||'u')+'</div>'):'';
        det+='<td class="num"><span class="'+(co===item.bestCo?'green':'')+'">'+money(v)+'</span>'+extra+'</td>';
      });
      det+='<td>'+esc(coName(item.bestCo))+'</td></tr>';
    });
    var head=document.getElementById('resultHeadRow');
    if(head) head.innerHTML='<th>Producto</th><th>Cant.</th>'+keys().map(function(k){ return '<th>'+esc(coName(k))+'</th>'; }).join('')+'<th>Recomendación</th>';
    var tb=document.getElementById('resultTbody');
    if(tb) tb.innerHTML=det;
    var res=document.getElementById('analysisResult');
    if(res) res.style.display='block';
    try{ if(typeof renderOrderSendBar==='function') renderOrderSendBar(); }catch(e){}
  };

  window.openVendorRules=function(){
    var r=rules();
    var cuts=cutoffs();
    var ov=document.createElement('div');
    ov.id='_rulesOv';
    ov.style.cssText='position:fixed;inset:0;background:rgba(15,37,87,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:14px';
    var rows=keys().map(function(co){
      var min=r.mins[co];
      var cut=cuts[co]||{};
      var days=[]; try{ days=coDays(co)||[]; }catch(e){}
      return '<div style="border-top:1px solid #eef0f5;padding:8px 0">'
        +'<b>'+esc(coName(co))+'</b>'
        +'<div style="font-size:11px;color:#64748b">Días: '+(days.length?days.join(', '):'por configurar')+'</div>'
        +'<label style="display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-top:4px">Mínimo $ <input data-min="'+co+'" type="number" min="0" step="1" placeholder="por configurar" value="'+(min>0?min:'')+'" style="width:110px"></label>'
        +'<label style="display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-top:4px">Corte (hora) <input data-cut="'+co+'" type="time" value="'+(cut.time||'')+'" style="width:110px"></label>'
        +'<label style="display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-top:4px">Días antes <input data-before="'+co+'" type="number" min="0" step="1" placeholder="por configurar" value="'+(cut.daysBefore!=null?cut.daysBefore:'')+'" style="width:110px"></label>'
        +'</div>';
    }).join('') || '<div style="font-size:12px;color:#64748b">No hay proveedores cargados. Quedan por configurar.</div>';
    ov.innerHTML='<div style="background:#fff;border-radius:14px;max-width:540px;width:100%;padding:16px;max-height:86vh;overflow:auto">'
      +'<b>Reglas de pedido · Tampa</b>'
      +'<div style="font-size:12px;color:#475569;margin:6px 0 8px">Los valores vacíos quedan por configurar. No se inventan mínimos ni horarios.</div>'
      +'<label style="font-size:12px"><input id="_agreedMode" type="checkbox" '+(r.agreedMode?'checked':'')+'> Modo proveedor acordado: solo avisa si otro está $5 o más barato por caja</label>'
      +rows
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Cierres (AAAA-MM-DD, uno por línea)</div>'
      +'<textarea id="_clTxt" style="width:100%;height:64px">'+esc(closures().join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Regla fija: texto=proveedor o texto=proveedor|respaldo</div>'
      +'<textarea id="_fxTxt" style="width:100%;height:64px" placeholder="STRAWS=proveedor|respaldo">'+esc((r.fixed||[]).map(function(x){ return (x.match||x.id)+'='+x.co+(x.fallback?('|'+x.fallback):''); }).join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Proveedor acordado: id=proveedor</div>'
      +'<textarea id="_agTxt" style="width:100%;height:54px">'+esc(Object.keys(agreedMap()).map(function(id){ return id+'='+agreedMap()[id]; }).join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Agotado en proveedor: id=proveedor</div>'
      +'<textarea id="_oosTxt" style="width:100%;height:54px">'+esc(Object.keys(oosMap()).map(function(id){ return (oosMap()[id]||[]).map(function(co){ return id+'='+co; }).join('\n'); }).filter(Boolean).join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Empaque por proveedor: id=proveedor=cantidad=unidad</div>'
      +'<textarea id="_pkTxt" style="width:100%;height:54px" placeholder="ITM167=proveedor=3600=pza"></textarea>'
      +'<div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-gray" id="_rulesX" style="flex:1">Cerrar</button><button class="btn btn-green" id="_rulesS" style="flex:1">Guardar</button></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('#_rulesX').onclick=function(){ ov.remove(); };
    ov.querySelector('#_rulesS').onclick=function(){
      var mins={};
      ov.querySelectorAll('[data-min]').forEach(function(inp){
        var n=parseFloat(inp.value);
        if(n>0) mins[inp.getAttribute('data-min')]=n;
      });
      var nextCuts={};
      ov.querySelectorAll('[data-cut]').forEach(function(inp){
        var co=inp.getAttribute('data-cut');
        var beforeEl=ov.querySelector('[data-before="'+co+'"]');
        if(inp.value) nextCuts[co]={time:inp.value, daysBefore: beforeEl && beforeEl.value!=='' ? Number(beforeEl.value) : 1};
      });
      var fixed=[];
      (document.getElementById('_fxTxt').value||'').split(/\n/).forEach(function(ln){
        var p=ln.split('='); if(p.length<2) return;
        var right=p[1].split('|');
        fixed.push({match:p[0].trim(), co:right[0].trim(), fallback:(right[1]||'').trim()});
      });
      var agreed={};
      (document.getElementById('_agTxt').value||'').split(/\n/).forEach(function(ln){
        var p=ln.split('='); if(p.length<2) return;
        agreed[p[0].trim()]=p[1].trim();
      });
      var oos={};
      (document.getElementById('_oosTxt').value||'').split(/\n/).forEach(function(ln){
        var p=ln.split('='); if(p.length<2) return;
        var id=p[0].trim(), co=p[1].trim();
        oos[id]=oos[id]||[];
        if(oos[id].indexOf(co)<0) oos[id].push(co);
      });
      var pack=loadPackSafe();
      (document.getElementById('_pkTxt').value||'').split(/\n/).forEach(function(ln){
        var p=ln.split('='); if(p.length<4) return;
        var id=p[0].trim(), co=p[1].trim(), q=parseFloat(p[2]), u=(p[3]||'').trim();
        if(!id||!co||!(q>0)) return;
        pack[id]=pack[id]||{};
        pack[id].byCo=pack[id].byCo||{};
        pack[id].byCo[co]={q:q, u:u};
      });
      try{ if(typeof savePack==='function') savePack(pack); else jset(PACK_KEY, pack); }catch(e){ jset(PACK_KEY, pack); }
      saveRules({mins:mins, fixed:fixed, agreedMode:!!document.getElementById('_agreedMode').checked});
      jset(CLOSURE_KEY, (document.getElementById('_clTxt').value||'').split(/\n/).map(function(s){ return s.trim(); }).filter(Boolean));
      jset(CUTOFF_KEY, nextCuts);
      jset(AGREED_KEY, agreed);
      jset(OOS_KEY, oos);
      ov.remove();
      toast('✅ Reglas guardadas');
    };
  };

  async function cloudRest(path, opts){
    var cfg=null; try{ cfg=cloudGetCfg(); }catch(e){}
    if(!cfg||!cfg.url||!cfg.key) return null;
    opts=opts||{};
    var headers=Object.assign({'apikey':cfg.key,'Authorization':'Bearer '+cfg.key,'Content-Type':'application/json'}, opts.headers||{});
    return fetch(cfg.url.replace(/\/+$/,'')+path, Object.assign({}, opts, {headers:headers}));
  }
  function setSnapStatus(msg){
    var el=document.getElementById('cloudStatus');
    if(el && msg) el.title=msg;
    window._ppSnapStatus=msg||'';
  }
  async function pushHistoryEvent(id, entry){
    try{
      if(typeof cloudOn!=='function' || !cloudOn()) return;
      var r=await cloudRest('/rest/v1/price_history_events',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify([{market:MARKET, product_id:id, recorded_at:entry.date, prices:entry}])});
      if(r && r.status===404) setSnapStatus('La tabla price_history_events todavía no existe. El historial sigue en la fila tampa.');
    }catch(e){}
  }
  async function dailySnapshot(){
    try{
      var day=new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
      if(localStorage.getItem(SNAP_KEY)===day) return;
      var payload={market:MARKET, snap_date:day, product_count:(data||[]).filter(function(r){ return r.id&&!r.inactive; }).length, history_count:0, data:(typeof cloudCollect==='function'?cloudCollect():{})};
      try{
        var h=loadPriceHistory();
        Object.keys(h||{}).forEach(function(id){ if(Array.isArray(h[id])) payload.history_count+=h[id].length; });
      }catch(e){}
      if(typeof cloudOn==='function' && cloudOn()){
        var r=await cloudRest('/rest/v1/app_snapshots',{method:'POST',headers:{'Prefer':'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([payload])});
        if(r && r.ok){ localStorage.setItem(SNAP_KEY, day); setSnapStatus('Respaldo del día guardado en app_snapshots.'); }
        else if(r && r.status===404) setSnapStatus('La tabla app_snapshots todavía no existe. El respaldo quedó solo en este navegador.');
        else setSnapStatus('No se pudo guardar el respaldo del día en la nube.');
      }
    }catch(e){ setSnapStatus('No se pudo guardar el respaldo del día.'); }
  }

  function wrapHistory(){
    if(typeof savePriceHistEntry!=='function' || savePriceHistEntry._ppWrapped) return;
    var orig=savePriceHistEntry;
    savePriceHistEntry=function(id, prices){
      var ret=orig.apply(this, arguments);
      try{
        var h=loadPriceHistory();
        var entry=(h[id]||[])[(h[id]||[]).length-1];
        if(entry) pushHistoryEvent(id, entry);
      }catch(e){}
      return ret;
    };
    savePriceHistEntry._ppWrapped=true;
  }

  function boot(){
    addCloudKeys();
    wrapHistory();
    setTimeout(function(){ dailySnapshot(); }, 2200);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window._ppTest={parsePackFromName:parsePackFromName, packOf:packOf, unitPrice:unitPrice, isClosed:isClosed, chooseVendor:chooseVendor, deliversOn:deliversOn, cutoffPassed:cutoffPassed};
})();
