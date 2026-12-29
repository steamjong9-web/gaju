// 체스 온라인 매칭·실시간 랭킹 (Cloudflare KV COUNTER 무료 범위 재사용, 오목과 전적 분리)
// POST /api/chess {a, me, token, ...}  상태 조회(state)는 읽기만 해 KV 쓰기를 아낀다.
// 수는 서버에서도 체스 규칙으로 검증한다. p[0]=백, p[1]=흑, m=[{f,t,pr}] (0=a8 … 63=h1)
const json=(o,s=200)=>Response.json(o,{status:s,headers:{"cache-control":"no-store","access-control-allow-origin":"*"}});
export async function onRequestOptions(){return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400"}})}
const KEY="chess:db", LVR=[600,800,950,1100,1150,1350,1600,1900]; // 새내기~달인 기준 점수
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
// 로그인 토큰은 KV에 저장하지 않고 서명해서 발급한다(KV 최종 일관성으로 인한 로그인 풀림 방지).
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
/* ===== 체스 규칙 (클라이언트와 동일) ===== */
const color=p=>p?(p<'a'?'w':'b'):'',other=c=>c==='w'?'b':'w';
const N8=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]],DI=[[1,1],[1,-1],[-1,1],[-1,-1]],OR=[[1,0],[-1,0],[0,1],[0,-1]],ALL=DI.concat(OR);
const at=(r,c)=>r>=0&&r<8&&c>=0&&c<8?r*8+c:-1;
function attacked(b,s,by){const r=s>>3,c=s&7,is=(q,t)=>q>=0&&b[q]&&color(b[q])===by&&t.includes(b[q].toUpperCase());
 const pr=by==='w'?r+1:r-1;
 if(is(at(pr,c-1),'P')||is(at(pr,c+1),'P'))return true;
 if(N8.some(([y,x])=>is(at(r+y,c+x),'N'))||ALL.some(([y,x])=>is(at(r+y,c+x),'K')))return true;
 const ray=(D,t)=>D.some(([y,x])=>{for(let i=1;;i++){const q=at(r+y*i,c+x*i);if(q<0)return false;if(b[q])return is(q,t)}});
 return ray(DI,'BQ')||ray(OR,'RQ')}
const inCheck=(s,t=s.t)=>attacked(s.b,s.b.indexOf(t==='w'?'K':'k'),other(t));
function pseudo(S){const{b,t}=S,out=[];
 for(let f=0;f<64;f++){const p=b[f];if(color(p)!==t)continue;const r=f>>3,c=f&7,P=p.toUpperCase(),add=(to,x)=>out.push({f,t:to,...x});
  if(P==='P'){const d=t==='w'?-1:1,pa=(to,x)=>{if(to<8||to>55)for(const pr of'QRBN')add(to,{...x,pr});else add(to,x)};
   let q=at(r+d,c);if(q>=0&&!b[q]){pa(q);if(r===(t==='w'?6:1)&&!b[q+d*8])add(q+d*8,{dbl:q})}
   for(const x of[-1,1]){q=at(r+d,c+x);if(q<0)continue;if(b[q]&&color(b[q])!==t)pa(q);else if(q===S.ep)add(q,{ep:q-d*8})}
  }else{const D=P==='N'?N8:P==='B'?DI:P==='R'?OR:ALL,slide='BRQ'.includes(P);
   for(const[y,x]of D)for(let i=1;i<8;i++){const q=at(r+y*i,c+x*i);if(q<0||color(b[q])===t)break;add(q);if(b[q]||!slide)break}
   if(P==='K'&&f===(t==='w'?60:4)&&!inCheck(S)){const o=other(t),R=t==='w'?'R':'r';
    if(S.c.includes(t==='w'?'K':'k')&&b[f+3]===R&&!b[f+1]&&!b[f+2]&&!attacked(b,f+1,o))add(f+2,{rf:f+3,rt:f+1});
    if(S.c.includes(t==='w'?'Q':'q')&&b[f-4]===R&&!b[f-1]&&!b[f-2]&&!b[f-3]&&!attacked(b,f-1,o))add(f-2,{rf:f-4,rt:f-1})}}}
 return out}
function apply(S,m){const b=S.b.slice(),p=b[m.f],cap=m.ep!=null?b[m.ep]:b[m.t];
 b[m.t]=m.pr?(S.t==='w'?m.pr:m.pr.toLowerCase()):p;b[m.f]='';if(m.ep!=null)b[m.ep]='';if(m.rf!=null){b[m.rt]=b[m.rf];b[m.rf]=''}
 let c=S.c;const lose={60:'KQ',4:'kq',63:'K',56:'Q',7:'k',0:'q'};for(const s of[m.f,m.t])for(const x of lose[s]||'')c=c.replace(x,'');
 return{b,t:other(S.t),c,ep:m.dbl??-1,h:cap||p.toUpperCase()==='P'?0:S.h+1}}
const legal=S=>pseudo(S).filter(m=>!inCheck(apply(S,m),S.t));
const key=S=>S.b.map(p=>p||'.').join('')+S.t+S.c+(legal(S).some(m=>m.ep!=null)?S.ep:'');
function dead(b){const x=b.map((p,i)=>[p.toUpperCase(),i]).filter(([p])=>p&&p!=='K');
 return!x.length||(x.length===1&&'BN'.includes(x[0][0]))||x.every(([p,i])=>p==='B'&&((i>>3)+i)%2===((x[0][1]>>3)+x[0][1])%2)}
const START=()=>({b:[...'rnbqkbnrpppppppp',...Array(32).fill(''),...'PPPPPPPPRNBQKBNR'],t:'w',c:'KQkq',ep:-1,h:0});
function replay(moves){let S=START();const seen={};seen[key(S)]=1;
 for(const mv of moves){const m=legal(S).find(x=>x.f===mv.f&&x.t===mv.t&&(x.pr||'')===(mv.pr||''));
  if(!m)return null;S=apply(S,m);const k=key(S);seen[k]=(seen[k]||0)+1}
 return{S,seen}}
function finish(d,g,w,why){
  if(g.over)return;
  g.over=1;g.w=w;g.why=why||'';delete g.draw;
  const old=g.p.map(id=>d.users[id]?d.users[id].r:LVR[g.lv]);
  g.p.forEach((id,k)=>{
    const u=d.users[id];if(!u)return;
    const s=w<0?.5:w===k?1:0;
    u.r=Math.max(0,Math.round(u.r+32*(s-1/(1+10**((old[1-k]-old[k])/400)))));
    u[s===1?"w":s===0?"l":"d"]++;
  });
}
function placeMove(d,g,mv){
  if(g.over)return false;
  const rep=replay(g.m);if(!rep)return false;
  const m=legal(rep.S).find(x=>x.f===mv.f&&x.t===mv.t&&(x.pr||'')===(mv.pr||''));
  if(!m)return false;
  g.m.push({f:m.f,t:m.t,...(m.pr?{pr:m.pr}:{})});
  delete g.draw;
  const S=apply(rep.S,m),k=key(S),seen=(rep.seen[k]||0)+1;
  if(!legal(S).length){if(inCheck(S))finish(d,g,g.m.length%2?0:1,'체크메이트');else finish(d,g,-1,'스테일메이트')}
  else if(seen>=3)finish(d,g,-1,'같은 모양 3번 반복');
  else if(S.h>=100)finish(d,g,-1,'50수 규칙');
  else if(dead(S.b))finish(d,g,-1,'기물 부족');
  return true;
}
function newGame(d,a,b,lv){
  for(const[k,g]of Object.entries(d.games))if(Date.now()-g.t>864e5&&g.over)delete d.games[k];
  const id="g"+Date.now()+Math.random().toString(36).slice(2,7);
  const p=Math.random()<.5?[a,b]:[b,a]; // p[0]=백
  d.games[id]={id,p,m:[],over:0,t:Date.now(),seen:{[a]:Date.now(),[b]:Date.now()}};
  if(lv!==undefined)d.games[id].lv=lv;
  return id;
}
const rollLv=()=>{const r=Math.random()*100;return r<10?0:r<25?1:r<42?2:r<57?3:r<72?4:r<86?5:r<95?6:7}; // 극단 등급은 드물게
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
          if(d.q[me]){delete d.q[me];dirty=true}extra={bot:true,lv:rollLv()}; // 종파고 대국은 클라이언트에서 진행, 결과만 1회 기록
        }else if(!d.q[me]||Date.now()-d.q[me]>4000){d.q[me]=Date.now();dirty=true} // 대기 중 생존 신호
      }
    }else if(q.a==="botGame"){
      const g=myGame(d,me);
      if(g)gid=g.id;
      else extra={bot:true,lv:rollLv()};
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
        if(ok&&Number.isInteger(q.f)&&Number.isInteger(q.t))dirty=placeMove(d,g,{f:q.f,t:q.t,pr:q.pr});
      }
    }else if(q.a==="resign"){
      const g=d.games[q.gid];
      if(g&&g.p.includes(me)){finish(d,g,1-g.p.indexOf(me),'기권');dirty=true}
    }else if(q.a==="drawOffer"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.lv===undefined&&g.p.includes(me)&&g.draw!==me){g.draw=me;dirty=true}
    }else if(q.a==="drawAccept"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.p.includes(me)&&g.draw&&g.draw!==me){finish(d,g,-1,'합의 무승부');dirty=true}
    }else if(q.a==="drawDecline"){
      const g=d.games[q.gid];
      if(g&&g.p.includes(me)&&g.draw&&g.draw!==me){delete g.draw;dirty=true}
    }else if(q.a==="botDraw"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.lv!==undefined&&g.p.includes(me)){finish(d,g,-1,'합의 무승부');dirty=true}
    }else if(q.a==="abandon"){
      const g=d.games[q.gid];
      if(g&&!g.over&&g.p.includes(me)){
        if(g.lv!==undefined)delete d.games[q.gid]; // 종파고 대국은 기록 없이 버린다
        else finish(d,g,1-g.p.indexOf(me),'기권'); // 온라인 대국은 상대 승리 기록
        dirty=true;
      }
    }else if(q.a==="botResult"){
      const gid2=String(q.gid||"").slice(0,40);let g=d.games[gid2];
      if(!(g&&g.over)&&gid2&&Array.isArray(q.m)&&q.m.length<=400){
        const lv=Math.max(0,Math.min(7,Number(q.lv)||0)), you=q.you===1?1:0;
        const p=you?["종파고",me]:[me,"종파고"];
        g={id:gid2,p,m:[],over:0,t:Date.now(),lv,seen:{}};
        let ok=true;
        for(const mv of q.m){if(!mv||!Number.isInteger(mv.f)||!Number.isInteger(mv.t)||g.over||!placeMove(d,g,mv)){ok=false;break}}
        if(ok&&!g.over){
          if(q.why==="기권")finish(d,g,1-you,"기권");
          else if(q.why==="합의 무승부")finish(d,g,-1,"합의 무승부");
        }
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
