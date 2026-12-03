const B=process.env.B||'http://localhost:3000';
const post=async(p,b)=>{const r=await fetch(B+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return [r.status,await r.json()]};
async function snap(q){const ac=new AbortController();const r=await fetch(B+q,{signal:ac.signal});if(r.status!==200){return {status:r.status,body:await r.text()}}const rd=r.body.getReader();let s='';while(!s.includes('\n\ndata')&&!/data: .*\n\n/.test(s)){const {value}=await rd.read();s+=new TextDecoder().decode(value)}ac.abort();return JSON.parse(s.match(/data: (.*)\n\n/)[1])}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const [,ev]=await post('/api/events',{name:'Test',presDuration:10,scoreDuration:10,criteria:[{name:'A',max:10,weight:1},{name:'B',max:5,weight:2}],presentations:[{name:'P1',team:'T1'},{name:'P2'}]});
const {id,adminKey:k}=ev;console.log('event',id);
const [s1,j1]=await post(`/api/e/${id}/join`,{name:'Ayşe'});const [,j2]=await post(`/api/e/${id}/join`,{name:'Mehmet'});console.log('join',s1,!!j1.token);
let jv=await snap(`/api/e/${id}/stream?role=juror&t=${j1.token}`);console.log('juror view',jv.status||'', jv.phase,jv.canScore);
console.log('bad juror',(await snap(`/api/e/${id}/stream?role=juror&t=xx`)).status);
console.log('bad host',(await snap(`/api/e/${id}/stream?role=host&k=xx`)).status);
console.log('start',await post(`/api/e/${id}/admin`,{k,action:'start_pres'}));
const A=jv.criteria[0].id,Bc=jv.criteria[1].id,P1=jv.current;
console.log('score during sunum',await post(`/api/e/${id}/score`,{t:j1.token,presId:P1,c:{[A]:8,[Bc]:4}}));
await post(`/api/e/${id}/admin`,{k,action:'add',sec:-8});
await sleep(2600);
jv=await snap(`/api/e/${id}/stream?role=juror&t=${j1.token}`);console.log('after pres end',jv.phase,jv.canScore,Math.round(jv.timer.left/1000));
console.log('bad value',await post(`/api/e/${id}/score`,{t:j1.token,presId:P1,c:{[A]:11,[Bc]:4}}));
console.log('score1',await post(`/api/e/${id}/score`,{t:j1.token,presId:P1,c:{[A]:8,[Bc]:4},note:'iyi'}));
console.log('score2',await post(`/api/e/${id}/score`,{t:j2.token,presId:P1,c:{[A]:6,[Bc]:3}}));
await post(`/api/e/${id}/admin`,{k,action:'pause'});
let hv=await snap(`/api/e/${id}/stream?role=host&k=${k}`);console.log('paused',hv.timer.running,hv.submitted,'/',hv.jurorCount, JSON.stringify(hv.results.list[0].crit), hv.results.list[0].avg, hv.results.maxTotal, hv.results.list[0].rank);
let dv=await snap(`/api/e/${id}/stream?role=display`);console.log('display hidden results',dv.results===undefined);
await post(`/api/e/${id}/admin`,{k,action:'resume'});await post(`/api/e/${id}/admin`,{k,action:'add',sec:-9});await sleep(1800);
hv=await snap(`/api/e/${id}/stream?role=host&k=${k}`);console.log('auto close',hv.phase,hv.timer);
console.log('late score',await post(`/api/e/${id}/score`,{t:j1.token,presId:P1,c:{[A]:1,[Bc]:1}}));
await post(`/api/e/${id}/admin`,{k,action:'reveal',on:true});dv=await snap(`/api/e/${id}/stream?role=display`);console.log('display revealed',dv.results.list[0]);
console.log('next',await post(`/api/e/${id}/admin`,{k,action:'next'}));console.log('next end',await post(`/api/e/${id}/admin`,{k,action:'next'}));
// config edit keeps ids
await post(`/api/e/${id}/admin`,{k,action:'config',config:{name:'Test 2',presDuration:60,scoreDuration:30,criteria:[{id:A,name:'A',max:10,weight:1},{name:'B',max:5,weight:2},{name:'C',max:3,weight:1}],presentations:[{name:'P1'},{name:'P2'},{name:'P3'}]}});
hv=await snap(`/api/e/${id}/stream?role=host&k=${k}`);console.log('config',hv.name,hv.criteria.map(c=>c.id===A||c.id===Bc),hv.presentations[0].id===P1,hv.results.list[0].avg);
await post(`/api/e/${id}/admin`,{k,action:'remove_juror',jid:hv.jurors[1].jid});
jv=await snap(`/api/e/${id}/stream?role=juror&t=${j2.token}`);console.log('kicked',jv.status);
const csv=await (await fetch(`${B}/api/e/${id}/csv?k=${k}`)).text();console.log(csv);
for(const p of ['/','/h/'+id,'/j/'+id,'/s/'+id,'/style.css','/common.js','/favicon.svg','/server.js','/..%2fserver.js','/health']){const r=await fetch(B+p);console.log(p,r.status,r.headers.get('content-type'))}
process.exit(0)
