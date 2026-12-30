'use strict';
const $=s=>document.querySelector(s),app=$('#app'),dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const keep=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}};
const D=load('aid2.data',{seen:{},wrong:{},daily:{},streak:{last:'',n:0}});
const PACKS={all:'전체',school:'학교',science:'과학',daily:'일상',food:'음식'};
const MODES={full:'풀코스 50문제',quick:'빠른 수사',daily:'오늘의 사건',retry:'오답 다시 풀기'};
const AI='AI가 쓴 예시',HU='사람이 쓴 예시';
let Q=[],by={},R=null,timer=0,pack='all';

function norm(q,i){
 const sub=String(q.subtype||'').toLowerCase(),type=String(q.type||'').toLowerCase();
 const image=q.image||'',lines=q.lines||q.dialogue||q.messages;
 const p=String(q.pack||q.category||q.theme||'').toLowerCase();
 const pk=/school|학교/.test(p)?'school':/sci|과학/.test(p)?'science':/food|음식/.test(p)?'food':'daily';
 let ai=null;
 for(const v of [q.answer,q.source,q.isAI,q.label]){
  const s=String(v??'').trim();
  if(/^(true|ai)$|AI/i.test(s)){ai=true;break}
  if(/^(false|human|person)$|사람/i.test(s)){ai=false;break}
 }
 const raw=q.hotspots||q.points||[];
 const spots=Array.isArray(raw)?raw:[];
 const t=image?'image':(lines||/dial|chat|대화/.test(type))?'talk':/headline|review|caption/.test(sub)?'new':'text';
 let body=q.prompt||q.text||q.body||q.content||'';
 const talk=Array.isArray(lines)?lines:Array.isArray(body)?body:null;
 if(talk)body=talk.map(m=>typeof m==='string'?m:`${m.speaker||m.name||m.role||''}: ${m.text||m.content||m.message||''}`).join('\n');
 const d=q.difficulty;
 return{id:String(q.id??'q'+i),i,pack:pk,type:t,ai,image,spots,body:String(body),title:q.title||q.headline||({headline:'뉴스 헤드라인',review:'가상 리뷰',caption:'SNS 캡션'}[sub]||''),
  hard:+d>=3||/hard|어려|상/i.test(d),
  clues:[].concat(q.clues||[]).map(c=>typeof c==='string'?c:c.text||c.phrase||c.clue||'').filter(Boolean),
  hints:[].concat(q.hints||[]).map(h=>typeof h==='string'?h:h.text||''),
  note:q.explain||q.explanation||'',practice:!!q.practice,caption:q.label&&!/AI|human|사람/i.test(q.label)?q.label:''};
}
function rng(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);
 return()=>{h=h+0x6D2B79F5|0;let t=Math.imul(h^h>>>15,1|h);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296}}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

function pick(mode,pk,seed,fresh){
 const r=rng(seed);let pool=shuffle(Q,r);
 const rank=q=>(fresh&&D.seen[q.id]?2:0)+(pk!=='all'&&q.pack!==pk?1:0);
 pool.sort((a,b)=>rank(a)-rank(b));
 const used=new Set();
 const take=(n,f,back=f)=>{const out=[];for(const test of[f,back])for(const q of pool)if(out.length<n&&!used.has(q.id)&&test(q)){used.add(q.id);out.push(q)}return out};
 if(mode!=='full')return shuffle(take(mode==='daily'?5:10,()=>true),r);
 const is=t=>q=>q.type===t,text=is('text'),talk=is('talk');
 const hard=take(6,q=>text(q)&&q.hard,text),img=take(8,q=>q.type==='image'&&!q.practice,is('image')),fig=take(4,q=>q.practice,is('image'));
 const s1=[...take(8,q=>text(q)&&!q.hard,text),...take(2,talk)];
 const s2=[...take(6,is('new')),...take(2,text),...take(2,talk)];
 const s3=[...take(8,text),...take(2,talk)];
 const s4=[...hard,...take(2,is('new'),text),...fig.slice(0,2)];
 const s5=[...img,...fig.slice(2)];
 return[s1,s2,s3,s4,s5].flatMap(s=>shuffle(s,r));
}
const limit=(q,i)=>R.mode==='full'?(i<10?30:i<20?50:q.type==='image'?60:q.hard?55:45):q.type==='image'?60:q.type==='new'?50:30;
const today=(off=0)=>new Date(Date.now()+off*864e5).toLocaleDateString('sv-SE');
const streak=()=>D.streak.last>=today(-1)?D.streak.n:0;
const maxScore=n=>[...Array(n)].reduce((s,_,i)=>s+100+bonus(i+1),0);
const bonus=c=>c<3?0:Math.min(30,10+(c-3)*5);
function grade(score,n=R.ids.length){
 const cuts=R&&R.mode==='full'?[.75,.55,.35].map(x=>x*maxScore(n)):R&&R.mode==='quick'?[900,650,400]:[.75,.55,.35].map(x=>x*maxScore(n));
 return['명탐정','추리왕','견습 탐정'][cuts.findIndex(c=>score>=c)]||'새내기 탐정';
}
const title=()=>{const n=Object.keys(D.seen).length;return n>=300?'전설의 탐정':n>=80?'수석 수사관':n>=40?'단서 수집가':n>=10?'현장 요원':'수습생'};

function start(mode,o={}){
 if(!U?.token)return gate();
 const pk=mode==='daily'?'all':o.pack||pack;
 const seed=mode==='daily'?'daily-'+today():o.seed||`${mode}-${pk}-${Math.random().toString(36).slice(2,8)}`;
 const list=o.list||pick(mode,pk,seed,o.fresh);
 if(!list.length)return home();
 const code=mode==='daily'?seed:(o.fresh||o.code)?o.code||`L-${mode}-${list.map(q=>q.i.toString(36)).join('.')}`:seed;
 R={sid:U.sid,mode,pack:pk,code,date:today(),ids:list.map(q=>q.id),i:0,score:0,combo:0,phase:'q',card:0};
 reset();show();
}
function fromCode(c){
 const p=c.split('-');
 if(p[0]==='daily')return c==='daily-'+today()?start('daily'):start('quick',{list:pick('daily','all',c),code:c});
 if(p[0]==='L'&&MODES[p[1]]){const list=[...new Set(String(p[2]).split('.').map(x=>Q[parseInt(x,36)]).filter(Boolean))];return start(p[1],{list,code:c})}
 if((p[0]==='full'||p[0]==='quick')&&PACKS[p[1]])return start(p[0],{pack:p[1],seed:c});
 home();
}
function reset(){const q=by[R.ids[R.i]];R.left=limit(q,R.i);R.hint=0;R.res=null;R.phase='q'}
const save=()=>{if(R)keep('aid2.save',R)};
const mySave=()=>{const s=load('aid2.save',null);return s&&s.sid===U?.sid?s:null};
function stop(){clearInterval(timer)}
function tick(){
 stop();let last=Date.now();
 timer=setInterval(()=>{const now=Date.now();if(!dlg.open){R.left-=(now-last)/1000;const el=$('#time');if(el)el.textContent=Math.max(0,Math.ceil(R.left));if(R.left<=0)answer(false,'시간 초과');else save()}last=now},250);
}
function render(html){app.innerHTML=html;app.focus();window.scrollTo(0,0)}
const btn=(act,label,v='',cls='')=>`<button class="${cls}" data-act="${act}" data-v="${esc(v)}">${label}</button>`;

function home(){
 stop();R=null;if(!U?.token)return gate();const s=mySave(),n=Object.keys(D.seen).filter(id=>by[id]).length,pct=Math.round(n/300*100);
 const pi={all:'🗂',school:'🏫',science:'🔬',daily:'🌆',food:'🍜'};
 const done=today() in D.daily;
 render(`<section class="hero">
  <div class="hero-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6M8 11h6"/></svg></div>
  <h1>AI 탐정단</h1>
  <div class="hero-hook">이 글, AI가 쓴 걸까 사람이 쓴 걸까?</div>
  <p class="hero-honesty">AI가 쓴 글을 100% 가려낼 수는 없어요. 단서를 모아 추리하는 연습, 시작해 볼까요?</p>
 </section>
 ${s?`<button class="btn-resume" data-act="resume">▶ 이어하기 (${MODES[s.mode]} ${s.i+1}/${s.ids.length})</button>`:''}
 <div class="panel">
  <div class="panel-label"><span>사건 파일 팩 고르기</span><span>${Object.keys(PACKS).length}개 분야</span></div>
  <div class="pack-row" role="group" aria-label="팩 선택">${Object.entries(PACKS).map(([k,v])=>`<button data-act="pack" data-v="${k}" aria-pressed="${k===pack}" class="pack-btn ${k===pack?'active':''}">${pi[k]||''} ${v}</button>`).join('')}</div>
 </div>
 <button class="btn-hero" data-act="mode" data-v="full"><span>🕵️ 풀코스 50문제 시작</span><small>50문제 · 5단계 스테이지 · 만점 ${maxScore(50).toLocaleString()}점</small></button>
 <div class="mode-grid">
  <button class="mode-card" data-act="mode" data-v="quick"><strong>⚡ 빠른 수사</strong><span>10문제 · 3~4분</span></button>
  <button class="mode-card ${done?'daily-done':''}" data-act="mode" data-v="daily"><strong>${done?'✅ 오늘 완료':'📅 오늘의 사건'}</strong><span>매일 5문제 · 도장</span></button>
 </div>
 <div class="panel">
  <div class="stat-grid">
   <div class="stat-box"><div class="stat-val amber">${n}<small style="font-size:.75em;color:#94a3b8">/300</small></div><div class="stat-lbl">푼 문제</div></div>
   <div class="stat-box"><div class="stat-val">${title()}</div><div class="stat-lbl">현재 칭호</div></div>
   <div class="stat-box"><div class="stat-val mint">${streak()}일</div><div class="stat-lbl">연속 도전</div></div>
  </div>
  <div class="prog-wrap" aria-label="진행률 ${pct}%"><div class="prog-fill" style="width:${pct}%"></div></div>
 </div>
 <div class="chip-grid">
  <button class="chip-btn" data-act="records">📒 도감·오답 수첩</button>
  <button class="chip-btn" data-act="info">❓ AI 탐지기란?</button>
  <button class="chip-btn" data-act="login">${U?'👤 '+esc(U.nick):'🎓 학번 로그인'}</button>
  <button class="chip-btn" data-act="rank" data-v="full">🏆 교실 랭킹</button>
 </div>`);
}
function marked(q,on){
 if(!on)return esc(q.body);
 const hit=Array(q.body.length).fill(0);
 for(const c of q.clues)for(let at=q.body.indexOf(c);at>=0;at=q.body.indexOf(c,at+c.length))hit.fill(1,at,at+c.length);
 let out='',i=0;
 while(i<hit.length){let j=i;while(j<hit.length&&hit[j]===hit[i])j++;const t=esc(q.body.slice(i,j));out+=hit[i]?`<mark>${t}</mark>`:t;i=j}
 return out;
}
const clicky=q=>q.type==='image'&&q.spots.length&&q.ai!==false;
function show(){
 stop();save();
 if(R.card)return stageCard();
 const q=by[R.ids[R.i]],res=R.res,pct=Math.round((R.i+(res?1:0))/R.ids.length*100);
 const tmap={text:'글 추리',talk:'대화 추리',image:'그림 단서',new:'신유형'};
 const stg=R.mode==='full'?`${Math.floor(R.i/10)+1}단계 · `:'';
 const top=`<header class="hud">
  <div class="hud-left"><span class="hud-mode">${stg}${MODES[R.mode]}</span><span class="hud-qnum">사건 ${R.i+1} / ${R.ids.length}</span></div>
  <div class="hud-stats"><span class="hud-pill">${R.score}점</span>${R.combo>=2?`<span class="hud-pill combo">🔥${R.combo}</span>`:''}${res?'':`<span class="hud-timer" id="time" role="timer" aria-live="off">${Math.ceil(R.left)}</span>`}</div>
 </header><div class="step-bar"><div class="step-fill" style="width:${pct}%"></div></div>`;
 const head=`<div class="case-head"><div class="case-tags"><span class="badge badge-pack">${PACKS[q.pack]||''}</span><span class="badge badge-type">${tmap[q.type]||'사건'}</span>${q.hard?'<span class="badge badge-diff-hard">어려움</span>':''}</div><span style="font-size:.78rem;color:#64748b;font-weight:700">#${R.i+1}</span></div>`;
 const titleEl=q.title?`<h2 class="case-title">${esc(q.title)}</h2>`:'';
 const media=q.type==='image'?`<div class="pic-wrap"><div class="zoom-bar" aria-label="그림 확대 조절"><span class="zoom-hint">🤏 두 손가락·더블탭 확대</span><div class="zoom-controls"><button type="button" class="zoom-btn" id="zOut" aria-label="축소">－</button><span class="zoom-lbl" id="zLbl">100%</span><button type="button" class="zoom-btn" id="zIn" aria-label="확대">＋</button><button type="button" class="zoom-btn" id="zToggle">↺</button></div></div><div class="pic-viewport" id="picVP"><div class="pic" id="pic" ${res||!clicky(q)?'':'tabindex="0" role="button" aria-label="그림에서 AI 단서 지점 고르기. 방향키로 이동, 엔터로 선택"'}><img id="img" src="${esc(q.image)}" alt="판별할 그림" draggable="false"></div><div class="zoom-badge" id="zBadge">100%</div></div>${clicky(q)&&!res?'<p class="pic-ask">🔍 자유롭게 확대·이동해 살펴본 뒤, 어색한 곳을 콕 눌러 주세요!</p>':''}</div>`:'';
 const body=q.body?`<div class="case-body ${q.type==='talk'?'talk-box':''}">${marked(q,res||R.hint>=2)}</div>`:'';
 const card=`<article class="case-card">${head}${titleEl}${media}${body}</article>`;
 const clueChips=res&&q.clues.length?`<div class="clue-row">${q.clues.map(c=>`<span class="clue-chip">#${esc(c)}</span>`).join('')}</div>`:'';
 const foot=res?`<section class="result-box" role="status">
  <div class="result-head ${res.ok?'ok':'bad'}"><h2>${res.ok?'🎯 추리 성공!':res.why||'😅 아쉬워요!'}</h2><span class="result-pts">+${res.got}점${res.bonus?` (콤보 +${res.bonus})`:''}</span></div>
  <div class="result-body"><span class="ans-pill ${q.ai?'ai':'hu'}">${q.practice?'🧩 연습용 도형 (AI가 만든 그림 아님)':q.ai===null?'':q.ai?'🤖 '+AI:'🧑 '+HU}</span>${clueChips}<p class="explain-txt">${esc(q.note)}</p></div>
 </section><button class="btn-hero" data-act="next"><span>${R.i+1>=R.ids.length?'결과 보기 →':'다음 사건 →'}</span></button>`
  :`${clicky(q)?'':`<div class="ans-grid"><button class="btn-ai" data-act="ans" data-v="1"><span>🤖 AI가 쓴 예시</span><small>키보드 1</small></button><button class="btn-hu" data-act="ans" data-v="0"><span>🧑 사람이 쓴 예시</span><small>키보드 2</small></button></div>`}<button class="btn-hint" data-act="hint">💡 힌트 보기 (${R.hint}/3 · 단계당 −20점)</button>`;
 render(`${top}${card}${foot}<div class="foot-actions"><button data-act="save">💾 저장하고 나가기</button><button data-act="quit">포기</button></div>`);
 if(q.type==='image')setupPic(q,res);
 if(!res)tick();
}
function setupPic(q,res){
 const vp=$('#picVP'),pic=$('#pic'),img=$('#img');
 const zOut=$('#zOut'),zIn=$('#zIn'),zTog=$('#zToggle'),zLbl=$('#zLbl'),zBadge=$('#zBadge');
 let cx=.5,cy=.5;
 let scale=1,tx=0,ty=0;
 const MIN_S=1,MAX_S=4;
 const box=()=>{
  const b=pic.getBoundingClientRect(),w=img.naturalWidth||4,h=img.naturalHeight||3,k=Math.min(b.width/w,b.height/h);
  return{b,w:w*k,h:h*k,x:(b.width-w*k)/2,y:(b.height-h*k)/2,nw:w,nh:h};
 };
 const geo=s=>{
  const m=box(),big=[s.x,s.y,s.w,s.h,s.r,s.width,s.radius].some(v=>v>100),pct=!big&&[s.x,s.y,s.w,s.h,s.r,s.width,s.radius].some(v=>v>1);
  const X=v=>big?v/m.nw:pct?v/100:v,Y=v=>big?v/m.nh:pct?v/100:v;
  const w=s.w??s.width,h=s.h??s.height;
  if(w!=null)return{x:X(s.x)+X(w)/2,y:Y(s.y)+Y(h)/2,hit:(a,b)=>a>=X(s.x)&&a<=X(s.x)+X(w)&&b>=Y(s.y)&&b<=Y(s.y)+Y(h)};
  const x=X(s.x),y=Y(s.y),r=X(s.r??s.radius??(big?m.nw*.08:pct?8:.08));
  return{x,y,hit:(a,b)=>Math.hypot((a-x)*m.w,(b-y)*m.h)<=r*m.w};
 };
 const dot=(x,y,t='')=>{
  const m=box();
  pic.insertAdjacentHTML('beforeend',`<i class="dot" style="left:${(m.x+x*m.w)/m.b.width*100}%;top:${(m.y+y*m.h)/m.b.height*100}%">${t?`<span>${esc(t)}</span>`:''}</i>`);
 };
 const clamp=(ns,nx,ny)=>{
  const vw=vp.clientWidth||1,vh=vp.clientHeight||1;
  const cw=pic.offsetWidth*ns,ch=pic.offsetHeight*ns;
  const minX=Math.min(0,vw-cw),minY=Math.min(0,vh-ch);
  return{
   s:ns,
   x:cw<=vw?(vw-cw)/2:Math.max(minX,Math.min(0,nx)),
   y:ch<=vh?(vh-ch)/2:Math.max(minY,Math.min(0,ny))
  };
 };
 const renderT=(anim=false)=>{
  pic.classList.toggle('anim',anim);
  pic.style.transform=`translate3d(${tx}px,${ty}px,0) scale(${scale})`;
  pic.classList.toggle('zoomed',scale>1.02);
  const txt=Math.round(scale*100)+'%';
  if(zLbl)zLbl.textContent=txt;
  if(zTog)zTog.classList.toggle('active',scale>1.02);
  if(zBadge){zBadge.textContent=txt;zBadge.classList.toggle('show',scale>1.02);}
 };
 const zoomTo=(nextS,px,py,anim=true)=>{
  const ns=Math.max(MIN_S,Math.min(MAX_S,nextS));
  const vr=vp.getBoundingClientRect();
  const ox=px!=null?px-vr.left:(vp.clientWidth||0)/2;
  const oy=py!=null?py-vr.top:(vp.clientHeight||0)/2;
  const ix=(ox-tx)/scale,iy=(oy-ty)/scale;
  const c=clamp(ns,ox-ix*ns,oy-iy*ns);
  scale=c.s;tx=c.x;ty=c.y;
  renderT(anim);
 };
 const resetZ=(anim=true)=>{scale=1;tx=0;ty=0;renderT(anim);};

 if(zOut)zOut.onclick=e=>{e.stopPropagation();zoomTo(scale<=1.35?1:scale/1.45,null,null,true)};
 if(zIn)zIn.onclick=e=>{e.stopPropagation();zoomTo(scale>=2.8?MAX_S:scale*1.55,null,null,true)};
 if(zTog)zTog.onclick=e=>{e.stopPropagation();resetZ(true)};

 // Draw answer dots immediately if already answered
 if(res){
  const draw=()=>q.spots.forEach(s=>{const g=geo(s);dot(g.x,g.y,s.label||s.name||q.caption)});
  img.complete?draw():img.onload=draw;
 }

 const canPick=!res&&clicky(q);
 const choose=()=>{if(img.naturalWidth)answer(q.spots.some(s=>geo(s).hit(cx,cy)))};

 // Unified gesture engine: pinch + drag-pan + double-tap + safe single-tap
 const ptrs=new Map();
 let pinching=false,pinchDist0=0,pinchS0=1,pinchMid0={x:0,y:0},pinchImg0={x:0,y:0};
 let dragStart={x:0,y:0,tx:0,ty:0},moved=false,hadMulti=false;
 let lastTapTime=0,lastTapX=0,lastTapY=0,singleTimer=null;

 const clearSingle=()=>{if(singleTimer){clearTimeout(singleTimer);singleTimer=null;}};

 vp.addEventListener('pointerdown',e=>{
  if(e.target.closest('.zoom-bar'))return;
  e.preventDefault();
  try{vp.setPointerCapture(e.pointerId)}catch(_){}
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===1){
   dragStart={x:e.clientX,y:e.clientY,tx,ty};
   moved=false;
   hadMulti=false;
   if(scale>1.02)pic.classList.add('grabbing');
  }else if(ptrs.size===2){
   clearSingle();
   pinching=true;
   hadMulti=true;
   moved=true;
   const [a,b]=[...ptrs.values()];
   const vr=vp.getBoundingClientRect();
   pinchDist0=Math.max(10,Math.hypot(b.x-a.x,b.y-a.y));
   pinchS0=scale;
   pinchMid0={x:(a.x+b.x)/2-vr.left,y:(a.y+b.y)/2-vr.top};
   pinchImg0={x:(pinchMid0.x-tx)/scale,y:(pinchMid0.y-ty)/scale};
  }
 },{passive:false});

 vp.addEventListener('pointermove',e=>{
  if(!ptrs.has(e.pointerId))return;
  e.preventDefault();
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinching&&ptrs.size===2){
   const [a,b]=[...ptrs.values()];
   const vr=vp.getBoundingClientRect();
   const d=Math.max(10,Math.hypot(b.x-a.x,b.y-a.y));
   const ns=Math.max(MIN_S,Math.min(MAX_S,pinchS0*(d/pinchDist0)));
   const mx=(a.x+b.x)/2-vr.left,my=(a.y+b.y)/2-vr.top;
   const c=clamp(ns,mx-pinchImg0.x*ns,my-pinchImg0.y*ns);
   scale=c.s;tx=c.x;ty=c.y;
   renderT(false);
  }else if(!pinching&&ptrs.size===1){
   const dx=e.clientX-dragStart.x,dy=e.clientY-dragStart.y;
   if(Math.hypot(dx,dy)>8)moved=true;
   if(scale>1.02){
    const c=clamp(scale,dragStart.tx+dx,dragStart.ty+dy);
    tx=c.x;ty=c.y;
    renderT(false);
   }
  }
 },{passive:false});

 const endPtr=e=>{
  if(!ptrs.has(e.pointerId))return;
  ptrs.delete(e.pointerId);
  pic.classList.remove('grabbing');
  if(ptrs.size<2)pinching=false;
  if(ptrs.size===1){
   const [rem]=[...ptrs.values()];
   dragStart={x:rem.x,y:rem.y,tx,ty};
   return;
  }
  if(hadMulti||moved){
   if(scale<1.06)resetZ(true);
   return;
  }
  // Clean tap (no drag, no pinch)
  const now=Date.now(),x=e.clientX,y=e.clientY;
  const isDouble=now-lastTapTime<300&&Math.hypot(x-lastTapX,y-lastTapY)<28;
  if(isDouble){
   clearSingle();
   lastTapTime=0;
   if(scale<1.5)zoomTo(2.5,x,y,true);
   else resetZ(true);
   return;
  }
  lastTapTime=now;lastTapX=x;lastTapY=y;
  if(canPick){
   clearSingle();
   const m=box();
   const rx=(x-m.b.left-m.x)/m.w,ry=(y-m.b.top-m.y)/m.h;
   if(rx>=0&&rx<=1&&ry>=0&&ry<=1){
    singleTimer=setTimeout(()=>{
     singleTimer=null;
     cx=rx;cy=ry;
     choose();
    },260);
   }
  }
 };
 vp.addEventListener('pointerup',endPtr);
 vp.addEventListener('pointercancel',endPtr);

 // Desktop mouse-wheel zoom support (Chromebook/PC)
 vp.addEventListener('wheel',e=>{
  e.preventDefault();
  const factor=e.deltaY<0?1.2:1/1.2;
  zoomTo(scale*factor,e.clientX,e.clientY,false);
 },{passive:false});

 if(canPick){
  pic.onkeydown=e=>{
   const d={ArrowLeft:[-.04,0],ArrowRight:[.04,0],ArrowUp:[0,-.04],ArrowDown:[0,.04]}[e.key];
   if(d){e.preventDefault();cx=Math.min(1,Math.max(0,cx+d[0]));cy=Math.min(1,Math.max(0,cy+d[1]));pic.querySelector('.dot')?.remove();dot(cx,cy)}
   else if(e.key==='Enter'||e.key===' '){e.preventDefault();choose()}
  };
 }
}
function answer(ok,why){
 if(!R||R.res||R.card)return;stop();
 const q=by[R.ids[R.i]];
 R.combo=ok?R.combo+1:0;
 const b=ok?bonus(R.combo):0,got=ok?Math.max(0,100-20*R.hint)+b:0;
 R.score+=got;R.res={ok,why,got,bonus:b};
 D.seen[q.id]=1;ok?delete D.wrong[q.id]:D.wrong[q.id]=1;keep('aid2.data',D);
 if(U)api('answer',{qid:q.id,ok:!!ok});
 show();
}
function next(){
 if(++R.i>=R.ids.length)return finish();
 R.card=R.mode==='full'&&R.i%10===0?1:0;reset();show();
}
function stageCard(){
 const g=grade(R.score*maxScore(50)/maxScore(R.i),50);
 render(`<section class="celebrate-card"><div class="celebrate-emoji">🎉</div><h1>${R.i/10}단계 수사 완료!</h1><div class="big-score">${R.score}<small>점</small></div><p class="sub-note">현재 콤보 🔥 ${R.combo} · 중간 칭호 <b>${g}</b></p><button class="btn-hero" data-act="stage"><span>다음 단계로 →</span></button><button class="btn-secondary" data-act="save">💾 저장하고 처음으로</button></section>`);
}
function finish(){
 stop();keep('aid2.save',null);R.i=R.ids.length;
 let note='';
 if(R.mode==='daily'){
  if(R.date in D.daily)note=`<p>연습 기록입니다. 그날의 첫 점수는 ${D.daily[R.date]}점입니다.</p>`;
  else{D.daily[R.date]=R.score;if(R.date>D.streak.last)D.streak={n:D.streak.last===new Date(Date.parse(R.date)-864e5).toISOString().slice(0,10)?D.streak.n+1:1,last:R.date};keep('aid2.data',D);note='<p>✅ 오늘의 사건 완료 도장!</p>'}
 }
 const g=grade(R.score),em=g==='명탐정'?'🏆':g==='추리왕'?'🥇':g==='견습 탐정'?'🕵️':'🔎';
 if(R.mode==='full'||R.mode==='quick'||R.mode==='daily'){
  D.best=D.best||{};
  const bk=R.mode;
  if(R.score>(D.best[bk]||0)){D.best[bk]=R.score;keep('aid2.data',D);}
 }
 if(R.mode==='full'||R.mode==='quick'){
  const all=load('aid2.pend_s',[]),same=x=>x.sid===U.sid&&x.mode===R.mode;
  const ps=all.filter(x=>!same(x));
  ps.push({sid:U.sid,mode:R.mode,score:Math.max(R.score,...all.filter(same).map(x=>x.score))});
  keep('aid2.pend_s',ps);
 }
 render(`<section class="celebrate-card"><div class="celebrate-emoji">${em}</div><h1>${g}</h1><div class="big-score">${R.score}<small> / ${maxScore(R.ids.length)}점</small></div><div class="sub-note">${note}</div><p id="msg" role="status" class="sub-note"></p><p id="net" role="status" class="sub-note"></p><div id="board"></div><button class="btn-hero" data-act="fresh"><span>🔥 바로 다음 판 (새 문제 우선)</span></button><button class="btn-secondary" data-act="rank" data-v="${R.mode==='full'||R.mode==='quick'||R.mode==='daily'?R.mode:'full'}|${U?parseCls(U.sid):'all'}">🏆 우리 반 랭킹 보기</button>${R.mode==='retry'?'':'<button class="btn-secondary" data-act="copy">📋 결과·공유 링크 복사</button>'}<button class="btn-secondary" data-act="home">처음으로</button></section>`);
 if(R.mode==='daily'){
  const p=load('aid2.pend',[]);
  if(!p.some(x=>x.sid===U.sid&&x.day===R.date))keep('aid2.pend',[...p,{sid:U.sid,day:R.date,score:R.score}]);
 }
 if(R.mode!=='retry')board(R.mode);
}
function modal(t,html){$('#dt').textContent=t;$('#db').innerHTML=html;dlg.showModal()}
function records(){
 const seen=Q.filter(q=>D.seen[q.id]),wrong=Q.filter(q=>D.wrong[q.id]);
 const count=(k,v)=>`${seen.filter(q=>q[k]===v).length}/${Q.filter(q=>q[k]===v).length}`;
 const item=q=>`<li>${esc(q.title||q.body.slice(0,30)||q.id)}: ${q.ai===null?'':q.ai?AI:HU}</li>`;
 modal('탐정 도감',`<p>칭호 ${title()}, 연속 ${streak()}일, 푼 문제 ${seen.length}/300</p>
 <p>${Object.entries(PACKS).slice(1).map(([k,v])=>`${v} ${count('pack',k)}`).join(', ')}</p>
 <p>${[['text','글'],['talk','대화'],['image','그림'],['new','새 유형']].map(([k,v])=>`${v} ${count('type',k)}`).join(', ')}</p>
 <details><summary>푼 문제 보기</summary><ul>${seen.map(item).join('')}</ul></details>
 <h3>오답 수첩 (${wrong.length})</h3><ul>${wrong.map(item).join('')||'<li>아직 오답이 없어요.</li>'}</ul>${wrong.length?btn('retry','다시 풀기','','go'):''}`);
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act],#dx');if(!el)return;
 if(el.id==='dx')return dlg.close();
 const v=el.dataset.v;
 const acts={
  pack:()=>{pack=v;home()},
  mode:()=>{if(mySave()&&el.dataset.ok!=='1'){el.dataset.ok='1';el.textContent='저장된 판이 지워져요. 한 번 더 누르면 시작';return}start(v)},
  resume:()=>{const s=mySave();if(s&&s.ids.every(id=>by[id])){R=s;show()}else{keep('aid2.save',null);home()}},
  ans:()=>{const q=by[R.ids[R.i]];answer(q.ai===(v==='1'))},
  hint:()=>{const q=by[R.ids[R.i]];if(R.hint<3)R.hint++;
   const base=q.type==='image'?['같은 것끼리 하나씩 비교해 보세요.','개수와 방향을 살펴보세요.','확대해서 왼쪽 위부터 차례로 확인하세요.']:['누가, 왜 쓴 것인지 상황을 떠올려 보세요.','표시된 부분과 구체적인 경험이 있는지 살펴보세요.','한 가지 단서로 단정하지 말고 여러 단서를 함께 비교하세요.'];
   show();modal('힌트',Array.from({length:R.hint},(_,i)=>`<p>${i+1}. ${esc(q.hints[i]||base[i])}</p>`).join(''))},
  next,stage:()=>{R.card=0;show()},
  save:()=>{save();home()},
  quit:()=>{if(el.dataset.ok!=='1'){el.dataset.ok='1';el.textContent='한 번 더 누르면 포기';return}keep('aid2.save',null);home()},
  home,records,
  login:()=>loginView(),dologin:()=>doLogin(el),join:()=>{JOIN=v==='1';gate()},
  logout:()=>{U=null;keep('aid2.user',null);keep('aid2.save',null);dlg.close();home()},
  rank:()=>{const [t,c]=(v||'full|all').split('|');rankView(t||'full',c||RANK_CLS||'all')},
  retry:()=>{dlg.close();start('retry',{list:shuffle(Q.filter(q=>D.wrong[q.id]),Math.random)})},
  fresh:()=>start(R.mode==='full'?'full':'quick',{pack:R.pack,fresh:true}),
  copy:async()=>{const u=location.origin+location.pathname+'?set='+encodeURIComponent(R.code),t=`AI 탐정단 ${R.score}/${maxScore(R.ids.length)}점, ${grade(R.score)}\n${u}`;
   try{await navigator.clipboard.writeText(t);$('#msg').textContent='복사했어요!'}catch{$('#msg').innerHTML=`직접 복사해 주세요.<br>${esc(t)}`}},
  info:()=>modal('탐정 수첩 · AI 탐지기란?',`<p>OpenAI의 AI 탐지기는 2023년 7월 20일 종료됐습니다. 당시 공개된 평가에서 AI 글을 맞힌 비율은 26%, 사람이 쓴 글을 AI라고 잘못 표시한 비율은 9%였습니다.</p><p><a href="https://openai.com/index/new-ai-classifier-for-indicating-ai-written-text/" target="_blank" rel="noopener">OpenAI 공식 안내</a></p>`)
 };
 acts[el.dataset.act]?.();
});
const API='/api/aidetective';
let U=load('aid2.user',null);
async function api(action,body,query=''){
 try{
  const headers={...U?.token&&{Authorization:'Bearer '+U.token},...body&&{'Content-Type':'application/json'}};
  const r=await fetch(`${API}?action=${action}${query}`,{headers,signal:AbortSignal.timeout(8000),...body&&{method:'POST',body:JSON.stringify(body)}});
  const j=await r.json();
  if(r.status===401&&U&&action!=='login'){U=null;keep('aid2.user',null)}
  return{ok:r.ok&&j.ok,status:r.status,data:j};
 }catch{return{ok:false,status:0,data:{}}}
}
let RANK_CLS='all';
function parseCls(sid=''){
 sid=String(sid).trim();
 if(/^\d{4}$/.test(sid))return `${+sid[0]}-${+sid.slice(1,2)}`;
 if(/^\d{5}$/.test(sid))return `${+sid[0]}-${+sid.slice(1,3)}`;
 if(/^\d{6}$/.test(sid))return `${+sid.slice(0,2)}-${+sid.slice(2,4)}`;
 return '기타';
}
function fmtCls(c){
 if(!c||c==='all')return '전체 반';
 if(c==='기타')return '기타';
 const [g,cl]=c.split('-');
 return `${g}학년 ${cl}반`;
}
async function flush(){
 for(const [key,action] of [['aid2.pend','daily'],['aid2.pend_s','score']])for(const p of load(key,[])){
  if(!U||p.sid!==U.sid)continue;
  const r=await api(action,p);
  if(r.ok||r.status===400)keep(key,load(key,[]).filter(x=>JSON.stringify(x)!==JSON.stringify(p)));
  const el=$('#net');if(el)el.textContent=r.ok?`✅ 랭킹 등록 완료: ${r.data.score}점 (${fmtCls(r.data.cls)})`:r.data.error||'서버 연결 실패. 점수는 보관했다가 다시 등록해요.';
 }
}
const rankList=(rows,unit)=>`<ol class="rank-list">${rows.map((x,i)=>`<li class="rank-row ${x.me?'me':''}"><div class="rank-left"><span class="rank-pos">${['🥇','🥈','🥉'][i]||i+1}</span><span class="rank-nick">${esc(x.nick)}</span><span class="rank-cls">${esc(fmtCls(x.cls))}</span></div><span class="rank-val">${+x.value}${unit}</span></li>`).join('')}</ol>`;
async function board(mode){
 const cls=parseCls(U.sid);
 await flush();
 const r=await api('rank',null,`&type=${mode}&cls=${cls}`),el=$('#board');
 if(!el)return;
 el.innerHTML=`<h3>🏆 ${fmtCls(cls)} · ${MODES[mode]}</h3>`+(!r.ok?'<p class="rank-note">랭킹을 불러오지 못했어요.</p>':r.data.rows.length?rankList(r.data.rows.slice(0,10),'점'):'<p class="rank-note">아직 기록이 없어요.</p>');
}
let JOIN=false;
function gate(msg=''){
 const tab=(v,t)=>`<button type="button" class="pack-btn ${JOIN===!!v?'active':''}" data-act="join" data-v="${v}">${t}</button>`;
 const pw=(id,t)=>`<label>${t}<input id="${id}" type="password" maxlength="30" autocomplete="off"></label>`;
 render(`<section class="hero"><h1>AI 탐정단</h1><div class="hero-hook">이 글, AI가 쓴 걸까 사람이 쓴 걸까?</div><p class="hero-honesty">AI가 쓴 글을 100% 가려낼 수는 없어요.</p></section>
 <div class="panel gate"><div class="pack-row">${tab(0,'로그인')}${tab(1,'처음 가입')}</div>
 <label>학번<input id="sid" inputmode="numeric" maxlength="6" placeholder="예: 11005"></label>${pw('pw','비밀번호 (4자 이상)')}
 ${JOIN?pw('pw2','비밀번호 확인')+'<label>닉네임 (실명 금지)<input id="nick" maxlength="12" placeholder="비우면 자동으로 정해져요"></label><p>다른 사이트에서 쓰는 비밀번호는 넣지 마세요.</p>':''}
 <p role="alert">${esc(msg)}</p><button class="btn-hero" data-act="dologin"><span>${JOIN?'가입하고 시작':'로그인'}</span></button></div>`);
}
function loginView(){
 modal('내 계정',`<p>${esc(U.sid)} · <b>${fmtCls(parseCls(U.sid))}</b> · ${esc(U.nick)}</p>${btn('logout','로그아웃')}`);
}
async function doLogin(el){
 const sid=$('#sid').value.trim(),pw=$('#pw').value,nick=$('#nick')?.value.trim()||'';
 const err=t=>{el.disabled=false;$('[role=alert]').textContent=t};
 if(!/^\d{4,6}$/.test(sid)||pw.length<4)return err('학번은 숫자 4~6자리, 비밀번호는 4자 이상이에요.');
 if(JOIN&&pw!==$('#pw2').value)return err('비밀번호 확인이 달라요.');
 el.disabled=true;
 const r=await api('login',{sid,pw,nick,join:JOIN});
 if(!r.ok)return err(r.data.error||'서버에 연결할 수 없어요. 선생님께 알려 주세요.');
 U={sid,nick:r.data.nick,token:r.data.token};RANK_CLS=r.data.cls;keep('aid2.user',U);
 if(PENDING){const c=PENDING;PENDING=null;return fromCode(c)}
 home();
}
let PENDING=null;
async function rankView(type='full',cls='all'){
 RANK_CLS=cls||'all';
 const names={full:'풀코스 50문제',quick:'빠른 수사',daily:'오늘의 사건',week:'주간 풀이',acc:'정답률'};
 const unit={full:'점',quick:'점',daily:'점',week:'문제',acc:'%'}[type]||'점';
 const myCls=U?parseCls(U.sid):null;
 const renderLocal=()=>{
  const b=D.best||{};
  return `<div class="local-best-box"><h4>📱 이 기기 내 최고 기록</h4><div class="local-best-row"><span>풀코스 50문제</span><b>${b.full||0}점</b></div><div class="local-best-row"><span>빠른 수사</span><b>${b.quick||0}점</b></div><div class="local-best-row"><span>오늘의 사건</span><b>${b.daily||0}점</b></div></div>`;
 };
 const drawUI=(classes,bodyHtml)=>{
  const clsList=['all',...new Set([...(myCls?[myCls]:[]),...(classes||[])])];
  const clsBar=`<div class="rank-sec-lbl">반 선택</div><div class="rank-chips">${clsList.map(c=>`<button type="button" class="rank-chip ${c===RANK_CLS?'active':''}" data-act="rank" data-v="${type}|${esc(c)}">${fmtCls(c)}</button>`).join('')}</div>`;
  const modeBar=`<div class="rank-sec-lbl">모드 선택</div><div class="rank-chips">${Object.entries(names).map(([k,v])=>`<button type="button" class="rank-chip ${k===type?'active':''}" data-act="rank" data-v="${k}|${esc(RANK_CLS)}">${v}</button>`).join('')}</div>`;
  $('#db').innerHTML=clsBar+modeBar+bodyHtml;
 };
 if(!dlg.open)modal('🏆 교실 랭킹','');
 drawUI([myCls].filter(Boolean),'<p class="rank-note" role="status">불러오는 중…</p>'+renderLocal());
 await flush();
 const r=await api('rank',null,`&type=${encodeURIComponent(type)}&cls=${encodeURIComponent(RANK_CLS)}`);
 if(!r.ok)return drawUI([myCls].filter(Boolean),'<p class="rank-note">랭킹 서버에 연결되지 않아 이 기기 기록만 보여드려요. 홈페이지 배포 후 반별·모드별 실시간 랭킹이 연동됩니다.</p>'+renderLocal());
 const rows=r.data.rows||[];
 const listHtml=rows.length?rankList(rows,unit):`<p class="rank-note">아직 <b>${fmtCls(RANK_CLS)} · ${names[type]}</b> 기록이 없어요. 첫 1등을 노려 보세요!</p>`;
 const accNote=type==='acc'?'<p class="rank-note">이번 주 10문제 이상 푼 학생만 표시돼요.</p>':'';
 drawUI(r.data.classes||[],accNote+listHtml+renderLocal());
}
async function init(){
 try{
  const res=await fetch('questions.json');if(!res.ok)throw Error(res.status);
  const j=await res.json();
  Q=(Array.isArray(j)?j:j.questions||j.items).map(norm).filter(q=>q.ai!==null||(q.image&&q.spots.length));
  if(!Q.length)throw Error('empty');
  Q.forEach((q,i)=>{q.i=i;by[q.id]=q});
  const set=new URLSearchParams(location.search).get('set');
  if(set){history.replaceState(null,'',location.pathname);if(!U?.token){PENDING=set;return gate()}if(!mySave())return fromCode(set);home();app.insertAdjacentHTML('afterbegin',`<p>진행 중인 판이 있어요. 공유 세트를 열면 저장이 지워집니다.</p>${btn('shared','공유 세트 열기',set)}`);app.querySelector('[data-act=shared]').onclick=()=>fromCode(set);return}
  home();
 }catch{render('<h1>사건 파일을 열지 못했어요</h1><p>questions.json 위치를 확인하고 웹 서버에서 열어 주세요.</p><button class="big go" onclick="location.reload()">다시 시도</button>')}
}
init();

/* FX v2.1: sound + celebration layer (base rules untouched) */
(function(){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let soundOn=true;try{soundOn=localStorage.getItem('aid2.sound')!=='0'}catch(e){}
 let AC=null;
 const ac=()=>{if(!soundOn)return null;try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();return AC}catch(e){return null}};
 const tone=(f,t=0,d=.18,type='sine',g=.16)=>{const c=ac();if(!c)return;const o=c.createOscillator(),v=c.createGain();o.type=type;o.frequency.value=f;v.gain.setValueAtTime(g,c.currentTime+t);v.gain.exponentialRampToValueAtTime(.001,c.currentTime+t+d);o.connect(v).connect(c.destination);o.start(c.currentTime+t);o.stop(c.currentTime+t+d)};
 const sndBtn=document.createElement('button');sndBtn.id='snd';sndBtn.textContent=soundOn?'🔊':'🔇';sndBtn.setAttribute('aria-label','소리 켜기 끄기');
 sndBtn.onclick=()=>{soundOn=!soundOn;sndBtn.textContent=soundOn?'🔊':'🔇';try{localStorage.setItem('aid2.sound',soundOn?'1':'0')}catch(e){}if(soundOn)tone(880,0,.12)};
 document.body.appendChild(sndBtn);
 document.addEventListener('pointerdown',()=>ac(),{once:true});
 const stamp=(txt,ok)=>{const s=document.createElement('div');s.className='fx-stamp '+(ok?'fx-ok':'fx-bad');s.textContent=txt;document.body.appendChild(s);setTimeout(()=>s.remove(),1100)};
 const confetti=n=>{if(reduced)return;const colors=['#2ecc71','#b8902f','#1b2a4a','#e74c3c','#3498db'];for(let i=0;i<n;i++){const c=document.createElement('i');c.className='fx-confetti';c.style.left=(30+Math.random()*40)+'vw';c.style.top='25vh';c.style.background=colors[i%5];c.style.setProperty('--dx',(Math.random()*300-150)+'px');document.body.appendChild(c);setTimeout(()=>c.remove(),1200)}};
 const floatScore=t=>{const f=document.createElement('div');f.className='fx-float';f.textContent=t;document.body.appendChild(f);setTimeout(()=>f.remove(),1050)};
 let lastCombo=0;
 const origAnswer=answer;
 answer=function(ok,why){
  const before=R?R.score:0;
  origAnswer(ok,why);
  if(!R||!R.res)return;
  const combo=R.combo,gained=R.score-before;
  if(ok){
   const base=523*Math.pow(2,Math.min(combo,10)/12);
   tone(base,0,.16,'sine',.18);tone(base*1.25,.07,.16,'sine',.16);tone(base*1.5,.14,.22,'sine',.16);
   if(combo===3||combo===5||combo>=10){[523,659,784,1047].forEach((f,i)=>tone(f,i*.09,.25,'triangle',.18));confetti(combo>=10?70:40)}
   else confetti(22);
   stamp(combo>=3?`🔥 ${combo}연속!`:'추리 성공!',true);
   if(gained>0)floatScore('+'+gained+'점');
   document.body.classList.add('fx-flash-ok');app.classList.add('fx-pop');
   try{navigator.vibrate&&navigator.vibrate(30)}catch(e){}
  }else{
   tone(160,0,.3,'sawtooth',.12);tone(150,.05,.3,'sawtooth',.1);
   stamp(why==='시간 초과'?'시간 초과!':'아쉬워요!',false);
   if(lastCombo>=3)floatScore('콤보 깨짐 💔');
   document.body.classList.add('fx-flash-bad');if(!reduced)app.classList.add('fx-shake');
   try{navigator.vibrate&&navigator.vibrate([40,30,60])}catch(e){}
  }
  lastCombo=combo;
  setTimeout(()=>{document.body.classList.remove('fx-flash-ok','fx-flash-bad');app.classList.remove('fx-pop','fx-shake')},600);
 };
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.id==='snd')return;
  if(b.dataset.act==='hint')tone(660,0,.12,'triangle',.12);
  else if(b.dataset.act==='next'||b.dataset.act==='stage'){[523,659,784].forEach((f,i)=>tone(f,i*.08,.2,'triangle',.15));if(b.dataset.act==='stage')confetti(35)}
  else tone(440,0,.06,'sine',.06);
  const pic=e.target.closest&&e.target.closest('.pic');
  if(pic){const r=pic.getBoundingClientRect(),rp=document.createElement('i');rp.className='fx-ripple';rp.style.left=(e.clientX-r.left)+'px';rp.style.top=(e.clientY-r.top)+'px';pic.appendChild(rp);setTimeout(()=>rp.remove(),650)}
 });
 setInterval(()=>{const t=document.querySelector('#time');if(t){const n=+t.textContent;t.classList.toggle('fx-urgent',n<=10&&n>0);if(n<=5&&n>0&&t.dataset.last!=n){t.dataset.last=n;tone(1000,0,.05,'square',.05)}}},300);
 const mo=new MutationObserver(()=>{const h=app.querySelector('h1');if(h&&/명탐정|추리왕|견습|새내기/.test(h.textContent)&&app.textContent.includes('점 /')){if(!app.dataset.celebrated){app.dataset.celebrated='1';[523,659,784,1047,1319].forEach((f,i)=>tone(f,i*.11,.3,'triangle',.16));confetti(80)}}else delete app.dataset.celebrated});
 mo.observe(app,{childList:true});
})();
