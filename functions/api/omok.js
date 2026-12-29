// 오목 온라인 매칭·실시간 랭킹 (Cloudflare KV COUNTER 무료 범위 재사용)
// POST /api/omok {a, me, token, ...}  상태 조회(state)는 읽기만 해 KV 쓰기를 아낀다.
const json=(o,s=200)=>Response.json(o,{status:s,headers:{"cache-control":"no-store","access-control-allow-origin":"*"}});
export async function onRequestOptions(){return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400"}})}
const KEY="omok:db", N=19, DIRS=[[1,0],[0,1],[1,1],[1,-1]], LVR=[650,800,900,1000,1050,1175,1325,1475];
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
  // Cloudflare Workers는 PBKDF2 100,000회 초과 시 예외를 던진다. 올리지 말 것.
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:enc.encode(salt),iterations:100000},k,256);
  return[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
// 로그인 토큰은 KV에 저장하지 않고 서명해서 발급한다. KV는 쓴 직후 옛 값을 읽을 수 있어
// (최종 일관성) 세션을 KV에 저장하면 로그인 직후 조회가 세션을 못 찾아 로그아웃됐다.
async function signToken(me,u){
  const exp=Date.now()+7*864e5, enc=new TextEncoder();
  const k=await crypto.subtle.importKey("raw",enc.encode(u.hash),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",k,enc.encode(me+"."+exp));
  return "v2."+exp+"."+[...new Uint8Array(sig)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function validToken(d,me,token){
  if(d.sessions[token]===me)return true; // 예전 방식 토큰 호환
  const u=d.users[me], m=/^v2\.(\d+)\.([0-9a-f]{64})$/.exec(String(token||""));
  if(!u||!m||Number(m[1])<Date.now())return false;
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey("raw",enc.encode(u.hash),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const sig=new Uint8Array(m[2].match(/../g).map(x=>parseInt(x,16)));
  return crypto.subtle.verify("HMAC",k,sig,enc.encode(me+"."+m[1]));
}
const boardOf=m=>{const b=Array(N*N).fill(0);m.forEach((i,k)=>b[i]=k%2+1);return b};
const at=(b,x,y)=>x<0||y<0||x>=N||y>=N?-1:b[y*N+x];
function winLine(b,i){
  const x=i%N,y=i/N|0,c=b[i];
  for(const[dx,dy]of DIRS){
    const cells=[i];
    for(const s of[1,-1])for(let k=1;at(b,x+dx*k*s,y+dy*k*s)===c;k++)cells.push((y+dy*k*s)*N+x+dx*k*s);
    if(cells.length>=5)return cells;
  }
}
function finish(d,g,w,line){
  if(g.over)return;
  g.over=1;g.w=w;g.line=line||[];
  const old=g.p.map(id=>d.users[id]?d.users[id].r:LVR[g.lv]);
  g.p.forEach((id,k)=>{
    const u=d.users[id];if(!u)return;
    const s=w<0?.5:w===k?1:0;
    u.r=Math.round(u.r+32*(s-1/(1+10**((old[1-k]-old[k])/400))));
    u[s===1?"w":s===0?"l":"d"]++;
  });
}
function place(d,g,i){
  if(g.over||g.m.includes(i))return false;
  g.m.push(i);
  const line=winLine(boardOf(g.m),i);
  if(line)finish(d,g,(g.m.length-1)%2,line);
  else if(g.m.length===N*N)finish(d,g,-1);
  return true;
}
function newGame(d,a,b,lv){
  for(const[k,g]of Object.entries(d.games))if(Date.now()-g.t>864e5&&g.over)delete d.games[k];
  const id="g"+Date.now()+Math.random().toString(36).slice(2,7);
  const p=Math.random()<.5?[a,b]:[b,a];
  d.games[id]={id,p,m:[],over:0,t:Date.now(),seen:{[a]:Date.now(),[b]:Date.now()}};
  if(lv!==undefined)d.games[id].lv=lv;
  return id;
}
const myGame=(d,me)=>Object.values(d.games).find(g=>!g.over&&g.p.includes(me));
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
      if(q.a==="join")await save(env,d,raw); // 로그인은 KV에 쓰지 않아 전파 지연에 걸리지 않는다
      return json({...view(d,me),token});
    }
    if(!me||!d.users[me]||!await validToken(d,me,q.token))return json({ok:false,error:"로그인이 필요합니다",auth:true},401);
    let dirty=false, gid=null, extra={};
    const cleanQ=()=>{const now=Date.now();for(const[id,t]of Object.entries(d.q))if(now-t>12000)delete d.q[id]}; // 탭을 닫은 유령 대기자와 매칭되지 않게
    if(q.a==="state"){
      // 읽기 전용
    }else if(q.a==="match"||q.a==="tickQueue"){
      cleanQ();
      const g=myGame(d,me);
      if(g){if(d.q[me]){delete d.q[me];dirty=true}gid=g.id}
      else{
        const other=Object.keys(d.q).find(id=>id!==me&&d.users[id]&&Date.now()-d.q[id]<12000);
        if(other){delete d.q[other];delete d.q[me];gid=newGame(d,me,other);dirty=true}
        else if(q.a==="match"){d.q[me]=Date.now();dirty=true}
        else if(Date.now()-Number(q.queued||0)>=Number(q.wait||15000)){
          const roll=Math.random()*100; // 약한 등급부터 달인까지, 극단은 드물게
          if(d.q[me]){delete d.q[me];dirty=true}extra={bot:true,lv:roll<10?0:roll<25?1:roll<42?2:roll<57?3:roll<72?4:roll<86?5:roll<95?6:7}; // 종파고 대국은 클라이언트 진행, 결과만 1회 기록
        }else if(!d.q[me]||Date.now()-d.q[me]>4000){d.q[me]=Date.now();dirty=true} // 대기 중 생존 신호
      }
    }else if(q.a==="heartbeat"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.lv===undefined&&g.p.includes(me)){
        const k=g.p.indexOf(me), opp=g.p[1-k];
        if(Date.now()-(g.seen[opp]||g.t)>60000){finish(d,g,k);dirty=true}
        else if(Date.now()-(g.seen[me]||0)>25000){g.seen[me]=Date.now();dirty=true}
      }
    }else if(q.a==="place"||q.a==="botPlace"){
      const g=d.games[q.gid];
      if(g&&!g.over){
        const turn=g.p[g.m.length%2];
        const ok=q.a==="place"?turn===me:(g.lv!==undefined&&turn==="종파고"&&g.m.length===q.n);
        if(ok&&Number.isInteger(q.i)&&q.i>=0&&q.i<N*N)dirty=place(d,g,q.i);
      }
    }else if(q.a==="resign"){
      const g=d.games[q.gid];
      if(g&&g.p.includes(me)){finish(d,g,1-g.p.indexOf(me));dirty=true}
    }else if(q.a==="undo"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.lv!==undefined&&g.p.includes(me)){
        const k=g.p.indexOf(me);let n=g.m.length-1;
        while(n>=0&&n%2!==k)n--;
        if(n>=0){g.m.length=n;dirty=true}
      }
    }else if(q.a==="abandon"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.p.includes(me)){
        if(g.lv!==undefined)delete d.games[q.gid]; // 종파고 대국은 기록 없이 버린다
        else finish(d,g,1-g.p.indexOf(me)); // 온라인 대국은 상대 승리 기록
        dirty=true;
      }
    }else if(q.a==="botResult"){
      const gid2=String(q.gid||"").slice(0,40);let g=d.games[gid2];
      if(!(g&&g.over)&&gid2&&Array.isArray(q.m)&&q.m.length<=361){
        const lv=Math.max(0,Math.min(7,Number(q.lv)||0)), you=q.you===1?1:0;
        const p=you?["종파고",me]:[me,"종파고"];
        g={id:gid2,p,m:[],over:0,t:Date.now(),lv,seen:{}};
        let ok=true;
        for(const i of q.m){if(!Number.isInteger(i)||i<0||i>=N*N||g.m.includes(i)||g.over){ok=false;break}place(d,g,i)}
        if(ok&&!g.over&&q.why==="기권")finish(d,g,1-you);
        if(ok&&g.over){d.games[gid2]=g;dirty=true}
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
