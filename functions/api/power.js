// 홈페이지 켜기/끄기 상태 (KV COUNTER 네임스페이스 재사용)
// GET  /api/power            -> { on: boolean }
// POST /api/power {password} -> 비밀번호가 맞으면 상태를 뒤집고 { on } 반환
const SALT = "QNLhaTVRODEJ9Dp1SqRjMQ==";
const CHECK = "oFWoIYcan7H0gAiGCgBi2K6cFmO8kkdWrXcvHJyBDy4=";
const ITER = 310000;
const KEY = "site:on";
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
  Response.json(o, { status, headers: { "cache-control": "no-store" } });

export async function onRequestGet({ env }) {
  if (!env.COUNTER) return json({ on: true });
  const v = await env.COUNTER.get(KEY);
  return json({ on: v !== "0" });
}

export async function onRequestPost({ env, request }) {
  if (!env.COUNTER) return json({ error: "no-store" }, 503);
  let body = {};
  try { body = await request.json(); } catch {}
  const fails = parseInt((await env.COUNTER.get(FAIL_KEY)) || "0", 10) || 0;
  if (fails >= 10) return json({ error: "locked" }, 429);
  const ok = typeof body.password === "string" && body.password.length > 0 && await verify(body.password);
  if (!ok) {
    await env.COUNTER.put(FAIL_KEY, String(fails + 1), { expirationTtl: 600 });
    return json({ error: "bad-password" }, 401);
  }
  await env.COUNTER.delete(FAIL_KEY);
  const cur = await env.COUNTER.get(KEY);
  const on = cur === "0"; // 꺼져 있었으면 켜고, 아니면 끈다
  await env.COUNTER.put(KEY, on ? "1" : "0");
  return json({ on });
}
