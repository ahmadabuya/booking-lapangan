const historyKey='arena-booking-history-v1';
let savedBookings=[],historyCache=[],historyLoading=false,paymentView=0;
try{
 const parsed=JSON.parse(localStorage.getItem(historyKey)||'[]');
 if(Array.isArray(parsed))savedBookings=parsed.filter(x=>typeof x?.id==='string').slice(0,50);
}catch{}
const paymentLabels={UNPAID:'Belum dibayar',PARTIAL:'DP / Sebagian',PAID:'Lunas'};
const dpLabels={PENDING:'Menunggu verifikasi',APPROVED:'Diterima',REJECTED:'Ditolak'};
function storeHistory(){try{localStorage.setItem(historyKey,JSON.stringify(savedBookings));}catch{}}
function remember(b){
 if(!savedBookings.some(x=>x.id===b.id))savedBookings.unshift({id:b.id,unread:true,signature:''});
 savedBookings=savedBookings.slice(0,50);storeHistory();notificationBadge();
}
function signature(b){return JSON.stringify([b.status,b.paymentStatus,b.paid,b.dp?.id,b.dp?.status,b.dp?.note,b.reviewNote]);}
function notificationBadge(){const count=savedBookings.filter(x=>x.unread).length;historyNav.textContent='Riwayat & Notifikasi'+(count?' ('+count+')':'');}
function paymentDetails(body,b){
 const box=E('div','','paymentSummary');
 box.append(E('strong','Pembayaran · '+(paymentLabels[b.paymentStatus]||'Belum dibayar')),
 E('p','Diterima '+money(b.paid||0)),E('p','Sisa tagihan '+money(b.remaining??b.total)));
 if(b.dp){box.append(E('p','DP '+money(b.dp.amount)+' · '+dpLabels[b.dp.status]));if(b.dp.note)box.append(E('p',b.dp.note));}
 if(b.status==='CANCELLED'&&b.paid>0)box.append(E('p','Hubungi pengelola untuk penyelesaian dana booking yang dibatalkan.','hint'));
 body.append(box);
}
async function refreshHistory(){
 if(!savedBookings.length)return [];
 const records=await api('history',{ids:savedBookings.map(x=>x.id)});
 for(const b of records){
 const local=savedBookings.find(x=>x.id===b.id),value=signature(b);
 if(local.signature!==value){local.signature=value;local.unread=true;}
 }
 historyCache=records;storeHistory();notificationBadge();return records;
}
const originalReceipt=showReceipt;
showReceipt=function(b){
 paymentView++;remember(b);originalReceipt(b);
 $('modalBody').append(button('Upload Bukti DP',()=>depositForm(b.id)));
};
checkStatus=async function(id){
 const view=++paymentView,body=modal('Status Booking');
 try{
 const b=await api('status',{id});if(view!==paymentView||!$('modal').open)return;
 remember(b);receiptDetails(body,b);paymentDetails(body,b);
 if(['PENDING','CONFIRMED'].includes(b.status)&&b.remaining>0)body.append(button('Bukti DP',()=>depositForm(id)));
 }catch(e){if(view===paymentView)body.append(E('p',e.message,'error'));}
};
async function openHistory(){
 const view=++paymentView,body=modal('Riwayat & Notifikasi');
 body.append(E('p','Memuat riwayat…'));
 try{
 const records=await refreshHistory();if(view!==paymentView||!$('modal').open)return;
 body.replaceChildren();
 if(!records.length)body.append(E('p','Belum ada riwayat. Masukkan kode pesanan lama melalui Cek Booking.'));
 for(const b of records){
 const item=E('section','','bookingItem');receiptDetails(item,b);paymentDetails(item,b);
 item.append(E('p','Kode · '+b.id,'hint'));
 if(['PENDING','CONFIRMED'].includes(b.status)&&b.remaining>0)item.append(button('Bukti DP',()=>depositForm(b.id)));
 body.append(item);const local=savedBookings.find(x=>x.id===b.id);if(local)local.unread=false;
 }storeHistory();notificationBadge();
 }catch(e){if(view===paymentView)body.replaceChildren(E('p',e.message,'error'));}
}
async function proofImage(file){
 if(!file||file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Gunakan JPG, PNG, WebP maksimal 5 MB.');
 const image=await createImageBitmap(file);
 try{
 const canvas=document.createElement('canvas');
 for(const width of [1000,800,650,500,400,300]){
 const scale=Math.min(1,width/image.width);canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
 const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
 const data=canvas.toDataURL('image/jpeg',.75);if(data.length<=30000)return data;
 }throw new Error('Bukti terlalu besar setelah dikompresi.');
 }finally{image.close();}
}
async function depositForm(id){
 const view=++paymentView,body=modal('Upload Bukti DP');
 try{
 const b=await api('status',{id});if(view!==paymentView||!$('modal').open)return;
 receiptDetails(body,b);paymentDetails(body,b);
 if(!['PENDING','CONFIRMED'].includes(b.status)||!b.remaining||b.dp&&['PENDING','APPROVED'].includes(b.dp.status))return;
 const form=E('form'),amount=field(form,'amount','Nominal DP (Rp)','number');
 amount.min=1;amount.max=b.remaining;amount.step=1;
 const date=field(form,'date','Tanggal bayar','date',today());date.max=today();
 const proof=field(form,'proof','Foto bukti (maksimal 5 MB)','file');proof.accept='image/jpeg,image/png,image/webp';
 const preview=E('img','','paymentProof');preview.alt='Pratinjau bukti DP';preview.hidden=true;
 let encoded='',imageVersion=0,sending=false;
 const error=E('p','','error'),submit=E('button','Kirim Bukti DP'),dpId=crypto.randomUUID();
 proof.onchange=async()=>{
 const version=++imageVersion;encoded='';preview.hidden=true;error.textContent='';
 if(!proof.files[0])return;
 try{const value=await proofImage(proof.files[0]);if(version!==imageVersion)return;encoded=value;preview.src=value;preview.hidden=false;}
 catch(e){if(version===imageVersion)error.textContent=e.message;}
 };
 form.append(preview,E('p','Pastikan nominal bukti terbaca sebelum mengirim.','hint'),error,submit);body.append(form);
 form.onsubmit=async event=>{
 event.preventDefault();if(sending)return;if(!encoded){error.textContent='Pilih bukti dan tunggu pratinjau.';return;}
 sending=true;submit.disabled=true;
 try{await api('dpSubmit',{id,dpId,amount:Number(amount.value),date:date.value,proof:encoded});remember(b);if(view===paymentView)await depositForm(id);}
 catch(e){error.textContent=e.message;}finally{sending=false;submit.disabled=false;}
 };
 }catch(e){if(view===paymentView)body.append(E('p',e.message,'error'));}
}
async function paymentManager(){
 if(!token){await admin();return;}
 const view=++paymentView,body=modal('Pembayaran & Pelunasan');
 body.append(button('Lihat Pemasukan',incomeManager));
 try{
 const records=await api('list');if(view!==paymentView||!$('modal').open)return;
 const query=field(body,'query','Cari nama, lapangan, atau kode booking','search','',false),list=E('div');body.append(list);
 function draw(){
 list.replaceChildren();
 records.filter(b=>[b.name,b.courtName,b.id].join(' ').toLowerCase().includes(query.value.toLowerCase())).forEach(b=>{
 const item=E('section','','bookingItem');item.append(E('h3',b.name),E('p',b.phone));
 receiptDetails(item,b);paymentDetails(item,b);item.append(E('p',b.id,'hint'));
 if(b.dp){
 const image=E('img','','paymentProof');image.hidden=true;image.alt='Bukti DP '+b.name;
 item.append(button('Lihat bukti DP',async()=>{
 try{image.src=(await api('dpProof',{id:b.id})).proof;image.hidden=false;}catch(e){item.append(E('p',e.message,'error'));}
 }),image);
 }
 if(b.dp?.status==='PENDING'){
 const note=field(item,'note','Catatan verifikasi','text','',false);note.maxLength=300;
 const actions=E('div','','actions');
 for(const [label,status]of [['Terima DP & Konfirmasi Booking','APPROVED'],['Tolak DP','REJECTED']]){
 actions.append(button(label,async()=>{
 if(status==='REJECTED'&&!note.value.trim()){item.append(E('p','Isi alasan penolakan.','error'));return;}
 if(!confirm(status==='APPROVED'?'Dana DP sudah diterima? Booking akan dikonfirmasi dan DP dicatat ke pemasukan.':'Tolak bukti DP?'))return;
 actions.querySelectorAll('button').forEach(x=>x.disabled=true);
 try{await api('dpReview',{id:b.id,dpId:b.dp.id,status,note:note.value});if(view===paymentView)await paymentManager();}
 catch(e){item.append(E('p',e.message,'error'));actions.querySelectorAll('button').forEach(x=>x.disabled=false);}
 }));
 }item.append(actions);
 }
 const bookingActions=E('div','','actions');
 const bookingOptions=b.status==='PENDING'?[['Tolak Booking','REJECTED']]:[];
 if(['PENDING','CONFIRMED'].includes(b.status))bookingOptions.push(['Batalkan Booking','CANCELLED']);
 bookingOptions.forEach(([label,status])=>bookingActions.append(button(label,async()=>{
 const message=b.paid>0&&status==='CANCELLED'?
 'Batalkan booking? Penerimaan yang sudah tercatat tetap ada. Penyelesaian pengembalian dana dilakukan dengan penyewa.':
 label+' ini?';
 if(!confirm(message))return;
 const note=prompt('Catatan untuk penyewa (opsional):','');
 if(note===null)return;
 bookingActions.querySelectorAll('button').forEach(x=>x.disabled=true);
 try{await api('review',{id:b.id,status,note});if(view===paymentView)await paymentManager();await loadSlots();}
 catch(e){item.append(E('p',e.message,'error'));bookingActions.querySelectorAll('button').forEach(x=>x.disabled=false);}
 })));
 item.append(bookingActions);
 if(['PENDING','CONFIRMED'].includes(b.status)&&b.remaining>0&&b.dp?.status!=='PENDING')item.append(button('Konfirmasi Lunas · '+money(b.remaining),()=>paidForm(b)));
 list.append(item);
 });
 if(!list.children.length)list.append(E('p','Tidak ada booking sesuai pencarian.'));
 }query.oninput=draw;draw();
 }catch(e){if(view===paymentView)body.append(E('p',e.message,'error'));}
}
function paidForm(b){
 const view=++paymentView,body=modal('Konfirmasi Lunas');
 body.append(E('h3',b.name),E('p',b.courtName+' · '+b.date),E('strong','Dana yang diterima sekarang · '+money(b.remaining)));
 const form=E('form'),date=field(form,'date','Tanggal menerima pelunasan','date',today());date.max=today();
 const method=field(form,'method','Metode pembayaran','select');['Tunai','Transfer','QRIS'].forEach(v=>method.append(new Option(v,v)));
 const note=field(form,'note','Catatan (opsional)','text','',false);note.maxLength=300;
 const error=E('p','','error'),submit=E('button','Dana Diterima — Konfirmasi Lunas');
 form.append(error,submit);body.append(form);let sending=false;
 form.onsubmit=async event=>{
 event.preventDefault();if(sending)return;
 if(!confirm('Catat penerimaan '+money(b.remaining)+' dan tandai booking lunas?'))return;
 sending=true;submit.disabled=true;
 try{await api('markPaid',{id:b.id,expectedRemaining:b.remaining,date:date.value,method:method.value,note:note.value});if(view===paymentView)await paymentManager();}
 catch(e){error.textContent=e.message;}finally{sending=false;submit.disabled=false;}
 };
}
async function incomeManager(){
 if(!token){await admin();return;}
 const view=++paymentView,body=modal('Pemasukan Pengelola');
 try{
 const records=await api('income');if(view!==paymentView||!$('modal').open)return;
 const filters=E('div','','two'),from=field(filters,'from','Dari tanggal','date',today().slice(0,7)+'-01',false),
 to=field(filters,'to','Sampai tanggal','date',today(),false),query=field(filters,'search','Cari pemesan / lapangan / kode','search','',false);
 body.append(filters);const total=E('div','','paymentSummary'),wrap=E('div','','incomeWrap');body.append(total,wrap);
 let visible=[];
 function render(){
 wrap.replaceChildren();total.replaceChildren();
 if(from.value&&to.value&&from.value>to.value){total.append(E('p','Tanggal awal melewati tanggal akhir.','error'));visible=[];return;}
 visible=records.filter(r=>(!from.value||r.date>=from.value)&&(!to.value||r.date<=to.value)&&[r.name,r.courtName,r.bookingId].join(' ').toLowerCase().includes(query.value.toLowerCase()));
 total.append(E('strong','Total penerimaan · '+money(visible.reduce((n,r)=>n+r.amount,0))),E('p',visible.length+' penerimaan'));
 const table=E('table'),head=E('tr');['Tanggal','Pemesan','Lapangan','Jenis','Metode','Nominal','Kode booking'].forEach(v=>head.append(E('th',v)));table.append(head);
 visible.forEach(r=>{const tr=E('tr');[r.date,r.name,r.courtName,r.kind,r.method,money(r.amount),r.bookingId].forEach(v=>tr.append(E('td',v)));table.append(tr);});wrap.append(table);
 }
 [from,to,query].forEach(x=>x.oninput=render);
 body.append(button('Unduh CSV',()=>{
 const escape=v=>{let s=String(v??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const rows=[['Tanggal','Pemesan','Lapangan','Jenis','Metode','Nominal','Kode booking'],...visible.map(r=>[r.date,r.name,r.courtName,r.kind,r.method,r.amount,r.bookingId])];
 const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=E('a');a.href=url;a.download='Pemasukan-'+today()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }),button('Kembali',paymentManager));render();
 }catch(e){if(view===paymentView)body.append(E('p',e.message,'error'));}
}
const historyNav=button('Riwayat & Notifikasi',openHistory),paymentNav=button('Pembayaran & Lunas',paymentManager);
document.querySelector('nav .actions').prepend(historyNav);
document.querySelector('nav .actions').append(paymentNav);paymentNav.hidden=!token;
$('modal').addEventListener('close',()=>paymentView++);
notificationBadge();refreshHistory().catch(()=>{});
setInterval(()=>{paymentNav.hidden=!token;},1000);
setInterval(async()=>{
 if(document.hidden||historyLoading||!savedBookings.length)return;
 historyLoading=true;try{await refreshHistory();}catch{}finally{historyLoading=false;}
},60000);
