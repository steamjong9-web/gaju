// 홈페이지·게임 켜기/끄기 상태 (D1 jong9-games의 store 테이블 사용)
// KV는 무료 쓰기 하루 1,000회를 다 쓰면 put이 예외를 던져 토글이 실패했다(2026-12-29).
// GET  /api/power?target=home|mil|reboot        -> { on: boolean }
// POST /api/power {password, target}     -> 비밀번호가 맞으면 해당 대상 상태를 뒤집고 { on } 반환
const KEYS = { home: "site:on", mil: "site:on:mil", reboot: "site:on:reboot" };
const keyOf = t => KEYS[t] || KEYS.home;
const SALT = "QNLhaTVRODEJ9Dp1SqRjMQ==";
const CHECK = "/bkiVF+dPGRm+iicnPlU4qCkfuM3NtpOkIuXa1XWwW0=";
// Cloudflare Workers WebCrypto PBKDF2는 100000회 초과 시 NotSupportedError(500/1101)를 던진다. 올리지 말 것.
const ITER = 100000;
const FAIL_KEY = "site:power-fail";

const unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const b64 = u => btoa(String.fromCharCode(...u));

async function verify(pw) {
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: unb64(SALT), iterations: ITER }, km, 256));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bits));
  return b64(digest) === CHECK;
}

const json = (o, status = 200) =>
  Response.json(o, { status, headers: {
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
  } });

// D1 우선, 없으면 예전 KV 값을 읽기만 한다(쓰기는 D1에만).
async function readVal(env, key) {
  if (env.DB) {
    const r = await env.DB.prepare("SELECT v FROM store WHERE k=?1").bind(key).first();
    if (r) return r.v;
  }
  if (env.COUNTER) {
    try { return await env.COUNTER.get(key); } catch { return null; }
  }
  return null;
}
async function writeVal(env, key, v) {
  await env.DB.prepare("INSERT INTO store(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2")
    .bind(key, v).run();
}
async function deleteVal(env, key) {
  await env.DB.prepare("DELETE FROM store WHERE k=?1").bind(key).run();
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
  } });
}

export async function onRequestGet({ env, request }) {
  const target = new URL(request.url).searchParams.get("target");
  const v = await readVal(env, keyOf(target));
  return json({ on: v !== "0" });
}

export async function onRequestPost({ env, request }) {
  if (!env.DB) return json({ error: "no-store" }, 503);
  let body = {};
  try { body = await request.json(); } catch {}
  // 실패 횟수는 "횟수:만료시각"으로 저장해 10분 뒤 자동 초기화 (KV TTL 대체)
  const rawFail = await readVal(env, FAIL_KEY);
  let fails = 0;
  if (rawFail) {
    const [n, exp] = String(rawFail).split(":");
    if (!exp || Number(exp) > Date.now()) fails = parseInt(n, 10) || 0;
  }
  if (fails >= 10) return json({ error: "locked" }, 429);
  let ok = false;
  try {
    ok = typeof body.password === "string" && body.password.length > 0 && await verify(body.password);
  } catch (e) {
    return json({ error: "verify-failed" }, 500);
  }
  if (!ok) {
    await writeVal(env, FAIL_KEY, (fails + 1) + ":" + (Date.now() + 600000));
    return json({ error: "bad-password" }, 401);
  }
  await deleteVal(env, FAIL_KEY);
  const key = keyOf(body.target);
  const cur = await readVal(env, key);
  const on = cur === "0"; // 꺼져 있었으면 켜고, 아니면 끈다
  await writeVal(env, key, on ? "1" : "0");
  return json({ on });
}
