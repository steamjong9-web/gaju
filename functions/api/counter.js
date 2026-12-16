export async function onRequestPost({ env, request }) {
  let body = {};
  try { body = await request.json(); } catch {}
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const keys = {
    todayViews: `views:${today}`,
    todayVisitors: `visitors:${today}`,
    totalViews: 'views:total',
    totalVisitors: 'visitors:total',
  };
  const cur = {};
  for (const [name, key] of Object.entries(keys)) {
    cur[name] = parseInt((await env.COUNTER.get(key)) || '0', 10) || 0;
  }
  cur.todayViews += 1;
  cur.totalViews += 1;
  if (body.newToday) cur.todayVisitors += 1;
  if (body.newEver) cur.totalVisitors += 1;
  for (const [name, key] of Object.entries(keys)) {
    await env.COUNTER.put(key, String(cur[name]));
  }
  return Response.json(cur, { headers: { 'cache-control': 'no-store' } });
}
