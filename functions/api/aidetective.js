// Cloudflare Pages Functions: /api/aidetective?action=login|answer|daily|rank  (D1 binding: DB)
const HEAD={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEAD});
const fail=(error,status=400)=>json({ok:false,error},status);
const kstDay=(ms=Date.now())=>new Date(ms+9*36e5).toISOString().slice(0,10);
const okDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&d<=kstDay()&&d>=kstDay(Date.now()-7*864e5);
const weekStart=()=>{const d=new Date(kstDay());return kstDay(d.getTime()-((d.getUTCDay()+6)%7)*864e5)};
const setup=db=>db.batch([
 'CREATE TABLE IF NOT EXISTS aid_users(sid TEXT PRIMARY KEY,nick TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS aid_daily(sid TEXT,day TEXT,score INTEGER NOT NULL,PRIMARY KEY(sid,day))',
 'CREATE TABLE IF NOT EXISTS aid_answers(sid TEXT,qid TEXT,day TEXT,ok INTEGER NOT NULL,PRIMARY KEY(sid,qid,day))',
 'CREATE TABLE IF NOT EXISTS aid_scores(sid TEXT,mode TEXT,day TEXT,score INTEGER NOT NULL)'
].map(q=>db.prepare(q)));

// 학번은 처음 등록한 닉네임과 묶입니다.
async function user(db,b){
 const sid=String(b.sid??''),nick=String(b.nick??'').trim();
 if(!/^\d{5}$/.test(sid)||!/^[가-힣A-Za-z0-9_ ]{2,12}$/.test(nick))return{error:fail('학번 또는 닉네임 형식이 올바르지 않아요.')};
 await db.prepare('INSERT OR IGNORE INTO aid_users VALUES(?,?)').bind(sid,nick).run();
 const row=await db.prepare('SELECT nick FROM aid_users WHERE sid=?').bind(sid).first();
 if(row.nick!==nick)return{error:fail('이 학번은 다른 닉네임으로 등록돼 있어요. 선생님께 확인해 주세요.',409)};
 return{sid};
}
const RANK={
 daily:["SELECT u.sid,u.nick,d.score AS value FROM aid_daily d JOIN aid_users u USING(sid) WHERE d.day=?1 AND (?2='' OR substr(u.sid,1,3)=?2) ORDER BY value DESC,d.rowid LIMIT 500",kstDay],
 week:["SELECT u.sid,u.nick,COUNT(*) AS value FROM aid_answers a JOIN aid_users u USING(sid) WHERE a.day>=?1 AND (?2='' OR substr(u.sid,1,3)=?2) GROUP BY a.sid ORDER BY value DESC LIMIT 500",weekStart],
 acc:["SELECT u.sid,u.nick,ROUND(AVG(a.ok)*100,1) AS value FROM aid_answers a JOIN aid_users u USING(sid) WHERE a.day>=?1 AND (?2='' OR substr(u.sid,1,3)=?2) GROUP BY a.sid HAVING COUNT(*)>=10 ORDER BY value DESC,COUNT(*) DESC LIMIT 500",weekStart],
 full:["SELECT u.sid,u.nick,MAX(s.score) AS value FROM aid_scores s JOIN aid_users u USING(sid) WHERE s.day>=?1 AND s.mode='full' AND (?2='' OR substr(u.sid,1,3)=?2) GROUP BY s.sid ORDER BY value DESC LIMIT 500",weekStart],
 quick:["SELECT u.sid,u.nick,MAX(s.score) AS value FROM aid_scores s JOIN aid_users u USING(sid) WHERE s.day>=?1 AND s.mode='quick' AND (?2='' OR substr(u.sid,1,3)=?2) GROUP BY s.sid ORDER BY value DESC LIMIT 500",weekStart]
};
export async function onRequest({request,env}){
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:HEAD});
 if(!env.DB)return fail('D1 바인딩 DB가 설정되지 않았어요.',503);
 const url=new URL(request.url),action=url.searchParams.get('action'),db=env.DB;
 try{
  await setup(db);
  if(request.method==='GET'&&action==='rank'){
   const r=RANK[url.searchParams.get('type')];
   if(!Array.isArray(r))return fail('알 수 없는 랭킹 종류예요.');
   const{results}=await db.prepare(r[0]).bind(r[1](),/^\d{3}$/.test(url.searchParams.get('cls'))?url.searchParams.get('cls'):'').all();
   const c=await db.prepare('SELECT DISTINCT substr(sid,1,3) AS c FROM aid_users ORDER BY c').all();
   return json({ok:true,rows:results.map(x=>({nick:x.nick,value:x.value,me:x.sid===url.searchParams.get('me')})),classes:c.results.map(x=>x.c)});
  }
  if(request.method!=='POST'||!['login','answer','daily','score'].includes(action))return fail('지원하지 않는 요청이에요.',404);
  const text=await request.text();
  if(text.length>1000)return fail('요청이 너무 커요.',413);
  let b;try{b=JSON.parse(text)}catch{return fail('JSON 형식이 아니에요.')}
  if(!b||typeof b!=='object')return fail('JSON 형식이 아니에요.');
  if(action==='answer'&&(typeof b.qid!=='string'||!b.qid||b.qid.length>64||typeof b.ok!=='boolean'))return fail('풀이 기록이 올바르지 않아요.');
  if(action==='daily'&&(!okDay(b.day)||!Number.isInteger(b.score)||b.score<0||b.score>545))return fail('최근 7일의 올바른 점수만 제출할 수 있어요.');
  if(action==='score'&&(!okDay(b.day)||!['full','quick'].includes(b.mode)||!Number.isInteger(b.score)||b.score<0||b.score>(b.mode==='full'?6390:1190)))return fail('점수가 올바르지 않아요.');
  const u=await user(db,b);
  if(u.error)return u.error;
  if(action==='answer')await db.prepare('INSERT OR IGNORE INTO aid_answers VALUES(?,?,?,?)').bind(u.sid,b.qid,kstDay(),b.ok?1:0).run();
  if(action==='score')await db.prepare('INSERT INTO aid_scores VALUES(?,?,?,?)').bind(u.sid,b.mode,b.day,b.score).run();
  if(action==='daily'){
   await db.prepare('INSERT OR IGNORE INTO aid_daily VALUES(?,?,?)').bind(u.sid,b.day,b.score).run();
   const row=await db.prepare('SELECT score FROM aid_daily WHERE sid=? AND day=?').bind(u.sid,b.day).first();
   return json({ok:true,score:row.score});
  }
  return json({ok:true});
 }catch(e){console.error(e);return fail('서버 오류가 발생했어요.',500)}
}
