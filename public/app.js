const $=id=>document.getElementById(id),cfg=window.ARENA;
const E=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text||'';if(cls)e.className=cls;return e;};
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
const hour=n=>String(n).padStart(2,'0')+':00';
let catalog=null,courtId='',date=today(),month=date.slice(0,7),start=null,slots=[],extras=new Set(),slotVersion=0,draftId='',bookingBusy=false;
let token=sessionStorage.getItem('arena-admin')||'';
$('brand').textContent=$('footerName').textContent=cfg.name;$('subtitle').textContent=cfg.subtitle;
if(/^https:\/\/wa.me\/\d+$/.test(cfg.contact)){$('contact').href=cfg.contact;$('contact').hidden=false;}
async function api(action,record={}){
 if(!/^https:\/\//.test(cfg.api)||cfg.api.includes('GANTI-'))throw new Error('Isi alamat Worker di public/config.js untuk menghubungkan jadwal.');
 const response=await fetch(cfg.api,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,record,...(action==='login'?{password:record.password}:{})})});
 const raw=await response.text();let result;
 try{result=JSON.parse(raw);}catch{throw new Error('Server tidak mengirim JSON (HTTP '+response.status+'). Periksa alamat API dan deployment Worker.');}
 if(response.status===401&&action!=='login'){token='';sessionStorage.removeItem('arena-admin');}
 if(!result.ok)throw new Error(result.error||'Permintaan gagal.');return result.data??result;
}
function modal(title){$('modalTitle').textContent=title;$('modalBody').replaceChildren();if(!$('modal').open)$('modal').showModal();return $('modalBody');}
function button(text,handler,cls='outline'){const b=E('button',text,cls);b.type='button';b.onclick=handler;return b;}
function field(form,name,label,type='text',value='',required=true){
 const wrap=E('label',label),input=E(type==='select'?'select':'input');if(type!=='select')input.type=type;
 input.name=name;input.required=required;input.value=value;
 if(type==='text')input.maxLength=100;
 wrap.append(input);form.append(wrap);return input;
}
function selectedCourt(){return catalog?.courts.find(c=>c.id===courtId);}
function calendar(){
 $('monthTitle').textContent=new Date(month+'-01T12:00:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 $('calendar').replaceChildren();const first=new Date(month+'-01T12:00:00Z');
 const offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 for(let i=0;i<offset;i++)$('calendar').append(E('span'));
 for(let day=1;day<=days;day++){
 const value=month+'-'+String(day).padStart(2,'0'),b=button(String(day),()=>{date=value;start=null;calendar();loadSlots();});
 b.disabled=value<today();b.className=value===date?'selected':'';b.setAttribute('aria-label',value);$('calendar').append(b);
 }
}
function shiftMonth(n){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);month=d.toISOString().slice(0,7);calendar();}
function renderCourts(){
 $('courts').replaceChildren();
 catalog.courts.filter(c=>c.active).forEach(c=>{
 const b=button('',()=>{courtId=c.id;start=null;renderCourts();loadSlots();},'court'+(c.id===courtId?' selected':''));
 b.append(E('small',c.sport),E('h3',c.name),E('strong',money(c.rate)+' / jam'),E('p',hour(c.open)+'–'+hour(c.close)+' WIB','hint'));$('courts').append(b);
 });
 if(!catalog.courts.some(c=>c.active))$('courts').append(E('p','Belum ada lapangan aktif.'));
}
function renderExtras(){
 $('extras').replaceChildren();
 catalog.extras.filter(x=>x.active).forEach(x=>{
 const wrap=E('label','','extra'),check=E('input');check.type='checkbox';check.checked=extras.has(x.id);
 check.onchange=()=>{check.checked?extras.add(x.id):extras.delete(x.id);quote();};
 const detail=E('div');detail.append(E('strong',x.name),E('small',money(x.price)+' / booking'));
 wrap.append(check,detail);$('extras').append(wrap);
 });
}
function renderSlots(){
 const duration=Number($('duration').value);$('slots').replaceChildren();
 slots.forEach(s=>{
 const available=Array.from({length:duration},(_,i)=>slots.find(x=>x.hour===s.hour+i)?.available).every(Boolean);
 const b=button(hour(s.hour)+'–'+hour(s.hour+duration),()=>{start=s.hour;renderSlots();quote();});
 b.disabled=!available;b.className=start===s.hour?'selected':'';
 $('slots').append(b);
 });
 if(start!==null&&!Array.from({length:duration},(_,i)=>slots.find(x=>x.hour===start+i)?.available).every(Boolean))start=null;
 quote();
}
async function loadSlots(){
 const version=++slotVersion;slots=[];start=null;$('slots').replaceChildren();quote();
 if(!courtId)return;
 $('slotTitle').textContent='Jam tersedia · '+date.split('-').reverse().join('/');
 $('slotMessage').textContent='Memuat jadwal…';
 try{const result=await api('slots',{court:courtId,date});if(version!==slotVersion)return;slots=result;$('slotMessage').textContent='';renderSlots();}
 catch(e){if(version===slotVersion)$('slotMessage').textContent=e.message;}
}
function quote(){
 const c=selectedCourt(),duration=Number($('duration').value);$('quote').replaceChildren();
 if(!c){$('quote').append(E('p','Pilih lapangan terlebih dahulu.'));$('submitBooking').disabled=true;return;}
 $('quote').append(E('p',c.name+' · '+date.split('-').reverse().join('/')+(start!==null?' · '+hour(start)+'–'+hour(start+duration)+' WIB':'')));
 let total=c.rate*duration;
 function line(label,amount,cls=''){const e=E('div','','quoteLine '+cls);e.append(E('span',label),E('strong',money(amount)));$('quote').append(e);}
 line('Lapangan · '+duration+' jam',total);
 catalog.extras.filter(x=>x.active&&extras.has(x.id)).forEach(x=>{line(x.name,x.price);total+=x.price;});
 line('Total',total,'total');$('submitBooking').disabled=start===null||bookingBusy;
}
async function loadCatalog(){
 $('error').textContent='';
 try{catalog=await api('catalog');extras=new Set([...extras].filter(id=>catalog.extras.some(x=>x.id===id&&x.active)));
 if(!catalog.courts.some(c=>c.id===courtId&&c.active))courtId=catalog.courts.find(c=>c.active)?.id||'';
 renderCourts();renderExtras();await loadSlots();}
 catch(e){$('error').textContent=e.message;}
}
$('bookForm').onsubmit=async event=>{
 event.preventDefault();if(start===null||bookingBusy)return;
 const record={...Object.fromEntries(new FormData(event.target)),id:draftId||crypto.randomUUID(),catalogVersion:catalog.version,court:courtId,date,start,duration:Number($('duration').value),extras:[...extras]};
 draftId=record.id;bookingBusy=true;quote();$('error').textContent='';
 try{
 const booking=await api('book',record);draftId='';event.target.reset();
 showReceipt(booking);await loadSlots();
 }catch(e){$('error').textContent=e.message;await loadSlots();}
 finally{bookingBusy=false;quote();}
};
function showReceipt(b){
 const body=modal('Booking Terkirim');
 body.append(E('p','Simpan kode berikut untuk memeriksa status. Slot menunggu konfirmasi pengelola.'));
 const input=E('input');input.value=b.id;input.readOnly=true;input.onclick=()=>input.select();body.append(input);
 receiptDetails(body,b);
 body.append(button('Cek status terbaru',()=>checkStatus(b.id)));
}
const labels={PENDING:'Menunggu konfirmasi',CONFIRMED:'Dikonfirmasi',REJECTED:'Ditolak',CANCELLED:'Dibatalkan'};
function receiptDetails(body,b){
 body.append(E('h3',b.courtName),E('p',b.date+' · '+hour(b.start)+'–'+hour(b.end)+' WIB'),E('p','Status · '+labels[b.status]));
 b.items.forEach(x=>body.append(E('p',x.name+' · '+money(x.amount))));body.append(E('strong','Total '+money(b.total)));
 if(b.reviewNote)body.append(E('p',b.reviewNote));
}
async function checkStatus(id){const body=modal('Status Booking');try{receiptDetails(body,await api('status',{id}));}catch(e){body.append(E('p',e.message,'error'));}}
$('statusOpen').onclick=()=>{const body=modal('Cek Booking'),form=E('form'),input=field(form,'id','Kode booking');form.append(E('button','Cek Status'));body.append(form);form.onsubmit=e=>{e.preventDefault();checkStatus(input.value.trim());};};
async function admin(){
 if(!token){
 const body=modal('Login Pengelola'),form=E('form'),password=field(form,'password','Password','password'),error=E('p','','error'),submit=E('button','Masuk');form.append(error,submit);body.append(form);
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{const result=await api('login',{password:password.value});token=result.token;sessionStorage.setItem('arena-admin',token);admin();}catch(err){error.textContent=err.message;}finally{submit.disabled=false;}};return;
 }
 const body=modal('Pengelolaan Booking');
 body.append(button('Harga & fasilitas',settings),button('Keluar',()=>{token='';sessionStorage.removeItem('arena-admin');$('modal').close();}));
 try{
 const records=await api('list'),dateInput=field(body,'filterDate','Filter tanggal','date','',false);
 const list=E('div');body.append(list);
 function show(){
 list.replaceChildren();
 records.filter(b=>!dateInput.value||b.date===dateInput.value).forEach(b=>{
 const item=E('section','','bookingItem');item.append(E('h3',b.name),E('p',b.phone));receiptDetails(item,b);
 if(b.note)item.append(E('p',b.note));
 const note=E('input');note.placeholder='Catatan konfirmasi / pembatalan';note.maxLength=300;item.append(note);
 const actions=E('div','','actions');
 const options=b.status==='PENDING'?[['Konfirmasi','CONFIRMED'],['Tolak','REJECTED']]:[];
 if(['PENDING','CONFIRMED'].includes(b.status))options.push(['Batalkan','CANCELLED']);
 options.forEach(([label,status])=>actions.append(button(label,async()=>{
 if(!confirm(label+' booking ini?'))return;
 actions.querySelectorAll('button').forEach(x=>x.disabled=true);
 try{await api('review',{id:b.id,status,note:note.value});await admin();await loadSlots();}
 catch(e){item.append(E('p',e.message,'error'));actions.querySelectorAll('button').forEach(x=>x.disabled=false);}
 })));item.append(actions);list.append(item);
 });
 if(!list.children.length)list.append(E('p','Belum ada booking untuk tanggal ini.'));
 }dateInput.oninput=show;show();
 }catch(e){body.append(E('p',e.message,'error'));}
}
async function settings(){
 const body=modal('Harga & Fasilitas');
 try{
 const current=await api('catalog'),form=E('form'),courtInputs=[],extraInputs=[];
 body.append(E('p','Harga awal merupakan contoh. Atur harga lapangan per jam dan tambahan per satu booking sebelum menerima pesanan.','hint'));
 function courtEditor(c){
 const wrap=E('section','','settingItem'),inputs={};wrap.append(E('h3','Lapangan'));
 for(const [key,label,type]of [['name','Nama lapangan','text'],['sport','Jenis olahraga','select'],['rate','Harga per jam (Rp)','number'],['open','Jam buka (0–23)','number'],['close','Jam tutup (1–24)','number']]){
 const input=field(wrap,key,label,type);
 if(type==='select')['Futsal','Mini Soccer','Sepak Bola'].forEach(v=>input.append(new Option(v,v)));
 input.value=c[key];if(type==='number'){input.min=0;input.step=1;}
 inputs[key]=input;
 }
 const active=field(wrap,'active','Aktif','checkbox','',false);active.checked=c.active;inputs.active=active;
 form.append(wrap);courtInputs.push({id:c.id,inputs});
 }
 current.courts.forEach(courtEditor);
 form.append(button('Tambah Lapangan',()=>courtEditor({id:crypto.randomUUID(),name:'',sport:'Futsal',rate:0,open:8,close:23,active:true})));
 current.extras.forEach(x=>{
 const wrap=E('section','','settingItem'),name=field(wrap,'name','Nama tambahan','text',x.name),price=field(wrap,'price','Harga per booking (Rp)','number',x.price),active=field(wrap,'active','Aktif','checkbox','',false);
 price.min=0;price.step=1;active.checked=x.active;
 form.append(wrap);extraInputs.push({id:x.id,name,price,active});
 });
 const error=E('p','','error'),submit=E('button','Simpan Pengaturan');form.append(error,submit,button('Kembali',admin));body.append(form);
 form.onsubmit=async e=>{
 e.preventDefault();submit.disabled=true;
 const courts=courtInputs.map(({id,inputs})=>({id,...Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,k==='active'?v.checked:['rate','open','close'].includes(k)?Number(v.value):v.value]))}));
 const extras=extraInputs.map(x=>({id:x.id,name:x.name.value,price:Number(x.price.value),active:x.active.checked}));
 try{await api('settings',{version:current.version,courts,extras});await loadCatalog();admin();}
 catch(err){error.textContent=err.message;}finally{submit.disabled=false;}
 };
 }catch(e){body.append(E('p',e.message,'error'));}
}
$('adminOpen').onclick=admin;$('closeModal').onclick=()=>$('modal').close();
$('prevMonth').onclick=()=>shiftMonth(-1);$('nextMonth').onclick=()=>shiftMonth(1);
$('duration').onchange=()=>{start=null;renderSlots();};
$('basicPackage').onclick=()=>{extras.clear();renderExtras();quote();};
$('fullPackage').onclick=()=>{if(catalog){extras=new Set(catalog.extras.filter(x=>x.active).map(x=>x.id));renderExtras();quote();}};
$('refresh').onclick=loadCatalog;calendar();quote();loadCatalog();
