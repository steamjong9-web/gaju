// Cloudflare Pages Functions: /api/aidetective?action=login|answer|daily|score|rank  (D1 binding: DB)
const HEAD={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEAD});
const fail=(error,status=400)=>json({ok:false,error},status);
const kstDay=(ms=Date.now())=>new Date(ms+9*36e5).toISOString().slice(0,10);
const weekStart=()=>{const d=new Date(kstDay());return kstDay(d.getTime()-((d.getUTCDay()+6)%7)*864e5)};

// 학번에서 학년-반 자동 추출 (예: 1305 -> 1-3, 11005 -> 1-10, 011005 -> 1-10)
function parseCls(sid){
 if(/^\d{4}$/.test(sid))return `${+sid[0]}-${+sid.slice(1,2)}`;
 if(/^\d{5}$/.test(sid))return `${+sid[0]}-${+sid.slice(1,3)}`;
 if(/^\d{6}$/.test(sid))return `${+sid.slice(0,2)}-${+sid.slice(2,4)}`;
 return '기타';
}

const MAX_SCORE={full:3790,quick:1145,daily:545};

const setup=db=>db.batch([
 'CREATE TABLE IF NOT EXISTS aid_users(sid TEXT PRIMARY KEY,nick TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS aid_daily(sid TEXT,day TEXT,score INTEGER NOT NULL,PRIMARY KEY(sid,day))',
 'CREATE TABLE IF NOT EXISTS aid_answers(sid TEXT,qid TEXT,day TEXT,ok INTEGER NOT NULL,PRIMARY KEY(sid,qid,day))',
 'CREATE TABLE IF NOT EXISTS aid_scores(sid TEXT,mode TEXT,score INTEGER NOT NULL,day TEXT,PRIMARY KEY(sid,mode))'
].map(q=>db.prepare(q)));

// 학번은 처음 등록한 닉네임과 묶입니다.
async function user(db,b){
 const sid=String(b.sid??''),nick=String(b.nick??'').trim();
 if(!/^\d{4,6}$/.test(sid)||!/^[가-힣A-Za-z0-9_ ]{2,12}$/.test(nick))return{error:fail('학번 또는 닉네임 형식이 올바르지 않아요.')};
 await db.prepare('INSERT OR IGNORE INTO aid_users VALUES(?,?)').bind(sid,nick).run();
 const row=await db.prepare('SELECT nick FROM aid_users WHERE sid=?').bind(sid).first();
 if(row.nick!==nick)return{error:fail('이 학번은 다른 닉네임으로 등록돼 있어요. 선생님께 확인해 주세요.',409)};
 return{sid,cls:parseCls(sid)};
}

export async function onRequest({request,env}){
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:HEAD});
 if(!env.DB)return fail('D1 바인딩 DB가 설정되지 않았어요.',503);
 const url=new URL(request.url),action=url.searchParams.get('action'),db=env.DB;
 try{
  await setup(db);
  if(request.method==='GET'&&action==='rank'){
   const type=url.searchParams.get('type')||'full';
   const cls=url.searchParams.get('cls')||'all';
   if(!['full','quick','daily','week','acc'].includes(type))return fail('알 수 없는 랭킹 종류예요.');
   // 반 목록(현재 등록된 학생 학번 기준 자동 집계)
   const {results:urows}=await db.prepare('SELECT DISTINCT sid FROM aid_users').all();
   const clsSet=new Set();
   for(const r of urows)clsSet.add(parseCls(r.sid));
   const classes=[...clsSet].sort((a,b)=>{
    const [ag,ac]=a.split('-').map(Number),[bg,bc]=b.split('-').map(Number);
    if(Number.isNaN(ag))return 1;if(Number.isNaN(bg))return -1;
    return ag-bg||ac-bc;
   });

   let results=[];
   if(type==='full'||type==='quick'){
    const r=await db.prepare('SELECT u.sid,u.nick,s.score AS value,s.day FROM aid_scores s JOIN aid_users u USING(sid) WHERE s.mode=? ORDER BY value DESC,s.day ASC,u.nick ASC LIMIT 200').bind(type).all();
    results=r.results;
   }else if(type==='daily'){
    const r=await db.prepare('SELECT u.sid,u.nick,d.score AS value FROM aid_daily d JOIN aid_users u USING(sid) WHERE d.day=? ORDER BY value DESC,d.rowid ASC LIMIT 200').bind(kstDay()).all();
    results=r.results;
   }else if(type==='week'){
    const r=await db.prepare('SELECT u.sid,u.nick,COUNT(*) AS value FROM aid_answers a JOIN aid_users u USING(sid) WHERE a.day>=? GROUP BY a.sid ORDER BY value DESC,u.nick ASC LIMIT 200').bind(weekStart()).all();
    results=r.results;
   }else if(type==='acc'){
    const r=await db.prepare('SELECT u.sid,u.nick,ROUND(AVG(a.ok)*100,1) AS value,COUNT(*) AS cnt FROM aid_answers a JOIN aid_users u USING(sid) WHERE a.day>=? GROUP BY a.sid HAVING COUNT(*)>=10 ORDER BY value DESC,cnt DESC LIMIT 200').bind(weekStart()).all();
    results=r.results;
   }
   const rows=results
    .map(x=>({sid:x.sid,nick:x.nick,cls:parseCls(x.sid),value:x.value,day:x.day||null}))
    .filter(x=>cls==='all'||x.cls===cls)
    .slice(0,50);
   return json({ok:true,type,cls,classes,rows});
  }
  if(request.method!=='POST'||!['login','answer','daily','score'].includes(action))return fail('지원하지 않는 요청이에요.',404);
  const text=await request.text();
  if(text.length>1000)return fail('요청이 너무 커요.',413);
  let b;try{b=JSON.parse(text)}catch{return fail('JSON 형식이 아니에요.')}
  if(!b||typeof b!=='object')return fail('JSON 형식이 아니에요.');
  if(action==='answer'&&(typeof b.qid!=='string'||!b.qid||b.qid.length>64||typeof b.ok!=='boolean'))return fail('풀이 기록이 올바르지 않아요.');
  if(action==='daily'&&(b.day!==kstDay()||!Number.isInteger(b.score)||b.score<0||b.score>MAX_SCORE.daily))return fail('오늘 날짜의 올바른 점수만 제출할 수 있어요.');
  if(action==='score'){
   if(!['full','quick'].includes(b.mode)||!Number.isInteger(b.score)||b.score<0||b.score>MAX_SCORE[b.mode])return fail('올바른 모드 점수가 아니에요.');
  }
  const u=await user(db,b);
  if(u.error)return u.error;
  if(action==='answer')await db.prepare('INSERT OR IGNORE INTO aid_answers VALUES(?,?,?,?)').bind(u.sid,b.qid,kstDay(),b.ok?1:0).run();
  if(action==='daily'){
   await db.prepare('INSERT OR IGNORE INTO aid_daily VALUES(?,?,?)').bind(u.sid,b.day,b.score).run();
   const row=await db.prepare('SELECT score FROM aid_daily WHERE sid=? AND day=?').bind(u.sid,b.day).first();
   return json({ok:true,cls:u.cls,score:row.score});
  }
  if(action==='score'){
   const today=kstDay();
   await db.prepare('INSERT INTO aid_scores(sid,mode,score,day) VALUES(?,?,?,?) ON CONFLICT(sid,mode) DO UPDATE SET score=CASE WHEN excluded.score>aid_scores.score THEN excluded.score ELSE aid_scores.score END, day=CASE WHEN excluded.score>aid_scores.score THEN excluded.day ELSE aid_scores.day END').bind(u.sid,b.mode,b.score,today).run();
   const row=await db.prepare('SELECT score FROM aid_scores WHERE sid=? AND mode=?').bind(u.sid,b.mode).first();
   return json({ok:true,cls:u.cls,score:row.score});
  }
  return json({ok:true,cls:u.cls});
 }catch(e){console.error(e);return fail('서버 오류가 발생했어요.',500)}
}
