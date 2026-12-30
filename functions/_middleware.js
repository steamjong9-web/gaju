// 잠긴 게임은 주소로 직접 들어가도 막는다. data.json의 lock.enabled를 읽어 판단한다.
let cache = { at: 0, locked: [] };
async function lockedPrefixes(url) {
  if (Date.now() - cache.at < 30000) return cache.locked;
  try {
    const r = await fetch(new URL('/data.json', url), { headers: { 'x-lock-check': '1' } });
    const d = await r.json();
    cache = { at: Date.now(), locked: (d.games || [])
      .filter(g => g.lock && g.lock.enabled && g.lock.hash && g.play && !/^https?:\/\//i.test(g.play))
      .map(g => '/' + g.play.replace(/^\//, '')) };
  } catch { cache.at = Date.now(); }
  return cache.locked;
}
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname;
  if (path === '/data.json' || path.startsWith('/api/') || path === '/' || path === '/index.html') return context.next();
  const locked = await lockedPrefixes(url);
  const hit = locked.some(p => path === p.replace(/\/$/, '') || path.startsWith(p.endsWith('/') ? p : p + '/') || path === p);
  if (!hit) return context.next();
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>잠긴 게임</title></head><body style="font-family:sans-serif;background:#0f172a;color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;margin:0"><div><div style="font-size:64px">🔒</div><h1>선생님이 잠가 둔 게임이에요</h1><p>수업 시간에 선생님이 열어 줄 거예요.</p><p><a href="/" style="color:#fbbf24">홈페이지로 가기</a></p></div></body></html>`,
    { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
