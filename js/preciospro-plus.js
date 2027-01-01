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
      [RULES_KEY, CLOSURE_KEY, CUTOFF_KEY, OOS_KEY, AGREED_KEY, META_KEY, SUB_KEY].forEach(function(k){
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

  var SUB_KEY = 'tampa_precios_substitutions_v1';
  var DEFAULT_SUBS = [{
    fromIds:['ITM108','ITM109'],
    fromMatch:'MEXICAN',
    fromAlso:'COCA COLA',
    toId:'ITM189',
    toLcid:'101899',
    label:'Coca-Cola plástico 24/20 oz'
  }];
  var VENDOR_DEFAULTS = [
    {re:/all\s*american|^aa$/i, min:500, days:[1,2,3,4,5,6], cut:{time:'18:00', daysBefore:1, byDow:{5:'12:00'}}},
    {re:/green\s*side|greenside/i, min:500, days:[1,2,3,4,5,6], cut:{time:'18:00', daysBefore:1}},
    {re:/cosecha|lc\s*food|^lc$/i, min:700, days:[1,3,5,6], cut:{time:'17:00', daysBefore:1, byDow:{5:'13:00'}}},
    {re:/legendary|^lm$|^leg$/i, min:750, days:[1,2,3,4,5,6], cut:{time:'18:00', daysBefore:1, byDow:{5:'12:00'}}},
    {re:/buckhead|^bm$|^bkh$/i, min:0, days:[1,2,3,4,5], cut:{time:'17:00', daysBefore:1, byDow:{0:'15:00'}}},
    {re:/molino|^mol$/i, cut:{time:'16:00', daysBefore:1}}
  ];

  function vendorSpec(co){
    var name='';
    try{ name=String((typeof CO_NAMES!=='undefined'&&CO_NAMES[co])||''); }catch(e){}
    var hay=(String(co||'')+' '+name).trim();
    for(var i=0;i<VENDOR_DEFAULTS.length;i++){
      if(VENDOR_DEFAULTS[i].re.test(hay) || VENDOR_DEFAULTS[i].re.test(String(co||''))) return VENDOR_DEFAULTS[i];
    }
    return null;
  }

  function rules(){
    var r=jget(RULES_KEY,null);
    if(!r || typeof r!=='object') r={};
    if(!r.mins || typeof r.mins!=='object') r.mins={};
    if(!Array.isArray(r.fixed)) r.fixed=[];
    if(typeof r.agreedMode!=='boolean') r.agreedMode=true;
    return r;
  }
  function saveRules(r){ jset(RULES_KEY, r); }
  function closureState(){
    var raw=jget(CLOSURE_KEY,[]);
    if(Array.isArray(raw)) return {global:raw.slice(), byCo:{}};
    if(raw && typeof raw==='object'){
      return {
        global: Array.isArray(raw.global)?raw.global.slice():[],
        byCo: (raw.byCo && typeof raw.byCo==='object') ? raw.byCo : {}
      };
    }
    return {global:[], byCo:{}};
  }
  function closures(){ return closureState().global; }
  function cutoffs(){ var o=jget(CUTOFF_KEY,{}); return (o&&typeof o==='object')?o:{}; }
  function oosMap(){ var o=jget(OOS_KEY,{}); return (o&&typeof o==='object')?o:{}; }
  function agreedMap(){ var o=jget(AGREED_KEY,{}); return (o&&typeof o==='object')?o:{}; }
  function agreedEntry(id){
    var v=agreedMap()[id];
    if(!v) return null;
    if(typeof v==='string'){
      var p=v.split('|');
      return {co:p[0].trim(), fallback:(p[1]||'').trim()};
    }
    if(typeof v==='object') return {co:String(v.co||'').trim(), fallback:String(v.fallback||'').trim()};
    return null;
  }
  function substitutions(){
    var a=jget(SUB_KEY,null);
    return Array.isArray(a)?a:DEFAULT_SUBS.slice();
  }

  function mergeDefaults(){
    var changed=false;
    var r=jget(RULES_KEY,null);
    if(!r || typeof r!=='object') r={};
    if(!r.mins || typeof r.mins!=='object') r.mins={};
    if(!Array.isArray(r.fixed)) r.fixed=[];
    if(typeof r.agreedMode!=='boolean'){ r.agreedMode=true; changed=true; }
    keys().forEach(function(co){
      var spec=vendorSpec(co);
      if(!spec) return;
      if(spec.min>0 && r.mins[co]==null){ r.mins[co]=spec.min; changed=true; }
    });
    if(changed || !localStorage.getItem(RULES_KEY)) jset(RULES_KEY, r);

    var cuts=cutoffs();
    var cutChanged=false;
    keys().forEach(function(co){
      var spec=vendorSpec(co);
      if(!spec || !spec.cut) return;
      if(!cuts[co] || !cuts[co].time){
        cuts[co]=JSON.parse(JSON.stringify(spec.cut));
        cutChanged=true;
      } else if(spec.cut.byDow && !cuts[co].byDow){
        cuts[co].byDow=JSON.parse(JSON.stringify(spec.cut.byDow));
        cutChanged=true;
      }
    });
    if(cutChanged) jset(CUTOFF_KEY, cuts);

    try{
      if(typeof DELIVERY_DAYS==='object' && DELIVERY_DAYS){
        var dayChanged=false;
        keys().forEach(function(co){
          var spec=vendorSpec(co);
          if(!spec || !spec.days) return;
          var cur=DELIVERY_DAYS[co];
          if(!Array.isArray(cur) || !cur.length){
            DELIVERY_DAYS[co]=spec.days.slice();
            dayChanged=true;
          }
        });
        if(dayChanged && typeof saveDeliveryDays==='function') saveDeliveryDays();
      }
    }catch(e){}

    if(!localStorage.getItem(SUB_KEY)) jset(SUB_KEY, DEFAULT_SUBS.slice());
  }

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
    if(closureState().global.indexOf(dateStr)>=0) return 'cierre';
    return '';
  }
  function vendorClosed(co, dateStr){
    if(closureState().global.indexOf(dateStr)>=0) return true;
    var list=closureState().byCo[co];
    return Array.isArray(list) && list.indexOf(dateStr)>=0;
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
  function cutoffTime(co, deliv){
    var c=cutoffs()[co];
    if(!c || !c.time) return '';
    var daysBefore=Number(c.daysBefore);
    if(!isFinite(daysBefore)) daysBefore=1;
    var d=new Date(deliv+'T12:00:00');
    d.setDate(d.getDate()-daysBefore);
    var dow=d.getDay();
    if(c.byDow && c.byDow[dow]) return String(c.byDow[dow]);
    if(c.byDow && c.byDow[String(dow)]) return String(c.byDow[String(dow)]);
    return String(c.time);
  }
  function cutoffPassed(co, deliv){
    var c=cutoffs()[co];
    if(!c || !c.time) return false;
    var daysBefore=Number(c.daysBefore);
    if(!isFinite(daysBefore)) daysBefore=1;
    var d=new Date(deliv+'T12:00:00');
    d.setDate(d.getDate()-daysBefore);
    var parts=String(cutoffTime(co, deliv)||c.time).split(':');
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
  function vendorOpen(co, delivDay, deliv){
    if(deliv && vendorClosed(co, deliv)) return false;
    var ok=deliversOn(co, delivDay);
    if(ok===false) return false;
    if(delivDay===0 && ok!==true) return false;
    return true;
  }
  function resolvePrefer(primary, fallback, delivDay, deliv){
    if(!primary) return '';
    if(vendorOpen(primary, delivDay, deliv)) return primary;
    if(fallback && vendorOpen(fallback, delivDay, deliv)) return fallback;
    return '';
  }
  function resolveFixed(item, delivDay, deliv){
    var r=fixedRule(item);
    if(!r) return '';
    return resolvePrefer(r.co, r.fallback, delivDay, deliv) || r.co;
  }
  function resolveAgreed(item, delivDay, deliv){
    if(!rules().agreedMode) return '';
    var e=agreedEntry(item.id);
    if(!e || !e.co) return '';
    return resolvePrefer(e.co, e.fallback, delivDay, deliv);
  }

  function availablePrices(item, deliv, delivDay){
    var prices={};
    try{ prices=coPick(item); }catch(e){ prices={}; }
    var day=deliv || deliveryDate();
    var dow=delivDay;
    if(dow==null) dow=new Date(day+'T12:00:00').getDay();
    return Object.keys(prices).filter(function(co){
      if(prices[co]==null) return false;
      try{ if(_isCoBlocked(co)) return false; }catch(e){}
      if(isOos(item, co)) return false;
      if(!vendorOpen(co, dow, day)) return false;
      return true;
    }).map(function(co){ return [co, Number(prices[co])]; });
  }

  function caseEquiv(item, co, price, refCo){
    var pk=packOf(item, co);
    var ref=packOf(item, refCo);
    if(pk && ref && pk.q>0 && ref.q>0) return Number(price) * (ref.q / pk.q);
    return Number(price);
  }
  function savingsFlag(item, prefer, avail){
    var pref=avail.find(function(kv){ return kv[0]===prefer; });
    if(!pref) return null;
    var prefCase=caseEquiv(item, prefer, pref[1], prefer);
    var cheaper=null;
    avail.forEach(function(kv){
      if(kv[0]===prefer) return;
      var otherCase=caseEquiv(item, kv[0], kv[1], prefer);
      var save=prefCase-otherCase;
      if(save>=5 && (!cheaper || save>cheaper.save)){
        cheaper={agreed:prefer, other:kv[0], save:save, agreedPrice:pref[1], otherPrice:kv[1], agreedCase:prefCase, otherCase:otherCase};
      }
    });
    return cheaper;
  }

  function chooseVendor(item, delivDay, deliv){
    deliv=deliv || deliveryDate();
    var avail=availablePrices(item, deliv, delivDay);
    if(!avail.length) return null;
    var agreed=resolveAgreed(item, delivDay, deliv);
    var fixed=agreed ? '' : resolveFixed(item, delivDay, deliv);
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
        flag=savingsFlag(item, prefer, avail);
        best={co:prefer, price:pref[1], score:unitPrice(item, prefer, pref[1]), flag:flag};
      }
    }
    best.flag=flag;
    return best;
  }

  function catalogRow(id, lcid){
    var rows=[];
    try{ rows=data||[]; }catch(e){ rows=[]; }
    for(var i=0;i<rows.length;i++){
      var r=rows[i];
      if(!r || r.cat) continue;
      if(id && r.id===id) return r;
      if(lcid && String(r.lcid||'')===String(lcid)) return r;
    }
    return null;
  }
  function applySubstitution(item){
    var name=String(item.d||'').toUpperCase();
    var subs=substitutions();
    for(var i=0;i<subs.length;i++){
      var s=subs[i];
      var idHit=Array.isArray(s.fromIds) && s.fromIds.indexOf(item.id)>=0;
      var nameHit=s.fromMatch && name.indexOf(String(s.fromMatch).toUpperCase())>=0 && (!s.fromAlso || name.indexOf(String(s.fromAlso).toUpperCase())>=0);
      if(!idHit && !nameHit) continue;
      if(item.id===s.toId) continue;
      var row=catalogRow(s.toId, s.toLcid);
      if(!row) continue;
      var next=Object.assign({}, item);
      next._subFrom={id:item.id, d:item.d};
      next.id=row.id;
      next.d=row.d;
      next.lcid=row.lcid;
      keys().forEach(function(k){ next[k]=row[k]==null?null:row[k]; });
      return next;
    }
    return item;
  }

  function setLastAnalysis(value){
    try{ lastAnalysis=value; }catch(e){}
    try{ window.lastAnalysis=value; }catch(e){}
  }

  window.analyzeOrder=function(){
    if(!orderItems.length) return;
    var loc='';
    try{ loc=getLocation(); }catch(e){ loc=''; }
    if(!loc){
      var sel=document.getElementById('orderLocation');
      if(sel){ sel.style.border='2px solid #e74c3c'; sel.focus(); setTimeout(function(){ sel.style.border=''; },2500); }
      toast('⚠️ Selecciona la locación primero'); return;
    }
    var deliv=deliveryDate();
    var delivDay=new Date(deliv+'T12:00:00').getDay();
    var closed=isClosed(deliv);
    var totals={}, counts={}, best={}, byCompany={};
    keys().forEach(function(k){ totals[k]=0; counts[k]=0; best[k]=0; byCompany[k]=[]; });
    var noPriceItems=[];
    var sinDonde=[];
    var assigned=[];
    var flags=[];
    var subs=[];
    orderItems.forEach(function(raw){
      delete raw._why;
      if(raw.notFound) return;
      var item=applySubstitution(raw);
      if(item._subFrom){
        raw._subTo=item.id;
        subs.push(item);
      }
      var priced=keys().some(function(k){ return item[k]!=null; });
      if(!priced){ raw._why='noprice'; item._why='noprice'; noPriceItems.push(item); return; }
      var avail=availablePrices(item, deliv, delivDay);
      keys().forEach(function(co){
        if(item[co]==null) return;
        try{ if(_isCoBlocked(co)) return; }catch(e){}
        if(vendorClosed(co, deliv)) return;
        totals[co]+=Number(item[co])*Number(item.qty||0);
        counts[co]++;
      });
      if(!avail.length){ raw._why='blocked'; item._why='blocked'; sinDonde.push(item); return; }
      var pick=chooseVendor(item, delivDay, deliv);
      if(!pick){ raw._why='blocked'; item._why='blocked'; sinDonde.push(item); return; }
      var row=Object.assign({}, item, {bestPrice:pick.price, bestCo:pick.co, unitBest:pick.score, pack:packOf(item, pick.co), flag:pick.flag});
      byCompany[pick.co].push(row);
      best[pick.co]++;
      assigned.push(row);
      if(pick.flag) flags.push(row);
    });

    var validCos=Object.keys(totals).filter(function(k){ return totals[k]>0; }).map(function(k){ return [k, totals[k]]; });
    var winnerCo=validCos.length?validCos.reduce(function(a,b){ return a[1]<b[1]?a:b; })[0]:null;
    var nfItems=orderItems.filter(function(i){ return i.notFound; }).concat(noPriceItems, sinDonde);

    var mins=rules().mins||{};
    var assignedTotals={}; keys().forEach(function(k){ assignedTotals[k]=0; });
    assigned.forEach(function(row){ assignedTotals[row.bestCo]+=Number(row.bestPrice)*Number(row.qty||0); });
    var proposals=[];
    keys().forEach(function(co){
      var min=Number(mins[co]||0);
      if(!(min>0) || !(assignedTotals[co]>0) || assignedTotals[co]>=min) return;
      proposals.push({co:co, min:min, total:assignedTotals[co]});
    });

    var box=document.getElementById('deliveryWarn');
    if(box){
      var dN=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
      var html='';
      if(closed) html+='<div style="font-weight:700">⚠️ La fecha de entrega '+esc(deliv)+' cae en '+closed+'.</div>';
      if(closureState().global.indexOf(deliv)>=0) html+='<div style="font-weight:700">Cierre general: ningún proveedor recibe líneas ese día.</div>';
      keys().forEach(function(co){
        if(vendorClosed(co, deliv) && closureState().global.indexOf(deliv)<0) html+='<div style="margin-top:4px;font-weight:700">'+esc(coName(co))+' está cerrado el '+esc(deliv)+' y no recibe líneas.</div>';
        if(!byCompany[co] || !byCompany[co].length) return;
        var daysUnset=deliversOn(co, delivDay)===null;
        if(daysUnset) html+='<div style="margin-top:4px">'+esc(coName(co))+': días de entrega <b>por configurar</b>.</div>';
        else if(deliversOn(co, delivDay)===false) html+='<div style="margin-top:4px;font-weight:700">⚠️ '+esc(coName(co))+' no entrega el '+dN[delivDay]+'.</div>';
        if(cutoffPassed(co, deliv)) html+='<div style="margin-top:4px;font-weight:700">⚠️ Ya pasó el corte de pedido de '+esc(coName(co))+' para el '+esc(deliv)+' ('+esc(cutoffTime(co, deliv))+').</div>';
      });
      proposals.forEach(function(p){
        html+='<div style="margin-top:8px;font-weight:700">⚠️ '+esc(coName(p.co))+' queda en '+money(p.total)+' y el mínimo es '+money(p.min)+'.</div>';
      });
      flags.forEach(function(row){
        html+='<div style="margin-top:6px">⚑ '+esc(dispName(row.d))+': se mantiene '+esc(coName(row.flag.agreed))+'. '+esc(coName(row.flag.other))+' está '+money(row.flag.save)+' más barato por caja, comparando empaque.</div>';
      });
      subs.forEach(function(item){
        html+='<div style="margin-top:6px">Sustitución: '+esc(dispName(item._subFrom.d))+' → '+esc(dispName(item.d))+' (LC 101899).</div>';
      });
      if(html){ box.innerHTML=html; box.style.display='block'; }
      else { box.style.display='none'; box.innerHTML=''; }
    }

    var cards='';
    keys().forEach(function(co){
      if(!totals[co]) return;
      cards+='<div class="sc'+(co===winnerCo?' win':'')+'"><h3>'+esc(coName(co))+'</h3><div class="tot">'+money(totals[co])+'</div><div class="sub">'+counts[co]+' ítems · '+best[co]+' más barato</div></div>';
    });
    var grid=document.getElementById('summaryGrid');
    if(grid) grid.innerHTML=cards;

    var assignedById={};
    assigned.forEach(function(row){
      assignedById[row.id]=row;
      if(row._subFrom) assignedById[row._subFrom.id]=row;
    });
    var det='';
    orderItems.forEach(function(raw){
      if(raw.notFound) return;
      var item=applySubstitution(raw);
      var row=assignedById[raw.id] || assignedById[item.id] || null;
      if(!keys().some(function(k){ return item[k]!=null; }) && !row) return;
      var pick=row ? {co:row.bestCo, flag:row.flag} : null;
      det+='<tr><td>'+esc(dispName(item.d))+(item._subFrom?' ↔':'')+(pick&&pick.flag?' ⚑':'')+'</td><td class="num">'+item.qty+'</td>';
      keys().forEach(function(co){
        var v=item[co];
        if(vendorClosed(co, deliv)){ det+='<td class="num" style="color:#cbd5e1">cerrado</td>'; return; }
        if(v==null || isOos(item, co)){ det+='<td class="num" style="color:#cbd5e1">'+(isOos(item, co)?'agotado':'—')+'</td>'; return; }
        var pk=packOf(item, co);
        var extra=pk?('<div style="font-size:10px;color:#64748b">'+money(v/pk.q)+' / '+esc(pk.u||'u')+'</div>'):'';
        det+='<td class="num"><span class="'+(pick&&co===pick.co?'green':'')+'">'+money(v)+'</span>'+extra+'</td>';
      });
      det+='<td>'+(pick?esc(coName(pick.co)):'—')+'</td></tr>';
    });
    var head=document.getElementById('resultHeadRow');
    if(head) head.innerHTML='<th>Producto</th><th>Cant.</th>'+keys().map(function(k){ return '<th>'+esc(coName(k))+'</th>'; }).join('')+'<th>Recomendación</th>';
    var tb=document.getElementById('resultTbody');
    if(tb) tb.innerHTML=det;

    var nfs=document.getElementById('notFoundSection');
    var notes=document.getElementById('notesContent');
    if(nfs && notes){
      if(nfItems.length){
        notes.innerHTML=nfItems.map(function(i){
          var why=i._why==='blocked'?'su proveedor está cerrado, bloqueado o no entrega':'sin precio en ninguna compañía';
          if(i.notFound) why='no encontrado';
          return '<div>□ '+esc(i.d)+' ×'+i.qty+' — '+why+'</div>';
        }).join('');
        nfs.style.display='block';
      } else {
        nfs.style.display='none';
        notes.innerHTML='';
      }
    }

    var analysis={totals:totals, byCompany:byCompany, noPrice:nfItems, winnerCo:winnerCo, orderItems:orderItems.slice()};
    setLastAnalysis(analysis);
    try{ if(typeof showSavings==='function') showSavings(assigned); }catch(e){}
    try{ if(typeof saveToHistory==='function') saveToHistory(totals, winnerCo, validCos); }catch(e){}
    try{ if(typeof trackOrderFreq==='function') trackOrderFreq(orderItems); }catch(e){}
    try{ if(typeof syncSheets==='function') setTimeout(syncSheets, 1000); }catch(e){}
    var res=document.getElementById('analysisResult');
    if(res) res.style.display='block';
    try{ if(typeof renderOrderSendBar==='function') renderOrderSendBar(); }catch(e){}
    return analysis;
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
        +'<label style="display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-top:4px">Corte viernes <input data-fri="'+co+'" type="time" value="'+((cut.byDow&&(cut.byDow[5]||cut.byDow['5']))||'')+'" style="width:110px"></label>'
        +'<label style="display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-top:4px">Corte domingo <input data-sun="'+co+'" type="time" value="'+((cut.byDow&&(cut.byDow[0]||cut.byDow['0']))||'')+'" style="width:110px"></label>'
        +'</div>';
    }).join('') || '<div style="font-size:12px;color:#64748b">No hay proveedores cargados. Quedan por configurar.</div>';
    ov.innerHTML='<div style="background:#fff;border-radius:14px;max-width:540px;width:100%;padding:16px;max-height:86vh;overflow:auto">'
      +'<b>Reglas de pedido · Tampa</b>'
      +'<div style="font-size:12px;color:#475569;margin:6px 0 8px">Los valores ya guardados no se pisan. Un cierre de proveedor bloquea sus líneas ese día.</div>'
      +'<label style="font-size:12px"><input id="_agreedMode" type="checkbox" '+(r.agreedMode?'checked':'')+'> Modo proveedor acordado: solo avisa si otro está $5 o más barato por caja</label>'
      +rows
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Cierres generales (AAAA-MM-DD, uno por línea). Bloquean a todos.</div>'
      +'<textarea id="_clTxt" style="width:100%;height:64px">'+esc(closures().join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Cierres por proveedor: proveedor=AAAA-MM-DD</div>'
      +'<textarea id="_clCoTxt" style="width:100%;height:64px">'+esc(Object.keys(closureState().byCo).map(function(co){ return (closureState().byCo[co]||[]).map(function(d){ return co+'='+d; }).join('\n'); }).filter(Boolean).join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Regla fija: texto=proveedor o texto=proveedor|respaldo</div>'
      +'<textarea id="_fxTxt" style="width:100%;height:64px" placeholder="STRAWS=proveedor|respaldo">'+esc((r.fixed||[]).map(function(x){ return (x.match||x.id)+'='+x.co+(x.fallback?('|'+x.fallback):''); }).join('\n'))+'</textarea>'
      +'<div style="margin-top:10px;font-size:12px;font-weight:700">Proveedor acordado: id=proveedor o id=proveedor|respaldo</div>'
      +'<textarea id="_agTxt" style="width:100%;height:54px">'+esc(Object.keys(agreedMap()).map(function(id){ var e=agreedEntry(id); return id+'='+(e?e.co:'')+(e&&e.fallback?('|'+e.fallback):''); }).join('\n'))+'</textarea>'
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
        if(inp.value){
          var prev=cutoffs()[co]||{};
          nextCuts[co]={time:inp.value, daysBefore: beforeEl && beforeEl.value!=='' ? Number(beforeEl.value) : 1, byDow: Object.assign({}, prev.byDow||{})};
          var friEl=ov.querySelector('[data-fri="'+co+'"]');
          var sunEl=ov.querySelector('[data-sun="'+co+'"]');
          if(friEl && friEl.value) nextCuts[co].byDow[5]=friEl.value; else delete nextCuts[co].byDow[5];
          if(sunEl && sunEl.value) nextCuts[co].byDow[0]=sunEl.value; else delete nextCuts[co].byDow[0];
        }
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
      var byCoClose={};
      var coCloseEl=document.getElementById('_clCoTxt');
      ((coCloseEl&&coCloseEl.value)||'').split(/\n/).forEach(function(ln){
        var p=ln.split('='); if(p.length<2) return;
        var co=p[0].trim(), day=p[1].trim();
        if(!co||!day) return;
        byCoClose[co]=byCoClose[co]||[];
        if(byCoClose[co].indexOf(day)<0) byCoClose[co].push(day);
      });
      jset(CLOSURE_KEY, {global:(document.getElementById('_clTxt').value||'').split(/\n/).map(function(s){ return s.trim(); }).filter(Boolean), byCo:byCoClose});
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
  var histQueue=[];
  var histTimer=null;
  var histSent=(function(){ try{ var o=JSON.parse(localStorage.getItem('tampa_hist_sent_v1')||'{}'); return (o&&typeof o==='object')?o:{}; }catch(e){ return {}; } })();
  function histSig(entry){
    var copy={};
    Object.keys(entry||{}).forEach(function(k){ if(k!=='date') copy[k]=entry[k]; });
    try{ return JSON.stringify(copy); }catch(e){ return ''; }
  }
  function queueHistoryEvent(id, entry){
    var sig=histSig(entry);
    if(histSent[id]===sig) return;
    histQueue.push({id:id, entry:entry, sig:sig});
    if(histTimer) return;
    histTimer=setTimeout(function(){ histTimer=null; flushHistoryEvents(); }, 800);
  }
  async function flushHistoryEvents(){
    var batch=histQueue.splice(0, histQueue.length);
    if(!batch.length) return;
    try{
      if(typeof cloudOn!=='function' || !cloudOn()) return;
      var rows=batch.map(function(x){ return {market:MARKET, product_id:x.id, recorded_at:x.entry.date, prices:x.entry}; });
      var r=await cloudRest('/rest/v1/price_history_events',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(rows)});
      if(r && r.ok){ batch.forEach(function(x){ histSent[x.id]=x.sig; }); try{ localStorage.setItem('tampa_hist_sent_v1', JSON.stringify(histSent)); }catch(e){} }
      else if(r && r.status===404) setSnapStatus('La tabla price_history_events todavía no existe. El historial sigue en la fila tampa.');
    }catch(e){}
  }
  async function dailySnapshot(){
    try{
      var day=new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
      var dev=''; try{ dev=localStorage.getItem('tampa_precios_device_id')||''; }catch(e){}
      var snapMark=day+(dev?('|'+dev):'');
      if(localStorage.getItem(SNAP_KEY)===snapMark) return;
      var payload={market:MARKET, snap_date:day, product_count:(data||[]).filter(function(r){ return r.id&&!r.inactive; }).length, history_count:0, data:(typeof cloudCollect==='function'?cloudCollect():{})};
      try{
        var h=loadPriceHistory();
        Object.keys(h||{}).forEach(function(id){ if(Array.isArray(h[id])) payload.history_count+=h[id].length; });
      }catch(e){}
      if(typeof cloudOn==='function' && cloudOn()){
        var r=await cloudRest('/rest/v1/app_snapshots',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify([payload])});
        if(r && (r.ok || r.status===409)){ localStorage.setItem(SNAP_KEY, snapMark); setSnapStatus(r.status===409?'El respaldo de hoy ya estaba guardado.':'Respaldo del día guardado en app_snapshots.'); }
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
        if(entry) queueHistoryEvent(id, entry);
      }catch(e){}
      return ret;
    };
    savePriceHistEntry._ppWrapped=true;
  }

  function boot(){
    addCloudKeys();
    wrapHistory();
    try{ mergeDefaults(); }catch(e){}
    setTimeout(function(){ try{ mergeDefaults(); }catch(e){} dailySnapshot(); }, 2200);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window._ppTest={parsePackFromName:parsePackFromName, packOf:packOf, unitPrice:unitPrice, isClosed:isClosed, vendorClosed:vendorClosed, chooseVendor:chooseVendor, deliversOn:deliversOn, cutoffPassed:cutoffPassed, cutoffTime:cutoffTime, mergeDefaults:mergeDefaults, applySubstitution:applySubstitution, rules:rules, caseEquiv:caseEquiv, dailySnapshot:dailySnapshot};
})();
