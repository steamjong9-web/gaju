// Cloudflare Pages Function: /api/questions  (D1 바인딩 이름: DB → jong9-games)
const json = (d, s = 200) => Response.json(d, { status: s, headers: { 'Cache-Control': 'no-store' } });
const fail = (msg, s = 400) => json({ error: msg }, s);

const BAD = /씨발|시발|씨팔|ㅅㅂ|ㅆㅂ|병신|븅신|ㅂㅅ|ㅄ|지랄|ㅈㄹ|좆|존나|졸라\s|개새끼|새끼야|미친놈|미친년|닥쳐|꺼져|섹스|fuck|shit/;
const PRIVATE = /01\d[- .]?\d{3,4}[- .]?\d{4}|\b[1-3](0[1-9]|1\d)(0[1-9]|[1-4]\d)\b/;
const isBad = t => BAD.test(t.toLowerCase().replace(/시발(점|역)/g, '').replace(/[0-9~!@#$%^&*._\-]/g, ''));

let ready = false;
async function init(db) {
  if (ready) return;
  await db.batch([
    'CREATE TABLE IF NOT EXISTS q_rooms(code TEXT PRIMARY KEY, tkey TEXT, unit TEXT, created INTEGER)',
    'CREATE TABLE IF NOT EXISTS q_questions(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, unit TEXT, text TEXT, device TEXT, created INTEGER, pinned INTEGER DEFAULT 0, done INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0)',
    'CREATE INDEX IF NOT EXISTS q_code ON q_questions(code)',
    'CREATE TABLE IF NOT EXISTS q_likes(qid INTEGER, device TEXT, PRIMARY KEY(qid, device))'
  ].map(s => db.prepare(s)));
  ready = true;
}
const getRoom = (db, code) => db.prepare('SELECT * FROM q_rooms WHERE code=?').bind(code).first();

export async function onRequestGet({ request, env }) {
  const db = env.DB; await init(db);
  const u = new URL(request.url);
  const code = u.searchParams.get('code') || '', device = u.searchParams.get('device') || '';
  const room = await getRoom(db, code);
  if (!room) return fail('없는 방 코드예요.', 404);
  const teacher = request.headers.get('x-teacher-key') === room.tkey;
  const { results } = await db.prepare(
    `SELECT id, unit, text, created, pinned, done, deleted, device=?1 AS mine,
      (SELECT COUNT(*) FROM q_likes WHERE qid=q.id) AS likes,
      EXISTS(SELECT 1 FROM q_likes WHERE qid=q.id AND device=?1) AS liked
     FROM q_questions q WHERE code=?2 AND (deleted=0 OR (?3=0 AND device=?1))
     ORDER BY done, pinned DESC, likes DESC, id DESC`
  ).bind(device, code, teacher ? 1 : 0).all();
  return json({ unit: room.unit, teacher, list: results });
}

export async function onRequestPost({ request, env }) {
  const db = env.DB; await init(db);
  const b = await request.json().catch(() => null);
  if (!b) return fail('잘못된 요청이에요.');
  const now = Date.now(), unit = String(b.unit || '').trim().slice(0, 30) || '기타';
  const code = String(b.code || ''), device = String(b.device || '').slice(0, 64);

  if (b.action === 'create') {
    // 30일 지난 방은 정리
    const old = now - 30 * 864e5;
    await db.batch([
      'DELETE FROM q_likes WHERE qid IN (SELECT id FROM q_questions WHERE code IN (SELECT code FROM q_rooms WHERE created<?))',
      'DELETE FROM q_questions WHERE code IN (SELECT code FROM q_rooms WHERE created<?)',
      'DELETE FROM q_rooms WHERE created<?'
    ].map(s => db.prepare(s).bind(old)));
    const key = crypto.randomUUID();
    for (let i = 0; i < 30; i++) {
      const c = String(Math.floor(1000 + Math.random() * 9000));
      const r = await db.prepare('INSERT OR IGNORE INTO q_rooms VALUES(?,?,?,?)').bind(c, key, unit, now).run();
      if (r.meta.changes) return json({ code: c, key });
    }
    return fail('방을 만들지 못했어요. 다시 눌러 주세요.', 503);
  }

  const room = await getRoom(db, code);
  if (!room) return fail('없는 방 코드예요.', 404);

  if (b.action === 'ask') {
    const text = String(b.text || '').trim().slice(0, 200);
    if (!device || text.length < 2) return fail('질문을 두 글자 이상 써 주세요.');
    if (isBad(text)) return fail('고운 말로 바꿔서 보내 주세요.');
    if (PRIVATE.test(text)) return fail('학번이나 전화번호는 쓰지 않아요.');
    const r = await db.prepare(
      `INSERT INTO q_questions(code,unit,text,device,created) SELECT ?1,?2,?3,?4,?5
       WHERE NOT EXISTS(SELECT 1 FROM q_questions WHERE device=?4 AND code=?1 AND created>?5-10000)`
    ).bind(code, room.unit, text, device, now).run();
    return r.meta.changes ? json({ ok: true }) : fail('10초 뒤에 다시 보낼 수 있어요.', 429);
  }

  const id = Number(b.id);
  if (b.action === 'like') {
    if (!device) return fail('잘못된 요청이에요.');
    const q = await db.prepare('SELECT id FROM q_questions WHERE id=? AND code=? AND deleted=0').bind(id, code).first();
    if (!q) return fail('없는 질문이에요.', 404);
    const r = await db.prepare('DELETE FROM q_likes WHERE qid=? AND device=?').bind(id, device).run();
    if (!r.meta.changes) await db.prepare('INSERT OR IGNORE INTO q_likes VALUES(?,?)').bind(id, device).run();
    return json({ ok: true });
  }

  if (b.key !== room.tkey) return fail('교사만 할 수 있어요.', 403);
  if (b.action === 'unit') {
    await db.prepare('UPDATE q_rooms SET unit=? WHERE code=?').bind(unit, code).run();
    return json({ ok: true });
  }
  if (b.action === 'state' && ['pinned', 'done', 'deleted'].includes(b.field)) {
    await db.prepare(`UPDATE q_questions SET ${b.field}=? WHERE id=? AND code=?`).bind(b.value ? 1 : 0, id, code).run();
    return json({ ok: true });
  }
  return fail('알 수 없는 요청이에요.');
}
