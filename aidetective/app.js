'use strict';
const $=s=>document.querySelector(s),app=$('#app'),dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const keep=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}};
let D=load('aid2.data.none',{seen:{},wrong:{},daily:{},streak:{last:'',n:0}});
const PACKS={all:'전체',school:'학교',science:'과학',daily:'일상',food:'음식'};
const MODES={full:'30분 풀코스',quick:'빠른 수사',daily:'오늘의 사건',retry:'오답 다시 풀기'};
const AI='AI가 쓴 예시',HU='사람이 쓴 예시';
let Q=[],by={},R=null,timer=0,pack='all';

function norm(q,i){
 const sub=String(q.subtype||'').toLowerCase(),type=String(q.type||'').toLowerCase();
 const image=q.image||'',lines=q.dialogue||q.messages;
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
 let body=q.text||q.body||q.content||'';
 const talk=Array.isArray(lines)?lines:Array.isArray(body)?body:null;
 if(talk)body=talk.map(m=>typeof m==='string'?m:`${m.speaker||m.name||m.role||''}: ${m.text||m.content||m.message||''}`).join('\n');
 const d=q.difficulty;
 return{id:String(q.id??'q'+i),i,pack:pk,type:t,ai,image,spots,body:String(body),title:q.title||q.headline||'',
  hard:+d>=3||/hard|어려|상/i.test(d),
  clues:[].concat(q.clues||[]).map(c=>typeof c==='string'?c:c.text||c.phrase||c.clue||'').filter(Boolean),
  hints:[].concat(q.hints||[]).map(h=>typeof h==='string'?h:h.text||''),
  note:q.explanation||'',practice:q.practice,caption:q.label&&!/AI|human|사람/i.test(q.label)?q.label:''};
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
 const hard=take(8,q=>text(q)&&q.hard,text),img=[...take(6,q=>is('image')(q)&&!q.pair,is('image')),...take(4,q=>!!q.pair,is('image'))];
 const s1=shuffle([...take(12,q=>text(q)&&!q.hard,text),...take(4,talk)],r);
 const s2=shuffle([...take(10,is('new')),...take(3,text),...take(3,talk)],r);
 return[...s1,...s2,...shuffle([...img,...hard],r)];
}
const limit=(q,i)=>R.mode==='full'?(i<16?30:i<32?40:q.type==='image'?50:45):q.type==='image'?60:q.type==='new'?50:30;
const today=(off=0)=>new Date(Date.now()+off*864e5).toLocaleDateString('sv-SE');
const streak=()=>D.streak.last>=today(-1)?D.streak.n:0;
const maxScore=n=>[...Array(n)].reduce((s,_,i)=>s+100+bonus(i+1),0);
const bonus=c=>c<3?0:Math.min(30,10+(c-3)*5);
function grade(score,n=R.ids.length){
 const cuts=R&&R.mode==='full'&&n===50?[4793,3515,2237]:R&&R.mode==='quick'?[900,650,400]:[.75,.55,.35].map(x=>x*maxScore(n));
 return['명탐정','추리왕','견습 탐정'][cuts.findIndex(c=>score>=c)]||'새내기 탐정';
}
const title=()=>{const n=Object.keys(D.seen).length;return n>=160?'전설의 탐정':n>=80?'수석 수사관':n>=40?'단서 수집가':n>=10?'현장 요원':'수습생'};

const saveKey=()=>'aid3.save.'+(U?.sid||'none');
function setUser(u){U=u;keep('aid2.user',u);D=load('aid2.data.'+(u?.sid||'none'),{seen:{},wrong:{},daily:{},streak:{last:'',n:0}})}
function start(mode,o={}){
 if(!U)return loginView('학번을 먼저 입력해야 게임을 시작할 수 있어요.');
 const pk=mode==='daily'?'all':o.pack||pack;
 const seed=mode==='daily'?'daily-'+today():o.seed||`${mode}-${pk}-${Math.random().toString(36).slice(2,8)}`;
 const list=o.list||pick(mode,pk,seed,o.fresh);
 if(!list.length)return home();
 const code=mode==='daily'?seed:(o.fresh||o.code)?o.code||`L-${mode}-${list.map(q=>q.i.toString(36)).join('.')}`:seed;
 R={mode,pack:pk,code,date:today(),ids:list.map(q=>q.id),i:0,score:0,combo:0,phase:'q',card:0};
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
const save=()=>{if(R)keep(saveKey(),R)};
function stop(){clearInterval(timer)}
function tick(){
 stop();let last=Date.now();
 timer=setInterval(()=>{const now=Date.now();if(!dlg.open){R.left-=(now-last)/1000;const el=$('#time');if(el)el.textContent=Math.max(0,Math.ceil(R.left));if(R.left<=0)answer(false,'시간 초과');else save()}last=now},250);
}
function render(html){app.innerHTML=html;app.focus();window.scrollTo(0,0)}
const btn=(act,label,v='',cls='')=>`<button class="${cls}" data-act="${act}" data-v="${esc(v)}">${label}</button>`;

function home(){
 stop();R=null;const s=load(saveKey(),null),n=Object.keys(D.seen).filter(id=>by[id]).length;
 render(`<h1>AI 탐정단</h1><p><b>이 글, AI가 쓴 걸까 사람이 쓴 걸까?</b></p><p>AI가 쓴 글을 100% 가려낼 수는 없어요. 단서를 모아 추리하는 연습, 시작해 볼까요?</p><p><small>글 속 '사람이 쓴 예시'는 연습용으로 구성한 예시입니다.</small></p>
 <div class="row" role="group" aria-label="팩 선택">${Object.entries(PACKS).map(([k,v])=>`<button data-act="pack" data-v="${k}" aria-pressed="${k===pack}" class="${k===pack?'go':''}">${v}</button>`).join('')}</div>
 ${s?btn('resume',`이어하기 (${MODES[s.mode]} ${s.i+1}/${s.ids.length})`,'','big'):''}
 ${btn('mode','30분 풀코스','full','big go')}
 <div class="row">${btn('mode','빠른 수사','quick')}${btn('mode','오늘의 사건'+(today() in D.daily?' ✅ 완료':''),'daily')}</div>
 <p>진행률 ${n}/${Q.length}, 칭호 ${title()}, 연속 ${streak()}일</p><progress max="${Q.length}" value="${n}" aria-label="진행률"></progress>
 <div class="row">${btn('records','탐정 도감·오답 수첩')}${btn('info','탐정 수첩 · AI 탐지기란?')}</div>
 <div class="row">${btn('login',U?esc(U.nick)+' (로그아웃)':'학번 입력 (필수)')}${btn('rank','교실 랭킹','daily')}</div>`);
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
 const q=by[R.ids[R.i]],res=R.res;
 const top=`<p>${MODES[R.mode]} ${R.i+1}/${R.ids.length}, 점수 ${R.score}, 콤보 ${R.combo}${res?'':`, 남은 시간 <b id="time" role="timer" aria-live="off">${Math.ceil(R.left)}</b>초`}</p>`;
 const media=q.pair?`<p>둘 중 AI가 만든 그림은 어느 쪽일까요?</p><div class="row pair">${q.pair.map((p,k)=>`<button data-act="side" data-v="${k}" ${res?'disabled':''}><img src="${esc(p.image)}" alt="그림 ${'AB'[k]}">그림 ${'AB'[k]}${res?': '+(p.ai?AI:HU):''}</button>`).join('')}</div>`:q.type==='image'?`<div class="pic" id="pic" ${res||!clicky(q)?'':'tabindex="0" role="button" aria-label="그림에서 AI 단서 지점 고르기. 방향키로 이동, 엔터로 선택"'}><img id="img" src="${esc(q.image)}" alt="판별할 그림"></div>`:'';
 const body=q.body?`<div class="case">${marked(q,res||R.hint>=2)}</div>`:'';
 const ask=clicky(q)&&!res?'<p>AI의 흔적으로 보이는 곳을 눌러 주세요.</p>':'';
 const foot=res?`<section class="case" role="status"><h2>${res.ok?'추리 성공':res.why||'아쉬워요'}</h2>
  <b>${q.pair?'AI가 만든 쪽: 그림 '+(q.pair[0].ai?'A':'B'):lab(q)}</b>${q.clues.length?`\n단서: ${esc(q.clues.join(', '))}`:''}\n${esc(q.note)}\n획득 ${res.got}점 (콤보 보너스 ${res.bonus}점, 콤보 ${R.combo})</section>${btn('next','다음','','big go')}`
  :`${clicky(q)||q.pair?'':`<div class="row">${btn('ans',AI,'1','big')}${btn('ans',HU,'0','big')}</div>`}${btn('hint',`힌트 ${R.hint}/3 (단계당 -20점)`)}`;
 render(`${top}<h2>${esc(q.title)}</h2>${media}${body}${ask}${foot}${btn('save','저장하고 처음으로')} ${btn('quit','포기')}`);
 if(q.type==='image'&&!q.pair)setupPic(q,res);
 if(!res)tick();
}
function setupPic(q,res){
 const pic=$('#pic'),img=$('#img');let cx=.5,cy=.5;
 const box=()=>{const b=pic.getBoundingClientRect(),w=img.naturalWidth||4,h=img.naturalHeight||3,k=Math.min(b.width/w,b.height/h);return{b,w:w*k,h:h*k,x:(b.width-w*k)/2,y:(b.height-h*k)/2,nw:w,nh:h}};
 const geo=s=>{const m=box(),big=[s.x,s.y,s.w,s.h,s.r,s.width,s.radius].some(v=>v>100),pct=!big&&[s.x,s.y,s.w,s.h,s.r,s.width,s.radius].some(v=>v>1);
  const X=v=>big?v/m.nw:pct?v/100:v,Y=v=>big?v/m.nh:pct?v/100:v;
  const w=s.w??s.width,h=s.h??s.height;
  if(w!=null)return{x:X(s.x)+X(w)/2,y:Y(s.y)+Y(h)/2,hit:(a,b)=>a>=X(s.x)&&a<=X(s.x)+X(w)&&b>=Y(s.y)&&b<=Y(s.y)+Y(h)};
  const x=X(s.x),y=Y(s.y),r=X(s.r??s.radius??(big?m.nw*.08:pct?8:.08));
  return{x,y,hit:(a,b)=>Math.hypot((a-x)*m.w,(b-y)*m.h)<=r*m.w}};
 const dot=(x,y,t='')=>{const m=box();pic.insertAdjacentHTML('beforeend',`<i class="dot" style="left:${(m.x+x*m.w)/m.b.width*100}%;top:${(m.y+y*m.h)/m.b.height*100}%">${t?`<span>${esc(t)}</span>`:''}</i>`)};
 if(res){const draw=()=>q.spots.forEach(s=>{const g=geo(s);dot(g.x,g.y,s.label||s.name||q.caption)});img.complete?draw():img.onload=draw;return}
 if(!clicky(q))return;
 const choose=()=>{if(img.naturalWidth)answer(q.spots.some(s=>geo(s).hit(cx,cy)))};
 pic.onclick=e=>{const m=box();cx=(e.clientX-m.b.left-m.x)/m.w;cy=(e.clientY-m.b.top-m.y)/m.h;if(cx>=0&&cx<=1&&cy>=0&&cy<=1)choose()};
 pic.onkeydown=e=>{const d={ArrowLeft:[-.04,0],ArrowRight:[.04,0],ArrowUp:[0,-.04],ArrowDown:[0,.04]}[e.key];
  if(d){e.preventDefault();cx=Math.min(1,Math.max(0,cx+d[0]));cy=Math.min(1,Math.max(0,cy+d[1]));pic.querySelector('.dot')?.remove();dot(cx,cy)}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();choose()}};
}
function answer(ok,why){
 if(!R||R.res||R.card)return;stop();
 const q=by[R.ids[R.i]];
 R.combo=ok?R.combo+1:0;
 const b=ok?bonus(R.combo):0,got=ok?Math.max(0,100-20*R.hint)+b:0;
 R.score+=got;R.res={ok,why,got,bonus:b};
 D.seen[q.id]=1;ok?delete D.wrong[q.id]:D.wrong[q.id]=1;keep('aid2.data.'+U.sid,D);
 if(U)api('answer',{...U,qid:q.id,ok:!!ok});
 show();
}
function next(){
 if(++R.i>=R.ids.length)return finish();
 R.card=R.mode==='full'&&(R.i===16||R.i===32)?1:0;reset();show();
}
function stageCard(){
 render(`<h1>${R.i/16}단계 수사 완료</h1><p>점수 ${R.score}, 콤보 ${R.combo}</p><p>중간 칭호: ${grade(R.score*maxScore(50)/maxScore(R.i),50)}</p>${btn('stage','다음 단계','','big go')}${btn('save','저장하고 처음으로')}`);
}
function finish(){
 stop();keep(saveKey(),null);R.i=R.ids.length;
 let note='';
 if(R.mode==='daily'){
  if(R.date in D.daily)note=`<p>연습 기록입니다. 그날의 첫 점수는 ${D.daily[R.date]}점입니다.</p>`;
  else{D.daily[R.date]=R.score;if(R.date>D.streak.last)D.streak={n:D.streak.last===new Date(Date.parse(R.date)-864e5).toISOString().slice(0,10)?D.streak.n+1:1,last:R.date};keep('aid2.data.'+U.sid,D);note='<p>✅ 오늘의 사건 완료 도장!</p>'}
 }
 render(`<h1>${grade(R.score)}</h1><p><b>${R.score}점 / ${maxScore(R.ids.length)}점</b></p>${note}
 ${R.mode==='retry'?'':btn('copy','결과 복사','','big')}<p id="msg" role="status"></p><p id="net" role="status"></p>${btn('rank','랭킹 보기',R.mode==='retry'?'daily':R.mode,'big')}${btn('fresh','바로 다음 판(안 푼 문제 우선)','','big go')}${btn('home','처음으로')}`);
  const mode=R.mode;
 if({full:50,quick:10,daily:5}[mode]!==R.ids.length){$('#net').textContent='이 판은 랭킹 대상이 아니에요.';return}
 keep('aid3.pend',[...load('aid3.pend',[]),{id:Date.now()+'-'+Math.random(),action:mode==='daily'?'daily':'score',...U,mode,day:R.date,score:R.score}]);
 $('#net').textContent='랭킹에 등록하는 중…';
 flush().then(err=>{const el=$('#net');if(!el)return;el.textContent=err?`랭킹 등록 대기 중: ${err} (랭킹 화면을 열면 다시 보냅니다)`:'랭킹에 등록했어요!';if(!err)rankView(mode+':')});
}
function modal(t,html){$('#dt').textContent=t;$('#db').innerHTML=html;dlg.showModal()}
function records(){
 const seen=Q.filter(q=>D.seen[q.id]),wrong=Q.filter(q=>D.wrong[q.id]);
 const count=(k,v)=>`${seen.filter(q=>q[k]===v).length}/${Q.filter(q=>q[k]===v).length}`;
 const item=q=>`<li>${esc(q.title||q.body.slice(0,30)||q.id)}: ${lab(q)}</li>`;
 modal('탐정 도감',`<p>칭호 ${title()}, 연속 ${streak()}일, 푼 문제 ${seen.length}/${Q.length}</p>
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
  mode:()=>{if(load(saveKey(),null)&&el.dataset.ok!=='1'){el.dataset.ok='1';el.textContent='저장된 판이 지워져요. 한 번 더 누르면 시작';return}start(v)},
  resume:()=>{if(!U)return loginView();const s=load(saveKey(),null);if(s&&s.ids.every(id=>by[id])){R=s;show()}else{keep(saveKey(),null);home()}},
  ans:()=>{const q=by[R.ids[R.i]];answer(q.ai===(v==='1'))},
  hint:()=>{const q=by[R.ids[R.i]];if(R.hint<3)R.hint++;
   const base=['누가, 왜 쓴 것인지 상황을 떠올려 보세요.','표시된 부분과 구체적인 경험이 있는지 살펴보세요.','한 가지 단서로 단정하지 말고 여러 단서를 함께 비교하세요.'];
   show();modal('힌트',Array.from({length:R.hint},(_,i)=>`<p>${i+1}. ${esc(q.hints[i]||base[i])}</p>`).join(''))},
  next,stage:()=>{R.card=0;show()},
  save:()=>{save();home()},
  quit:()=>{if(el.dataset.ok!=='1'){el.dataset.ok='1';el.textContent='한 번 더 누르면 포기';return}keep(saveKey(),null);home()},
  home,records,
  side:()=>answer(by[R.ids[R.i]].pair[+v].ai===true),
  login:()=>loginView(),dologin:()=>doLogin(el),
  logout:()=>{setUser(null);dlg.close();home()},
  rank:()=>rankView(v),
  retry:()=>{dlg.close();start('retry',{list:shuffle(Q.filter(q=>D.wrong[q.id]),Math.random)})},
  fresh:()=>start(R.mode==='full'?'full':'quick',{pack:R.pack,fresh:true}),
  copy:async()=>{const u=location.origin+location.pathname+'?set='+encodeURIComponent(R.code),t=`AI 탐정단 ${R.score}/${maxScore(R.ids.length)}점, ${grade(R.score)}\n${u}`;
   try{await navigator.clipboard.writeText(t);$('#msg').textContent='복사했어요!'}catch{$('#msg').innerHTML=`직접 복사해 주세요.<br>${esc(t)}`}},
  info:()=>modal('탐정 수첩 · AI 탐지기란?',`<p>OpenAI의 AI 탐지기는 2023년 7월 20일 종료됐습니다. 당시 공개된 평가에서 AI 글을 맞힌 비율은 26%, 사람이 쓴 글을 AI라고 잘못 표시한 비율은 9%였습니다.</p><p><a href="https://openai.com/index/new-ai-classifier-for-indicating-ai-written-text/" target="_blank" rel="noopener">OpenAI 공식 안내</a></p>`)
 };
 acts[el.dataset.act]?.();
});
const API='/api/aidetective';
let U=load('aid2.user',null),shared='';
if(!/^\d{5}$/.test(U?.sid))U=null;
setUser(U);
async function api(action,body,query=''){
 try{
  const r=await fetch(`${API}?action=${action}${query}`,{signal:AbortSignal.timeout(6000),...body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}});
  const j=await r.json();return{ok:r.ok&&j.ok,status:r.status,data:j};
 }catch{return{ok:false,status:0,data:{}}}
}
async function flush(){
 let err='';
 for(const p of load('aid3.pend',[])){
  const r=await api(p.action,p);
  if(r.ok||r.status===400||r.status===409)keep('aid3.pend',load('aid3.pend',[]).filter(x=>x.id!==p.id));
  if(!r.ok&&p.sid===U?.sid)err=r.data.error||'서버에 연결하지 못했어요';
 }
 return err;
}
function loginView(msg=''){
 modal('학번 입력 (필수)',U?`<p>${esc(U.sid)} ${esc(U.nick)} 로그인 중</p><p role="status">${esc(msg)}</p>${btn('logout','로그아웃')}`
 :`<p>실명과 비밀번호는 입력하지 마세요.</p><p><label>학번 <input id="sid" inputmode="numeric" maxlength="6" autocomplete="off"></label></p><p><label>닉네임 <input id="nick" maxlength="12" autocomplete="off"></label></p><p role="alert">${esc(msg)}</p>${btn('dologin','로그인','','go')}`);
}
function redraw(fn){dlg.close();fn()}
async function doLogin(el){
 const sid=$('#sid').value.trim(),nick=$('#nick').value.trim();
 if(!/^\d{5}$/.test(sid)||!/^[가-힣A-Za-z0-9_ ]{2,12}$/.test(nick))return redraw(()=>loginView('학번은 숫자 5자리(예: 10312), 닉네임은 한글·영문·숫자 2~12자로 입력해 주세요.'));
 el.disabled=true;
 const r=await api('login',{sid,nick});
 if(r.status===400||r.status===409)return redraw(()=>loginView(r.data.error));
 setUser({sid,nick});home();
 if(shared){const c=shared;shared='';dlg.close();return fromCode(c)}
 redraw(()=>loginView(r.ok?'':'서버에 연결할 수 없어 로컬 전용으로 동작해요.'));
}
async function rankView(v='daily'){
 const [type,cls='']=v.split(':');
 const names={daily:'오늘의 사건',week:'주간 풀이 수',acc:'정답률',full:'풀코스',quick:'빠른 수사'};
 const tabs=`<div class="row">${Object.entries(names).map(([k,v])=>btn('rank',v,k+':'+cls,k===type?'go':'')).join('')}</div>`;
 const paint=h=>{$('#db').innerHTML=tabs+h};
 if(!dlg.open)modal('교실 랭킹','');
 paint('<p role="status">불러오는 중…</p>');
 const err=await flush();
 const r=await api('rank',null,'&type='+type+'&cls='+cls+'&me='+(U?.sid||''));
 if(!r.ok)return paint(`<p>${esc(r.data.error||'랭킹 서버에 연결할 수 없어요.')}</p>`);
 const unit={week:'문제',acc:'%'}[type]||'점';
 const chip=(c,t)=>btn('rank',t,type+':'+c,c===cls?'go':'');
 const classes=`<div class="row" role="group" aria-label="반 선택">${chip('','전체')}${r.data.classes.map(c=>chip(c,`${c[0]}학년 ${+c.slice(1)}반${U?.sid.startsWith(c)?' (우리 반)':''}`)).join('')}</div>`;
 paint(`${err?`<p role="alert">내 점수 등록 대기: ${esc(err)}</p>`:''}${classes}${type==='acc'?'<p>이번 주 10문제 이상 푼 사람만 표시해요.</p>':''}<ol>${r.data.rows.map(x=>`<li>${x.me?'<mark>나</mark> ':''}${esc(x.nick)}: ${+x.value}${unit}</li>`).join('')||'<li>아직 기록이 없어요.</li>'}</ol>`);
}
function pairs(){
 const A=Q.filter(q=>q.image&&q.ai===true&&!q.practice),H=Q.filter(q=>q.image&&q.ai===false),out=[];
 for(let d=0;d<H.length;d++)A.forEach((a,i)=>{const h=H[(i+d)%H.length],id=`pair-${a.id}-${h.id}`;
  if(out.length<40&&a.image!==h.image)out.push({id,pack:a.pack,type:'image',hard:true,ai:true,title:'두 그림 비교',body:'',image:'',spots:[],clues:[],hints:[],note:a.note,pair:rng(id)()<.5?[a,h]:[h,a]})});
 return out;
}
const lab=q=>q.practice?'AI 그림 오류를 흉내 낸 연습용 그림':q.ai===null?'':q.ai?AI:q.type==='image'?HU:HU+' (연습용으로 구성한 예시)';
async function init(){
 try{
  const res=await fetch('questions.json');if(!res.ok)throw Error(res.status);
  const j=await res.json();
  const arr=x=>Array.isArray(x)?x:x.questions||x.items||[];
  const more=await fetch('questions-extra.json').then(r=>r.ok?r.json():[]).catch(()=>[]);
  Q=[...new Map([...arr(j),...arr(more)].map((q,i)=>norm(q,i)).map(q=>[q.id,q])).values()].filter(q=>q.ai!==null||(q.image&&q.spots.length));
  if(!Q.length)throw Error('empty');
  Q.push(...pairs());
  Q.forEach((q,i)=>{q.i=i;by[q.id]=q});
  flush();
  const set=new URLSearchParams(location.search).get('set');
  if(set&&!U){history.replaceState(null,'',location.pathname);shared=set;home();return loginView('학번을 입력하면 공유 세트가 시작돼요.')}
  if(set){history.replaceState(null,'',location.pathname);if(!load(saveKey(),null))return fromCode(set);home();app.insertAdjacentHTML('afterbegin',`<p>진행 중인 판이 있어요. 공유 세트를 열면 저장이 지워집니다.</p>${btn('shared','공유 세트 열기',set)}`);app.querySelector('[data-act=shared]').onclick=()=>fromCode(set);return}
  home();
 }catch{render('<h1>사건 파일을 열지 못했어요</h1><p>questions.json 위치를 확인하고 웹 서버에서 열어 주세요.</p><button class="big go" onclick="location.reload()">다시 시도</button>')}
}
init();
