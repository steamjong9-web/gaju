// 바둑 온라인 매칭·실시간 랭킹 (Cloudflare KV COUNTER 무료 범위 재사용, 오목·체스와 전적 분리)
// POST /api/baduk {a, me, token, ...}  상태 조회(state)는 읽기만 해 KV 쓰기를 아낀다.
// 수는 서버에서도 바둑 규칙으로 검증한다. p[0]=흑, p[1]=백, m=[착수 위치 또는 -1 패스], sz=9/13/19
const json=(o,s=200)=>Response.json(o,{status:s,headers:{"cache-control":"no-store","access-control-allow-origin":"*"}});
export async function onRequestOptions(){return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400"}})}
const KEY="baduk:db", LVR=[600,800,950,1100,1150,1350,1600,1900];
const norm=v=>{v=v||{};v.users=v.users||{};v.q=v.q||{};v.games=v.games||{};v.sessions=v.sessions||{};return v};
// 저장소는 D1(무료 하루 쓰기 10만 행)을 우선 쓴다. KV는 하루 쓰기 1,000회라 수마다 쓰면 금방 찬다.
async function loadRaw(env){
  if(env.DB){const r=await env.DB.prepare("SELECT v FROM store WHERE k=?1").bind(KEY).first();return r?r.v:null}
  return await env.COUNTER.get(KEY);
}
async function load(env){return norm(JSON.parse(await loadRaw(env)||"null"))}
// 전체 DB를 한 행에 저장하므로, 동시 요청이 서로 덮어쓰지 않게 읽은 값 그대로일 때만 쓰고 충돌하면 다시 처리한다.
async function save(env,d,raw){
  try{
    if(env.DB){
      const v=JSON.stringify(d);
      const r=raw===null
        ?await env.DB.prepare("INSERT INTO store(k,v) VALUES(?1,?2) ON CONFLICT(k) DO NOTHING").bind(KEY,v).run()
        :await env.DB.prepare("UPDATE store SET v=?2 WHERE k=?1 AND v=?3").bind(KEY,v,raw).run();
      if(!r.meta||r.meta.changes===0){const e=Error("conflict");e.conflict=true;throw e}
    }else await env.COUNTER.put(KEY,JSON.stringify(d));
  }catch(e){if(e.conflict)throw e;throw Error("지금은 기록을 저장할 수 없어요. 잠시 뒤 다시 시도해 주세요.")}
}
function view(d,me){
  const users={};for(const[id,u]of Object.entries(d.users))users[id]={r:u.r,w:u.w,l:u.l,d:u.d,nick:u.nick||''};
  const games={};for(const[id,g]of Object.entries(d.games))if(g.p.includes(me))games[id]=g;
  return{ok:true,state:{users,q:d.q,games}};
}
async function hashPw(pw,salt){
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey("raw",enc.encode(pw),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:enc.encode(salt),iterations:100000},k,256);
  return[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function signToken(me,u){
  const exp=Date.now()+7*864e5, enc=new TextEncoder();
  const k=await crypto.subtle.importKey("raw",enc.encode(u.hash),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",k,enc.encode(me+"."+exp));
  return "v2."+exp+"."+[...new Uint8Array(sig)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function validToken(d,me,token){
  if(d.sessions[token]===me)return true;
  const u=d.users[me], m=/^v2\.(\d+)\.([0-9a-f]{64})$/.exec(String(token||""));
  if(!u||!m||Number(m[1])<Date.now())return false;
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey("raw",enc.encode(u.hash),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const sig=new Uint8Array(m[2].match(/../g).map(x=>parseInt(x,16)));
  return crypto.subtle.verify("HMAC",k,sig,enc.encode(me+"."+m[1]));
}

const KOMI=6.5;
const NB=n=>[...Array(n*n)].map((_,p)=>{const x=p%n,y=p/n|0,a=[];if(x)a.push(p-1);if(x<n-1)a.push(p+1);if(y)a.push(p-n);if(y<n-1)a.push(p+n);return a});
function group(b,p,nb){const c=b[p],s=[p],seen=new Set(s),libs=new Set();for(let i=0;i<s.length;i++)for(const q of nb[s[i]]){if(!b[q])libs.add(q);else if(b[q]===c&&!seen.has(q)){seen.add(q);s.push(q)}}return{s,libs}}
function tryMove(b,p,c,ko,nb){
 if(p<0||p>=b.length||b[p]||p===ko)return null;
 const n=b.slice(),cap=[];n[p]=c;
 for(const q of nb[p])if(n[q]===3-c){const g=group(n,q,nb);if(!g.libs.size)for(const s of g.s){n[s]=0;cap.push(s)}}
 const g=group(n,p,nb);if(!g.libs.size)return null;
 return{b:n,cap,g,ko:cap.length===1&&g.s.length===1&&g.libs.size===1?cap[0]:-1};
}
function owners(b,nb){const o=b.slice(),seen=new Set();
 for(let p=0;p<b.length;p++){if(b[p]||seen.has(p))continue;
  const s=[p];let mm=0;seen.add(p);
  for(let i=0;i<s.length;i++)for(const q of nb[s[i]]){if(b[q])mm|=b[q];else if(!seen.has(q)){seen.add(q);s.push(q)}}
  if(mm===1||mm===2)for(const q of s)o[q]=mm;
 }
 return o}
function score(b,nb){const s=[0,0,0];for(const c of owners(b,nb))s[c]++;return[s[1],s[2]]}
function replay(sz,moves){
 const nb=NB(sz);let b=new Array(sz*sz).fill(0),ko=-1,caps=[0,0,0],passes=0,last=-2;
 for(let i=0;i<moves.length;i++){const c=i%2?2:1,p=moves[i];
  if(p===-1){passes++;ko=-1;last=-1;continue}
  const r=tryMove(b,p,c,ko,nb);if(!r)return null;
  b=r.b;ko=r.ko;caps[c]+=r.cap.length;passes=0;last=p;
 }
 return{b,ko,caps,passes,last,nb,turn:moves.length%2?2:1};
}

function finish(d,g,w,why){
  if(g.over)return;
  g.over=1;g.w=w;g.why=why||'';
  const old=g.p.map(id=>d.users[id]?d.users[id].r:LVR[g.lv]);
  g.p.forEach((id,k)=>{
    const u=d.users[id];if(!u)return;
    const s=w===k?1:0;
    u.r=Math.max(0,Math.round(u.r+32*(s-1/(1+10**((old[1-k]-old[k])/400)))));
    u[s===1?"w":"l"]++;
  });
}
function placeMove(d,g,p){
  if(g.over)return false;
  const rep=replay(g.sz,g.m);if(!rep)return false;
  if(p!==-1&&!tryMove(rep.b,p,rep.turn,rep.ko,rep.nb))return false;
  g.m.push(p);
  const after=replay(g.sz,g.m);
  if(after.passes>=2){
    const[bk,wt]=score(after.b,after.nb);
    g.score=[bk,wt];
    finish(d,g,bk>wt+KOMI?0:1,`흑 ${bk}집 : 백 ${wt}+6.5집, ${bk>wt+KOMI?'흑':'백'} ${Math.abs(bk-wt-KOMI)}집 승 (중국식 계가)`);
  }
  return true;
}
function newGame(d,a,b,sz,lv,ps){
  for(const[k,g]of Object.entries(d.games))if(Date.now()-g.t>864e5&&g.over)delete d.games[k];
  const id="g"+Date.now()+Math.random().toString(36).slice(2,7);
  const p=Math.random()<.5?[a,b]:[b,a];
  d.games[id]={id,p,sz,m:[],over:0,t:Date.now(),seen:{[a]:Date.now(),[b]:Date.now()}};
  if(lv!==undefined){d.games[id].lv=lv;d.games[id].ps=ps===undefined?Math.random()*5|0:ps}
  return id;
}
const rollLv=()=>{const r=Math.random()*100;return r<10?0:r<25?1:r<42?2:r<57?3:r<72?4:r<86?5:r<95?6:7};
const myGame=(d,me)=>Object.values(d.games).find(g=>!g.over&&g.p.includes(me));
const validSz=sz=>[9,13,19].includes(sz)?sz:13;
export async function onRequestGet({env}){
  if(!env.DB&&!env.COUNTER)return json({ok:false,error:"서버 저장소가 연결되지 않았습니다"},503);
  const d=await load(env);
  return json({ok:true,msg:"서버 작동 중",users:Object.keys(d.users).length,games:Object.keys(d.games).length});
}
export async function onRequestPost({env,request}){
  if(!env.DB&&!env.COUNTER)return json({ok:false,error:"서버 저장소가 연결되지 않았습니다"},503);
  let q;
  try{q=await request.json()}catch(e){return json({ok:false,error:"잘못된 요청입니다"})}
  for(let attempt=0;;attempt++){
    try{return await handlePost(env,q)}
    catch(err){
      if(err.conflict&&attempt<8)continue;
      return json({ok:false,error:err.conflict?"지금은 기록을 저장할 수 없어요. 잠시 뒤 다시 시도해 주세요.":err.message});
    }
  }
}
async function handlePost(env,q){
    const me=String(q.me||"");
    const raw=await loadRaw(env), d=norm(JSON.parse(raw||"null"));
    if(q.a==="join"||q.a==="login"){
      const pw=String(q.pw||"");
      if(!/^\d{5}$/.test(me))throw Error("학번은 숫자 5자리로 입력하세요.");
      if(pw.length<4)throw Error("비밀번호는 4자 이상 입력하세요.");
      const nick=String(q.nick||"").trim().slice(0,10);
      if(q.a==="join"){
        if(!nick)throw Error("닉네임을 입력하세요.");
        if(d.users[me])throw Error("이미 가입된 학번입니다. 로그인하세요.");
        const salt=[...crypto.getRandomValues(new Uint8Array(16))].join("-");
        d.users[me]={salt,hash:await hashPw(pw,salt),nick,r:1000,w:0,l:0,d:0};
      }else{
        const u=d.users[me];
        if(!u||await hashPw(pw,u.salt)!==u.hash)throw Error("학번 또는 비밀번호가 맞지 않습니다.");
      }
      const token=await signToken(me,d.users[me]);
      if(q.a==="join")await save(env,d,raw);
      return json({...view(d,me),token});
    }
    if(!me||!d.users[me]||!await validToken(d,me,q.token))return json({ok:false,error:"로그인이 필요합니다",auth:true},401);
    let dirty=false, gid=null, extra={};
    const sz=validSz(Number(q.sz));
    const cleanQ=()=>{const now=Date.now();for(const[id,v]of Object.entries(d.q))if(now-(v.t||v)>12000)delete d.q[id]}; // 탭을 닫은 유령 대기자와 매칭되지 않게
    if(q.a==="state"){
    }else if(q.a==="match"||q.a==="tickQueue"){
      cleanQ();
      const g=myGame(d,me);
      if(g){if(d.q[me]){delete d.q[me];dirty=true}gid=g.id}
      else{
        const other=Object.keys(d.q).find(id=>id!==me&&d.users[id]&&Date.now()-(d.q[id].t||0)<12000&&validSz(Number(d.q[id].sz))===sz);
        if(other){delete d.q[other];delete d.q[me];gid=newGame(d,me,other,sz);dirty=true}
        else if(q.a==="match"){d.q[me]={t:Date.now(),sz};dirty=true}
        else if(Date.now()-Number(q.queued||0)>=Number(q.wait||15000)){
          if(d.q[me]){delete d.q[me];dirty=true}extra={bot:true,lv:rollLv(),ps:Math.random()*5|0,sz}; // 종파고 대국은 클라이언트에서 진행, 결과만 1회 기록
        }else if(!d.q[me]||Date.now()-(d.q[me].t||0)>4000){d.q[me]={t:Date.now(),sz};dirty=true} // 대기 중 생존 신호
      }
    }else if(q.a==="botGame"){
      const g=myGame(d,me);
      if(g)gid=g.id;
      else extra={bot:true,lv:rollLv(),ps:Math.random()*5|0,sz};
    }else if(q.a==="heartbeat"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.lv===undefined&&g.p.includes(me)){
        const k=g.p.indexOf(me), opp=g.p[1-k];
        if(Date.now()-(g.seen[opp]||g.t)>60000){finish(d,g,k,'상대 연결 끊김');dirty=true}
        else if(Date.now()-(g.seen[me]||0)>25000){g.seen[me]=Date.now();dirty=true}
      }
    }else if(q.a==="move"||q.a==="botPlace"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.m.length===q.n){
        const turn=g.p[g.m.length%2];
        const ok=q.a==="move"?turn===me:(g.lv!==undefined&&turn==="종파고"&&g.p.includes(me));
        if(ok&&Number.isInteger(q.p))dirty=placeMove(d,g,q.p);
      }
    }else if(q.a==="resign"){
      const g=d.games[q.gid];
      if(g&&g.p.includes(me)){finish(d,g,1-g.p.indexOf(me),'기권');dirty=true}
    }else if(q.a==="abandon"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.p.includes(me)){
        if(g.lv!==undefined)delete d.games[q.gid]; // 종파고 대국은 기록 없이 버린다
        else finish(d,g,1-g.p.indexOf(me),'기권'); // 온라인 대국은 상대 승리 기록
        dirty=true;
      }
    }else if(q.a==="botResult"){
      // 클라이언트에서 진행한 종파고 대국 결과를 1회만 기록한다. 수순은 서버 규칙으로 검증.
      const gid2=String(q.gid||"").slice(0,40);let g=d.games[gid2];
      if(!(g&&g.over)&&gid2&&Array.isArray(q.m)&&q.m.length<=600){
        const lv=Math.max(0,Math.min(7,Number(q.lv)||0)), you=q.you===2?1:0;
        const rep=replay(sz,q.m);
        if(rep){
          let w=null,why=String(q.why||"").slice(0,80);
          if(why==="기권")w=1-you;
          else if(rep.passes>=2){const[bk,wt]=score(rep.b,rep.nb);w=bk>wt+KOMI?0:1;why=`흑 ${bk}집 : 백 ${wt}+6.5집, ${w?'백':'흑'} ${Math.abs(bk-wt-KOMI)}집 승 (중국식 계가)`}
          if(w!==null){
            const p=you?[ "종파고",me]:[me,"종파고"];
            g={id:gid2,p,sz,m:q.m,over:0,t:Date.now(),lv,ps:Math.max(0,Math.min(4,Number(q.ps)||0)),seen:{}};
            d.games[gid2]=g;finish(d,g,w,why);dirty=true;
          }
        }
      }
    }else if(q.a==="cancel"){
      if(d.q[me]){delete d.q[me];dirty=true}
    }else if(q.a==="logout"){
      if(d.q[me]){delete d.q[me];dirty=true}
      if(d.sessions[q.token]){delete d.sessions[q.token];dirty=true}
    }else throw Error("알 수 없는 요청입니다");
    if(dirty)await save(env,d,raw);
    return json({...view(d,me),gid,...extra});
}
