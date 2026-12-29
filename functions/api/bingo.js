// 단빙고단빙고 친구 방 모드 (Cloudflare D1 무료 범위, DB 바인딩)
// 누구나 방장이 되어 방을 만들고, 친구들이 코드+닉네임으로 입장한다. 방장도 같이 플레이.
// POST /api/bingo {a, ...}  상태 조회(state)는 읽기만 해 쓰기를 아낀다(자동 뽑기가 due일 때만 예외).
// 방 전체를 한 행(bingo:db)에 저장하므로, 동시 입장이 서로 덮어쓰지 않게
// 읽은 값 그대로일 때만 쓰고 충돌하면 최신 값을 다시 읽어 재처리한다.
const json=(o,s=200)=>Response.json(o,{status:s,headers:{"cache-control":"no-store","access-control-allow-origin":"*"}});
export async function onRequestOptions(){return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400"}})}
const KEY="bingo:db";
const norm=v=>{v=v||{};v.rooms=v.rooms||{};return v};
async function loadRaw(env){
  if(env.DB){const r=await env.DB.prepare("SELECT v FROM store WHERE k=?1").bind(KEY).first();return r?r.v:null}
  return await env.COUNTER.get(KEY);
}
async function load(env){return norm(JSON.parse(await loadRaw(env)||"null"))}
async function save(env,d,raw){
  try{
    if(env.DB){
      const v=JSON.stringify(d);
      const r=raw===null
        ?await env.DB.prepare("INSERT INTO store(k,v) VALUES(?1,?2) ON CONFLICT(k) DO NOTHING").bind(KEY,v).run()
        :await env.DB.prepare("UPDATE store SET v=?2 WHERE k=?1 AND v=?3").bind(KEY,v,raw).run();
      if(!r.meta||r.meta.changes===0){const e=Error("conflict");e.conflict=true;throw e}
    }else await env.COUNTER.put(KEY,JSON.stringify(d));
  }catch(e){if(e.conflict)throw e;throw Error("지금은 저장할 수 없어요. 잠시 뒤 다시 시도해 주세요.")}
}
// 쓰기 작업: 충돌하면 최신 상태로 다시 처리한다(최대 10회).
async function mutate(env,fn){
  for(let i=0;i<10;i++){
    const raw=await loadRaw(env);
    const d=norm(JSON.parse(raw||"null"));
    const out=fn(d);
    if(out&&out.nowrite)return out;
    try{await save(env,d,raw);return out}
    catch(e){if(!e.conflict)throw e;await new Promise(r=>setTimeout(r,30+Math.random()*120))}
  }
  throw Error("친구들이 한꺼번에 들어오고 있어요. 잠시 뒤 다시 눌러 주세요.");
}
const rid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36);
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a}
function makeBoard(pool,size){
  const words=shuffle(pool).slice(0,size*size);
  return words;
}
function linesOf(size,marked){
  const m=new Set(marked),lines=[];
  const chk=cells=>{if(cells.every(i=>m.has(i)))lines.push(cells)};
  for(let r=0;r<size;r++)chk(Array.from({length:size},(_,c)=>r*size+c));
  for(let c=0;c<size;c++)chk(Array.from({length:size},(_,r)=>r*size+c));
  chk(Array.from({length:size},(_,i)=>i*size+i));
  chk(Array.from({length:size},(_,i)=>i*size+(size-1-i)));
  return lines;
}
function cleanup(d){
  const now=Date.now();
  for(const[code,r]of Object.entries(d.rooms))if(now-r.t>864e5)delete d.rooms[code];
}
function roomView(r,me){
  const players=Object.entries(r.players).map(([id,p])=>({nick:p.nick,rank:p.rank||0,lines:p.lines||0,host:id===r.hostId}));
  players.sort((a,b)=>(a.rank||99)-(b.rank||99)||(b.host-a.host));
  const v={ok:true,code:r.code,topic:r.topic,size:r.size,target:r.target,
    phase:r.phase||"playing",auto:r.auto||0,
    drawn:r.drawn,poolLeft:r.pool.length-r.drawn.length,players,
    winners:r.winners,started:r.phase==="playing"};
  if(me&&r.players[me]){
    const p=r.players[me];
    v.me={nick:p.nick,board:p.board,rank:p.rank||0,lines:p.lines||0,host:me===r.hostId};
    if(me===r.hostId)v.tk=r.tk; // 방장이 바뀌어도 새 방장이 이어받을 수 있게
  }
  return v;
}
function drawWord(r){
  const left=r.pool.filter(w=>!r.drawn.includes(w));
  if(!left.length)return null;
  const word=left[Math.random()*left.length|0];
  r.drawn.push(word);r.t=Date.now();r.lastDraw=Date.now();
  return word;
}
export async function onRequestGet({env}){
  if(!env.DB&&!env.COUNTER)return json({ok:false,error:"서버 저장소가 연결되지 않았습니다"},503);
  const d=await load(env);
  return json({ok:true,msg:"서버 작동 중",rooms:Object.keys(d.rooms).length});
}
export async function onRequestPost({env,request}){
  if(!env.DB&&!env.COUNTER)return json({ok:false,error:"서버 저장소가 연결되지 않았습니다"},503);
  let q;
  try{q=await request.json()}catch(e){return json({ok:false,error:"잘못된 요청입니다"})}
  try{
    if(q.a==="state"){
      const d=await load(env),r=d.rooms[String(q.code||"")];
      if(!r)return json({ok:false,error:"방을 찾을 수 없어요. 코드를 확인해 주세요."});
      // 자동 뽑기: 시간이 됐으면 조회 요청이 대신 한 개 뽑는다(조건부 저장이라 중복 없음)
      if(r.phase==="playing"&&r.auto>0&&Date.now()-(r.lastDraw||0)>=r.auto*1000&&r.drawn.length<r.pool.length){
        const out=await mutate(env,dd=>{
          const rr=dd.rooms[String(q.code||"")];
          if(!rr)return{ok:false,error:"방을 찾을 수 없어요. 코드를 확인해 주세요."};
          if(rr.phase==="playing"&&rr.auto>0&&Date.now()-(rr.lastDraw||0)>=rr.auto*1000)drawWord(rr);
          return roomView(rr,q.me);
        });
        return json(out);
      }
      return json(roomView(r,q.me));
    }
    const out=await mutate(env,d=>{
      cleanup(d);
      if(q.a==="create"){
        const pool=[...new Set((Array.isArray(q.pool)?q.pool:[]).map(w=>String(w).trim()).filter(Boolean))];
        const size=[3,4,5].includes(q.size)?q.size:5;
        const target=[1,2,3,5].includes(q.target)?q.target:1;
        const nick=String(q.nick||"").trim().slice(0,10);
        if(!nick)return{ok:false,error:"닉네임을 입력해 주세요."};
        if(pool.length<size*size)return{ok:false,error:"단어가 부족해요."};
        let code;
        do{code=String(1000+Math.random()*9000|0)}while(d.rooms[code]);
        const tk=rid()+rid(),me=rid();
        d.rooms[code]={code,tk,hostId:me,topic:String(q.topic||"빙고").slice(0,30),size,target,pool,
          phase:"waiting",auto:0,lastDraw:0,
          drawn:[],players:{[me]:{nick,board:makeBoard(pool,size),rank:0,lines:0,t:Date.now()}},
          winners:[],t:Date.now()};
        return{...roomView(d.rooms[code],me),meId:me};
      }
      const r=d.rooms[String(q.code||"")];
      if(!r)return{ok:false,error:"방을 찾을 수 없어요. 코드를 확인해 주세요."};
      if(q.a==="join"){
        const nick=String(q.nick||"").trim().slice(0,10);
        if(!nick)return{ok:false,error:"닉네임을 입력해 주세요."};
        if(Object.keys(r.players).length>=200)return{ok:false,error:"방이 가득 찼어요."};
        const me=rid();
        r.players[me]={nick,board:makeBoard(r.pool,r.size),rank:0,lines:0,t:Date.now()};
        r.t=Date.now();
        return{...roomView(r,me),meId:me};
      }
      if(q.a==="leave"){
        if(!r.players[q.me])return{ok:true,nowrite:true};
        const wasHost=q.me===r.hostId;
        delete r.players[q.me];
        if(!Object.keys(r.players).length){delete d.rooms[r.code];return{ok:true,closed:true}}
        if(wasHost){ // 가장 먼저 들어온 친구에게 방장 넘기기
          r.hostId=Object.entries(r.players).sort((a,b)=>a[1].t-b[1].t)[0][0];
          r.tk=rid()+rid();
        }
        r.t=Date.now();
        return{ok:true,left:true};
      }
      if(q.a==="start"||q.a==="draw"||q.a==="reset"||q.a==="close"||q.a==="auto"){
        if(q.tk!==r.tk)return{ok:false,error:"방장만 할 수 있어요."};
        if(q.a==="close"){delete d.rooms[r.code];return{ok:true,closed:true}}
        if(q.a==="auto"){
          r.auto=[0,3,5,10].includes(q.auto)?q.auto:0;
          r.lastDraw=Date.now();r.t=Date.now();
          return roomView(r,q.me);
        }
        if(q.a==="start"){
          if(r.phase==="playing")return{...roomView(r,q.me),nowrite:true};
          r.phase="playing";r.lastDraw=Date.now();r.t=Date.now();
          return roomView(r,q.me);
        }
        if(q.a==="reset"){
          r.drawn=[];r.winners=[];r.phase="waiting";r.lastDraw=0;r.t=Date.now();
          for(const p of Object.values(r.players)){p.board=makeBoard(r.pool,r.size);p.rank=0;p.lines=0}
          return roomView(r,q.me);
        }
        if(r.phase!=="playing")return{ok:false,error:"아직 시작 전이에요. 시작 버튼을 눌러 주세요."};
        const word=drawWord(r);
        if(!word)return{ok:false,error:"뽑을 단어가 다 떨어졌어요!"};
        return{...roomView(r,q.me),word};
      }
      if(q.a==="claim"){
        const p=r.players[q.me];
        if(!p)return{ok:false,error:"먼저 방에 입장해 주세요."};
        if(r.phase!=="playing")return{ok:false,error:"아직 시작 전이에요."};
        if(p.rank)return{...roomView(r,q.me),nowrite:true};
        const drawn=new Set(r.drawn);
        const marked=[...new Set((Array.isArray(q.marked)?q.marked:[]).map(Number))]
          .filter(i=>Number.isInteger(i)&&i>=0&&i<r.size*r.size&&drawn.has(p.board[i]));
        const lines=linesOf(r.size,marked);
        p.lines=lines.length;
        if(lines.length>=r.target){
          p.rank=r.winners.length+1;
          r.winners.push({nick:p.nick,rank:p.rank,lines:lines.length,drawn:r.drawn.length});
        }
        r.t=Date.now();
        return{...roomView(r,q.me),verified:lines.length};
      }
      return{ok:false,error:"알 수 없는 요청입니다"};
    });
    return json(out);
  }catch(e){return json({ok:false,error:e.message||"서버 오류가 났어요."},500)}
}
