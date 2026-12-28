// 로드뷰 위치찾기 실시간 서버 (KV COUNTER 재사용, 스프레드시트 Apps Script와 같은 프로토콜)
// POST /api/roadview {a,code,...}  GET /api/roadview?code=..&format=csv -> 기록 CSV(스프레드시트로 열기)
const json=(o,s=200)=>Response.json(o,{status:s,headers:{"cache-control":"no-store","access-control-allow-origin":"*"}});
export async function onRequestOptions(){return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400"}})}
const key=c=>"roadview:"+c, rkey=c=>"roadview:rec:"+c;
const end=(s,t)=>s.start+(s.limit+(t.use.t?30:0))*1000;
function due(s){if(s.phase!=='play')return false;const j=s.teams.filter(t=>t.token);return j.length>0&&j.every(t=>t.sub||(s.limit&&Date.now()>end(s,t)+5000))}
function km(a,b){const r=Math.PI/180,x=Math.sin((b.lat-a.lat)*r/2),y=Math.sin((b.lng-a.lng)*r/2);return 12742*Math.asin(Math.sqrt(x*x+Math.cos(a.lat*r)*Math.cos(b.lat*r)*y*y))}
async function reveal(env,s){
  s.phase='reveal';const recs=[];
  s.teams.forEach(t=>{t.prev=t.total;t.km=null;t.score=0;
    if(t.sub){t.km=km(s.place,t.sub);t.score=Math.round(5000*Math.exp(-t.km/(s.place.k||100)))*(t.use.d?2:1)}
    t.total+=t.score;
    recs.push([new Date().toISOString(),s.code,s.round,s.place.name,t.name,t.km===null?'미제출':t.km.toFixed(1),t.score,t.total,Object.keys(t.use).map(k=>({h:'힌트',t:'시간추가',d:'2배'}[k])).join(',')]);});
  try{const old=JSON.parse(await env.COUNTER.get(rkey(s.code))||'[]');await env.COUNTER.put(rkey(s.code),JSON.stringify(old.concat(recs)),{expirationTtl:86400*30})}catch(e){}
}
function view(s,q){
  const boss=q.key===s.key,open=s.phase==='reveal'||s.phase==='end';
  const teams=s.teams.map((t,i)=>{const me=q.token&&t.token===q.token;
    return{i,name:t.name,joined:!!t.token,me:!!me,done:!!t.sub,total:t.total,prev:t.prev,inv:me?t.inv:null,use:me||open?t.use:{},sub:me||open?t.sub:null,km:open?t.km:null,score:open?t.score:null,extra:me&&t.use.t?30:0}});
  let p=null;
  if(s.place){p={id:s.place.id,lat:s.place.lat,lng:s.place.lng};
    const hint=teams.some(t=>t.me&&t.use.h);
    if(open){p.name=s.place.name;p.country=s.place.country;p.desc=s.place.desc}
    if(open||teams.some(t=>t.me&&t.use.h>1))p.more=s.place.more;
    if(open||hint){p.region=s.place.region;p.type=s.place.type}}
  return{ok:true,scope:s.scope,phase:s.phase,round:s.round,rounds:s.rounds,limit:s.limit,start:s.start,now:Date.now(),used:boss?s.used:null,place:p,teams};
}
export async function onRequestGet({env,request}){
  const u=new URL(request.url),code=u.searchParams.get('code')||'';
  if(u.searchParams.get('format')==='csv'&&env.COUNTER){
    const rows=JSON.parse(await env.COUNTER.get(rkey(code))||'[]');
    const head=['시각','수업코드','라운드','장소','모둠','거리km','점수','누적','아이템'];
    const csv='\ufeff'+[head,...rows].map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');
    return new Response(csv,{headers:{"content-type":"text/csv;charset=utf-8","content-disposition":"attachment; filename=roadview.csv","access-control-allow-origin":"*"}});
  }
  return json({ok:true,msg:'서버 작동 중'});
}
export async function onRequestPost({env,request}){
  if(!env.COUNTER)return json({ok:false,error:'서버 저장소가 연결되지 않았습니다'},503);
  try{
    const q=await request.json(),code=String(q.code||'').slice(0,60);
    if(!code)throw Error('수업 코드가 없습니다');
    let raw=await env.COUNTER.get(key(code));
    let s=raw?JSON.parse(raw):null;
    if(q.a==='state'&&s&&!due(s))return json(view(s,q));
    if(q.a==='create'){
      if(s&&s.key!==q.key)throw Error('이미 쓴 수업 코드입니다. 다른 코드를 입력하세요');
      s={code,key:q.key,rounds:q.rounds,limit:q.limit,scope:q.scope,round:0,phase:'lobby',used:[],place:null,start:0,
        items:q.items,teams:q.names.map(n=>({name:String(n),token:'',total:0,inv:{h:q.items[0],t:q.items[1],d:q.items[2]},use:{},sub:null,prev:0}))};
      await env.COUNTER.put(key(code),JSON.stringify(s),{expirationTtl:86400*7});
      return json(view(s,q));
    }
    if(!s)throw Error('방이 없습니다');
    const T=s.teams[q.team],boss=q.key===s.key;
    if(q.a==='join'){
      if(!T)throw Error('모둠이 없습니다');
      if(T.token&&T.token!==q.token)throw Error('이미 입장한 모둠입니다');
      if(s.teams.some((t,i)=>i!==q.team&&t.token===q.token))throw Error('이 기기는 다른 모둠으로 입장했습니다');
      T.token=q.token;
    }else if(q.a==='item'||q.a==='submit'){
      if(!T||T.token!==q.token)throw Error('입장 정보가 초기화되었습니다');
      if(s.phase!=='play'||q.round!==s.round||T.sub)throw Error('지금은 할 수 없습니다');
      if(s.limit&&Date.now()>end(s,T)+5000)throw Error('제한 시간이 끝났습니다');
      if(q.a==='item'){
        if(!T.inv[q.item]||(T.use[q.item]||0)>=(q.item==='h'?2:1)||(q.item==='t'&&!s.limit))throw Error('사용할 수 없는 아이템입니다');
        T.inv[q.item]--;T.use[q.item]=(T.use[q.item]||0)+1;
      }else T.sub={lat:Number(q.lat),lng:Number(q.lng)};
    }else if(q.a!=='state'){
      if(!boss)throw Error('선생님만 할 수 있습니다');
      if(q.a==='start'){
        const change=s.phase==='play';
        if(change&&s.teams.some(t=>t.sub))throw Error('제출 후에는 장소를 바꿀 수 없습니다');
        if(!change){if(s.phase==='end'||s.round>=s.rounds)throw Error('게임이 끝났습니다');s.round++}
        s.phase='play';s.place=q.place;s.used.push(q.place.id);s.start=Date.now();
        s.teams.forEach(t=>{t.sub=null;if(!change)t.use={}});
      }
      if(q.a==='reveal'&&s.phase==='play')await reveal(env,s);
      if(q.a==='end'){if(s.phase==='play')await reveal(env,s);s.phase='end'}
      if(q.a==='reset'&&s.teams[q.team])s.teams[q.team].token='';
      if(q.a==='clear'){
        await env.COUNTER.delete(rkey(code));
        s.round=0;s.phase='lobby';s.used=[];s.place=null;s.start=0;
        s.teams.forEach(t=>{t.total=0;t.prev=0;t.score=0;t.km=null;t.sub=null;t.use={};
          if(s.items)t.inv={h:s.items[0],t:s.items[1],d:s.items[2]};});
      }
    }
    if(due(s))await reveal(env,s);
    await env.COUNTER.put(key(code),JSON.stringify(s),{expirationTtl:86400*7});
    return json(view(s,q));
  }catch(err){return json({ok:false,error:err.message})}
}
