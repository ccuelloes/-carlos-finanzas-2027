'use strict';
const $=id=>document.getElementById(id);
const TYPES={income:'Ingreso',expense:'Gasto (débito o efectivo)',credit:'Compra con tarjeta de crédito',debt:'Pago de tarjeta',emergency_in:'Aporte a emergencia',emergency_out:'Retiro de emergencia',property_in:'Aporte inmobiliario',property_out:'Retiro inmobiliario',investment:'Inversión en bolsa',investment_out:'Retiro de inversión'};
const CATS={income:['Salario','Overtime','Side job','Otros ingresos'],expense:['Alquiler','Carro','Seguro del carro','Gasolina','Alimentación','Seguro de vida','Teléfono e internet','IRS','Mantenimiento del carro','Salud','Entretenimiento','Otros gastos'],debt:['Tarjeta de crédito'],emergency_in:['Fondo de emergencia'],emergency_out:['Fondo de emergencia'],property_in:['Fondo inmobiliario'],property_out:['Fondo inmobiliario'],investment:['Robinhood','Schwab','Otros'],investment_out:['Robinhood','Schwab','Otros']};
CATS.credit=CATS.expense;
const cents=n=>Math.round(Number(n)*100), dollars=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const dateStr=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const parseDate=s=>new Date(s+'T12:00:00'); const today=()=>dateStr(new Date()); const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(parseDate(s).getTime())&&dateStr(parseDate(s))===s;
const addDays=(s,n)=>{let d=parseDate(s);d.setDate(d.getDate()+n);return dateStr(d)}; 
const monthBounds=s=>{let d=parseDate(s);return [dateStr(new Date(d.getFullYear(),d.getMonth(),1,12)),dateStr(new Date(d.getFullYear(),d.getMonth()+1,0,12))]};
const range=(p,s)=>{if(p==='month')return monthBounds(s);if(p==='year')return [s.slice(0,4)+'-01-01',s.slice(0,4)+'-12-31'];let d=parseDate(s),a=addDays(s,-((d.getDay()+6)%7));return [a,addDays(a,6)]};
const fmtDate=s=>parseDate(s).toLocaleDateString('es',{day:'numeric',month:'short',year:'numeric'});
const sum=(rows,kind)=>rows.reduce((a,r)=>a+(r.kind===kind?r.amount:0),0);
const netTransfers=rows=>sum(rows,'emergency_in')+sum(rows,'property_in')+sum(rows,'investment')-sum(rows,'emergency_out')-sum(rows,'property_out')-sum(rows,'investment_out');
const spending=rows=>sum(rows,'expense')+sum(rows,'credit');
const isExpense=r=>r.kind==='expense'||r.kind==='credit';
const cardKind=k=>k==='credit'||k==='debt';
const cardRows=(rows,id)=>rows.filter(r=>cardKind(r.kind)&&r.cardId===id);
const cardBalance=(rows,c)=>c.opening+sum(cardRows(rows,c.id),'credit')-sum(cardRows(rows,c.id),'debt');
const cardName=(r,s=state.settings)=>s.cards.find(c=>c.id===r.cardId)?.name||'';
const net=rows=>sum(rows,'income')-sum(rows,'expense')-sum(rows,'debt')-netTransfers(rows);
const subset=(rows,a,b)=>rows.filter(r=>r.date>=a&&r.date<=b);
const defaults=()=>({version:3,settings:{weekly:0,cash:0,emergency:0,emergencyGoal:800000,cards:[],property:0,propertyGoal:2700000,budget:Object.fromEntries(CATS.expense.map(c=>[c,0]))},rows:[],lastBackup:''});
let state=defaults(),db,period='week',anchor=today(),view='dashboard',editId=null,busy=false;
let toastTimer;function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$('toast').hidden=true},3500)}
const notice=s=>{$('storageNotice').textContent=s;$('storageNotice').hidden=false};
function storageOpen(){return new Promise((res,rej)=>{let q=indexedDB.open('carlos-finanzas-2027',1);q.onupgradeneeded=()=>q.result.createObjectStore('state');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);q.onblocked=()=>rej(new Error('Base de datos bloqueada'))})}
function storageRead(){return new Promise((res,rej)=>{let q=db.transaction('state','readonly').objectStore('state').get('main');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
function storageWrite(value){return new Promise((res,rej)=>{if(!db)return rej(new Error('Almacenamiento no disponible'));let tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,'main');tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||new Error('Guardado cancelado'))})}
async function commit(next,msg){if(!validate(next)||!checkBalances(next.rows,next.settings)){toast('El cambio dejaría un saldo de deuda o reserva inválido.');return false}if(busy){toast('Espera a que termine el guardado.');return false}busy=true;try{await storageWrite(next);state=next;render();if(msg)toast(msg);return true}catch(e){notice('No se pudieron guardar los cambios. No cierres la aplicación hasta revisar el almacenamiento.');return false}finally{busy=false}}
const safeInt=(v,negative=false)=>Number.isSafeInteger(v)&&Math.abs(v)<=1e12&&(negative||v>=0);
function migrate(s){
 if(!s||s.version!==2)return s;
 const k=s.settings;
 if(!k||!Array.isArray(s.rows)||!safeInt(k.debt)||!safeInt(k.debtPayment)||!(k.debtDate===''||validDate(k.debtDate)))throw Error('Datos anteriores inválidos');
 const {debt,debtPayment,debtDate,...rest}=k;
 const cards=debt||debtPayment||debtDate||s.rows.some(r=>r.kind==='debt')?[{id:'legacy',name:'Tarjeta anterior',opening:debt,payment:debtPayment,promo:debtDate}]:[];
 return {...s,version:3,settings:{...rest,cards},rows:s.rows.map(r=>r.kind==='debt'?{...r,cardId:'legacy'}:{...r})};
}
function validate(s){
 if(!s||s.version!==3||!s.settings||!Array.isArray(s.rows)||s.rows.length>100000)return false;
 let k=s.settings;
 if(!['weekly','emergency','emergencyGoal','property','propertyGoal'].every(n=>safeInt(k[n]))||!safeInt(k.cash,true)||k.emergencyGoal<=0||k.propertyGoal<=0||!k.budget||!CATS.expense.every(c=>safeInt(k.budget[c]))||!Array.isArray(k.cards)||k.cards.length>100)return false;
 let cardIds=new Set();
 if(!k.cards.every(c=>c&&typeof c.id==='string'&&c.id.length>0&&!cardIds.has(c.id)&&cardIds.add(c.id)&&typeof c.name==='string'&&c.name.trim().length>0&&c.name.length<=60&&safeInt(c.opening)&&safeInt(c.payment)&&(c.promo===''||validDate(c.promo))))return false;
 let ids=new Set();return s.rows.every(r=>r&&typeof r.id==='string'&&!ids.has(r.id)&&ids.add(r.id)&&Object.prototype.hasOwnProperty.call(TYPES,r.kind)&&CATS[r.kind].includes(r.category)&&validDate(r.date)&&safeInt(r.amount)&&r.amount>0&&typeof r.description==='string'&&r.description.length<=150&&(cardKind(r.kind)?cardIds.has(r.cardId):!r.cardId));
}
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);
function text(id,value){$(id).textContent=value}
function money(id,n){text(id,dollars(n));$(id).classList.toggle('negative',n<0)}
function pct(v,g){return g>0?Math.min(100,Math.max(0,v/g*100)):0}
function bar(id,v,g){$(id).style.width=pct(v,g)+'%'}
function node(tag,cls,str){let el=document.createElement(tag);if(cls)el.className=cls;if(str!==undefined)el.textContent=str;return el}
function setOptions(el,entries){el.replaceChildren(...entries.map(([v,l])=>new Option(l,v)))}
function getTotals(rows,s=state.settings){return {emergency:s.emergency+sum(rows,'emergency_in')-sum(rows,'emergency_out'),property:s.property+sum(rows,'property_in')-sum(rows,'property_out'),debt:s.cards.reduce((n,c)=>n+cardBalance(rows,c),0),cash:s.cash+net(rows)}}
function monthStatus(s,asOf=null){
 let [a,b]=monthBounds(s),cutoff=asOf&&asOf<b?asOf:b,rs=subset(state.rows,a,cutoff),past=state.rows.filter(r=>r.date<=cutoff);
 let lines=CATS.expense.map(c=>({category:c,planned:state.settings.budget[c],actual:rs.filter(r=>isExpense(r)&&r.category===c).reduce((n,r)=>n+r.amount,0)}));
 let payments=state.settings.cards.map(c=>{let paid=sum(cardRows(rs,c.id),'debt'),balance=cardBalance(past,c);return {category:c.name,planned:Math.min(c.payment,Math.max(0,balance)+paid),actual:paid}});
 return {lines,payments,pending:[...lines,...payments].reduce((n,r)=>n+Math.max(0,r.planned-r.actual),0)};
}
function rowList(el,rows,actions=false){el.replaceChildren();if(!rows.length){el.append(node('p','empty','Aún no hay movimientos para mostrar.'));return}for(const r of [...rows].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))){let tx=node('div','tx'), inflow=['income','emergency_out','property_out','investment_out'].includes(r.kind);tx.append(node('div','tx-icon',inflow?'↙':'↗'));let info=node('div','tx-text');info.append(node('strong','',r.category),node('small','',fmtDate(r.date)+' · '+TYPES[r.kind]+(cardKind(r.kind)?' · '+cardName(r):'')+(r.description?' · '+r.description:'')));tx.append(info,node('span','tx-amount '+(inflow?'positive':'negative'),(inflow?'+':'−')+dollars(r.amount)));if(actions){let a=node('div','tx-actions'),edit=node('button','','✎'),del=node('button','delete','×');edit.setAttribute('aria-label','Editar '+r.category);del.setAttribute('aria-label','Eliminar '+r.category);edit.onclick=()=>openMovement(r.kind,r);del.onclick=async()=>{if(confirm('¿Eliminar este movimiento?'))await commit({...state,rows:state.rows.filter(x=>x.id!==r.id)},'Movimiento eliminado')};a.append(edit,del);tx.append(a)}el.append(tx)}}
function renderDashboard(){let [a,b]=range(period,anchor),rows=subset(state.rows,a,b),inc=sum(rows,'income'),expense=spending(rows),trans=netTransfers(rows);text('periodLabel',period==='year'?a.slice(0,4):period==='month'?parseDate(a).toLocaleDateString('es',{month:'long',year:'numeric'}):fmtDate(a)+' – '+fmtDate(b));document.querySelectorAll('[data-period]').forEach(x=>x.classList.toggle('selected',x.dataset.period===period));money('net',net(rows));money('income',inc);money('expenses',expense);money('cashExpenses',sum(rows,'expense'));money('creditExpenses',sum(rows,'credit'));money('cardPayments',sum(rows,'debt'));money('transfers',trans);let actual=state.rows.filter(r=>r.date<=today()),tot=getTotals(actual),p=monthStatus(today(),today()).pending,free=tot.cash-p;money('cash',tot.cash);money('free',free);money('pending',p);text('cashHint','Es una estimación según tus registros, no el saldo verificado del banco.');text('signal',!actual.length?'Sin movimientos':free<0?'Provisiones pendientes':free===0?'Sin margen libre':'Con margen libre');money('emergency',tot.emergency);text('emergencyGoal','Meta '+dollars(state.settings.emergencyGoal));text('emergencyPct',(tot.emergency/state.settings.emergencyGoal*100).toFixed(0)+'%');bar('emergencyBar',tot.emergency,state.settings.emergencyGoal);money('property',tot.property);text('propertyGoal','Meta '+dollars(state.settings.propertyGoal));text('propertyPct',(tot.property/state.settings.propertyGoal*100).toFixed(0)+'%');bar('propertyBar',tot.property,state.settings.propertyGoal);money('debt',tot.debt);renderCards(actual);let chart=$('chart'),cats=CATS.expense.map(c=>({c,n:rows.filter(r=>isExpense(r)&&r.category===c).reduce((n,r)=>n+r.amount,0)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n);chart.replaceChildren();if(!cats.length)chart.append(node('p','empty','Registra un gasto para ver su distribución.'));for(let c of cats){let box=node('div','chart-row'),line=node('div','line'),track=node('div','chart-bar'),fill=node('div');line.append(node('span','',c.c),node('b','',dollars(c.n)));fill.style.width=pct(c.n,spending(rows))+'%';track.append(fill);box.append(line,track);chart.append(box)}rowList($('recent'),[...rows].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5))}
function filtered(){let q=$('filterSearch').value.toLocaleLowerCase(),a=$('filterStart').value||'0000-01-01',b=$('filterEnd').value||'9999-12-31',k=$('filterType').value;return subset(state.rows,a,b).filter(r=>(!k||r.kind===k)&&(!q||(r.category+' '+r.description+' '+cardName(r)).toLocaleLowerCase().includes(q)))}
function renderHistory(){let rs=filtered();text('historyCount',rs.length+' movimientos · Flujo de efectivo '+dollars(net(rs)));rowList($('allRows'),rs,true)}
function renderBudget(){let s=state.settings,dt=$('budgetMonth').value+'-01',status=monthStatus(validDate(dt)?dt:today()),planned=status.lines.reduce((n,r)=>n+r.planned,0),expected=s.weekly*4;money('expectedIncome',expected);money('budgetTotal',planned);money('budgetMargin',expected-planned);money('budgetPayments',status.payments.reduce((n,r)=>n+r.planned,0));renderBudgetLines($('budgetRows'),status.lines);renderBudgetLines($('paymentRows'),status.payments)}
function renderBudgetLines(list,lines){list.replaceChildren();if(!lines.length)list.append(node('p','empty','No hay tarjetas configuradas.'));for(let r of lines){let box=node('div','budget-item'),line=node('div','line'),track=node('div','progress'),fill=node('div'),details=node('div','line');line.append(node('strong','',r.category),node('b',r.actual>r.planned?'over':'',dollars(r.actual)));fill.style.width=pct(r.actual,r.planned||r.actual||1)+'%';if(r.actual>r.planned)fill.style.background='#b05b52';track.append(fill);details.append(node('span','','Previsto '+dollars(r.planned)),node('b','',r.actual>r.planned?'Exceso '+dollars(r.actual-r.planned):'Pendiente '+dollars(r.planned-r.actual)));box.append(line,track,details);list.append(box)}}
const mapping={cfgWeekly:'weekly',cfgCash:'cash',cfgEmergency:'emergency',cfgEmergencyGoal:'emergencyGoal',cfgProperty:'property',cfgPropertyGoal:'propertyGoal'};
function renderSettings(){let s=state.settings;for(let [id,k] of Object.entries(mapping))$(id).value=(s[k]/100).toFixed(2);$('cfgCards').replaceChildren();s.cards.forEach(addCardEditor);let box=$('cfgBudget');box.replaceChildren();CATS.expense.forEach((cat,i)=>{let l=node('label','',cat+' ($)'),input=node('input');input.type='number';input.min='0';input.step='.01';input.required=true;input.id='cfgCat'+i;input.value=(s.budget[cat]/100).toFixed(2);l.append(input);box.append(l)});text('backupInfo',state.lastBackup?'Último respaldo registrado: '+new Date(state.lastBackup).toLocaleString('es'):'Todavía no has exportado un respaldo.')}
function renderCards(rows){
 const list=$('cardBalances');list.replaceChildren();
 if(!state.settings.cards.length)list.append(node('p','empty','Añade tus tarjetas en Ajustes.'));
 for(const c of state.settings.cards){
  const item=node('div','credit-card-detail'),heading=node('div','line');
  heading.append(node('strong','',c.name),node('b','',dollars(cardBalance(rows,c))));
  item.append(heading,node('p','small','Pago mensual previsto: '+dollars(c.payment)+(c.promo?' · 0% hasta '+fmtDate(c.promo):'')));
  const actions=node('div','actions');
  for(const [kind,label] of [['credit','+ Compra'],['debt','Pagar']]){
   const b=node('button','secondary',label);b.onclick=()=>openMovement(kind,null,c.id);actions.append(b);
  }
  item.append(actions);list.append(item);
 }
}
function addCardEditor(c){
 const box=node('div','credit-editor');box.dataset.cardId=c.id;
 const fields=node('div','filter-grid');
 for(const [key,label,type,value] of [['name','Nombre de la tarjeta','text',c.name],['opening','Deuda de apertura ($)','number',(c.opening/100).toFixed(2)],['payment','Pago mensual previsto ($)','number',(c.payment/100).toFixed(2)],['promo','Fin de promoción 0%','date',c.promo]]){
  const l=node('label','',label),input=node('input');input.dataset.field=key;input.type=type;input.value=value;input.required=key!=='promo';
  if(type==='number'){input.min='0';input.step='.01';input.inputMode='decimal'}if(key==='name'){input.maxLength=60;input.placeholder='Ej. Visa'}
  l.append(input);fields.append(l);
 }
 const remove=node('button','text-button','Quitar tarjeta');remove.type='button';
 const linked=state.rows.some(r=>r.cardId===c.id);
 if(linked||c.opening>0){remove.disabled=true;remove.title='Conserva esta tarjeta mientras tenga deuda de apertura o movimientos registrados.'}
 remove.onclick=()=>box.remove();
 box.append(fields,remove);$('cfgCards').append(box);
}
function readCards(){return [...$('cfgCards').querySelectorAll('[data-card-id]')].map(box=>{const val=k=>box.querySelector('[data-field="'+k+'"]').value;return {id:box.dataset.cardId,name:val('name').trim(),opening:cents(val('opening')),payment:cents(val('payment')),promo:val('promo')}})}
$('addCard').onclick=()=>{if($('cfgCards').children.length>=100){toast('Máximo 100 tarjetas.');return}addCardEditor({id:uid(),name:'',opening:0,payment:0,promo:''});$('cfgCards').lastElementChild.querySelector('input').focus()};
function render(){renderDashboard();renderHistory();renderBudget();renderSettings()}
function showView(v){view=v;document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!==v);document.querySelectorAll('.bottom [data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===v));window.scrollTo({top:0,behavior:'instant'})}
function categoryOptions(){
 const kind=$('kind').value,isCard=cardKind(kind),previous=$('cardId').value;
 setOptions($('category'),CATS[kind].map(x=>[x,x]));
 $('cardField').hidden=!isCard;$('cardId').required=isCard;
 setOptions($('cardId'),[['','Selecciona una tarjeta'],...state.settings.cards.map(c=>[c.id,c.name])]);
 if(state.settings.cards.some(c=>c.id===previous))$('cardId').value=previous;
 else if(state.settings.cards.length===1)$('cardId').value=state.settings.cards[0].id;
 text('formNote',isCard&&!state.settings.cards.length?'Primero añade y guarda una tarjeta en Ajustes.':kind==='credit'?'Registra el gasto y aumenta la deuda; no reduce tu saldo bancario.':kind==='debt'?'Reduce la deuda y el saldo bancario; no cuenta como gasto de consumo.':['emergency_in','property_in','investment'].includes(kind)?'Transferencia: reduce el dinero disponible; no cuenta como gasto de consumo.':['emergency_out','property_out','investment_out'].includes(kind)?'Retiro: devuelve dinero al saldo disponible.':'Registra un movimiento real, no una previsión.');
}
function openMovement(kind='expense',r,cardId){editId=r?.id||null;text('dialogTitle',r?'Editar movimiento':'Nuevo movimiento');$('kind').value=r?.kind||kind;$('cardId').value='';categoryOptions();if(r)$('category').value=r.category;if(r?.cardId||cardId)$('cardId').value=r?.cardId||cardId;$('date').value=r?.date||today();$('amount').value=r?(r.amount/100).toFixed(2):kind==='income'&&state.settings.weekly?String(state.settings.weekly/100):'';$('description').value=r?.description||'';$('movementDialog').showModal()}
function checkBalances(rows,s){
 let t=getTotals(rows,s);if(t.emergency<0||t.property<0)return false;
 const balances=new Map(s.cards.map(c=>[c.id,c.opening]));
 const daily=new Map();
 for(const r of rows.filter(r=>cardKind(r.kind))){if(!balances.has(r.cardId))return false;if(!daily.has(r.date))daily.set(r.date,new Map());const m=daily.get(r.date);m.set(r.cardId,(m.get(r.cardId)||0)+(r.kind==='credit'?r.amount:-r.amount));}
 for(const date of [...daily.keys()].sort()){for(const [id,delta] of daily.get(date)){const next=balances.get(id)+delta;if(next<0)return false;balances.set(id,next)}}
 return true;
}
$('kind').onchange=categoryOptions;$('closeDialog').onclick=$('cancelDialog').onclick=()=>$('movementDialog').close();
$('movementForm').onsubmit=async e=>{e.preventDefault();let r={id:editId||uid(),kind:$('kind').value,category:$('category').value,date:$('date').value,amount:cents($('amount').value),description:$('description').value.trim()};if(cardKind(r.kind))r.cardId=$('cardId').value;if(cardKind(r.kind)&&!state.settings.cards.some(c=>c.id===r.cardId)){toast('Selecciona una tarjeta o créala en Ajustes.');return}if(!safeInt(r.amount)||r.amount<=0||!validDate(r.date)||r.date>today()){toast('Ingresa un importe positivo y una fecha no futura.');return}let rows=state.rows.filter(x=>x.id!==r.id).concat(r);if(!checkBalances(rows,state.settings)){text('formNote','El pago o retiro supera el saldo disponible para esa fecha. Revisa la tarjeta, fecha e importe.');return}if(await commit({...state,rows},editId?'Movimiento actualizado':'Movimiento guardado')){$('movementDialog').close();anchor=r.date;renderDashboard();if(view==='history')renderHistory()}};
$('settingsForm').onsubmit=async e=>{e.preventDefault();let settings={...state.settings,budget:{}};for(let [id,k] of Object.entries(mapping))settings[k]=cents($(id).value);settings.cards=readCards();CATS.expense.forEach((c,i)=>settings.budget[c]=cents($('cfgCat'+i).value));let next={...state,settings};if(!validate(next)||!checkBalances(next.rows,settings)){toast('Revisa los importes: las reservas y la deuda no pueden quedar negativas.');return}await commit(next,'Configuración guardada')};
function download(filename,body,mime){let a=node('a'),url=URL.createObjectURL(new Blob([body],{type:mime}));a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
$('backup').onclick=async()=>{let next={...state,lastBackup:new Date().toISOString()};download('carlos-finanzas-respaldo-'+today()+'.json',JSON.stringify(next,null,2),'application/json');await commit(next,'Respaldo solicitado. Verifica el archivo descargado.')};
$('restore').onchange=async e=>{let file=e.target.files[0];if(!file)return;try{if(file.size>20*1024*1024)throw Error();let v=migrate(JSON.parse(await file.text()));if(!validate(v)||!checkBalances(v.rows,v.settings))throw Error();if(confirm('¿Reemplazar todos los datos locales con este respaldo? Guarda primero una copia de tus datos actuales.'))await commit(v,'Respaldo restaurado')}catch{toast('Respaldo inválido o incompatible. No se modificaron tus datos.')}finally{e.target.value=''}};
function csvCell(s){let v=String(s);if(/^[=+@\-\t\r]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'}
$('csv').onclick=()=>{let rs=filtered();let data=[['Fecha','Tipo','Categoría','Importe USD','Descripción','Tarjeta'],...rs.map(r=>[r.date,TYPES[r.kind],r.category,(r.amount/100).toFixed(2),r.description,cardName(r)])].map(a=>a.map(csvCell).join(',')).join('\r\n');download('carlos-finanzas-movimientos.csv','\ufeff'+data,'text/csv;charset=utf-8')};
document.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>showView(x.dataset.view));document.querySelectorAll('[data-add]').forEach(x=>x.onclick=()=>openMovement(x.dataset.add));$('quickAdd').onclick=()=>openMovement('expense');$('openSettings').onclick=$('editBudget').onclick=()=>showView('settings');document.querySelectorAll('[data-period]').forEach(x=>x.onclick=()=>{period=x.dataset.period;renderDashboard()});$('today').onclick=()=>{anchor=today();renderDashboard()};function move(dir){if(period==='week')anchor=addDays(anchor,7*dir);else{let d=parseDate(anchor);anchor=dateStr(new Date(d.getFullYear()+(period==='year'?dir:0),d.getMonth()+(period==='month'?dir:0),1,12))}renderDashboard()}$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);['filterStart','filterEnd','filterType','filterSearch'].forEach(id=>$(id).addEventListener('input',renderHistory));$('budgetMonth').onchange=renderBudget;
async function init(){setOptions($('kind'),Object.entries(TYPES));setOptions($('filterType'),[['','Todos'],...Object.entries(TYPES)]);$('budgetMonth').value=today().slice(0,7);try{db=await storageOpen();let saved=await storageRead();if(saved){const originalVersion=saved.version;saved=migrate(saved);if(!validate(saved)||!checkBalances(saved.rows,saved.settings))throw Error('Datos inválidos');state=saved;if(originalVersion!==saved.version)await storageWrite(saved)}else await storageWrite(state)}catch(e){notice('No se pudo abrir el almacenamiento local. Los movimientos no se guardarán hasta resolverlo.');console.error(e);db=null}render();if('serviceWorker'in navigator&&window.isSecureContext){try{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;text('offlineState','Archivos de la aplicación disponibles sin conexión. Verifica abriéndola en modo avión.')}catch(e){text('offlineState','No se pudo activar el modo sin conexión.') }}else text('offlineState','El modo sin conexión requiere HTTPS (o localhost para pruebas).')}
init();
