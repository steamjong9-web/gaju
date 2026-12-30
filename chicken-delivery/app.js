'use strict';
// 좌표는 0~9 격자 두 자리(x, y). 첫 항목은 치킨집, 나머지는 집.
const DATA = [
  ['별빛골목', '44 11 81 77 27 14'],
  ['달팽이마을', '09 22 63 91 85 37'],
  ['호떡언덕', '50 03 18 56 94 61'],
  ['반딧불동', '27 40 93 79 35 02'],
  ['은하수길', '55 10 71 93 88 48 16 03 32'],
  ['붕어빵거리', '00 24 51 80 97 69 46 19 05'],
  ['구름다리동', '91 82 54 21 03 07 38 66 99'],
  ['솜사탕마을', '36 11 40 72 95 77 58 29 06'],
  ['가로등공원', '64 30 92 86 69 47 18 04 22'],
  ['고양이골목', '18 01 33 60 81 95 74 56 39'],
  ['밤톨시장', '45 10 41 72 90 93 67 89 58 27 06'],
  ['노을빌라촌', '00 30 62 91 84 96 68 75 49 28 17'],
  ['풍선광장', '72 90 98 79 56 38 09 14 02 21 40'],
  ['우주떡볶이길', '29 05 12 31 60 82 94 87 66 48 37'],
  ['꿀벌아파트', '53 11 25 07 39 59 78 99 86 63 91'],
  ['도토리동산', '96 74 92 80 51 41 10 02 24 16 08'],
  ['무지개신도시', '44 00 20 50 81 93 96 78 59 39 07 15 23'],
  ['별똥별항구', '09 01 13 34 20 52 70 91 73 95 86 67 48'],
  ['미로주택단지', '50 22 04 36 17 29 55 68 89 97 74 82 61'],
  ['치킨왕국', '33 00 41 80 92 65 98 77 49 58 18 06 25']
];
const CELL = 100, SPEED = 250, HAND = 0.5, KEY = 'chickenDelivery.v1';
const pt = s => ({ x: +s[0], y: +s[1] });
const MAPS = DATA.map(([name, text]) => {
  const p = text.split(' ').map(pt);
  return { name, p, n: p.length - 1 };
});
const $ = id => document.getElementById(id);
const canvas = $('map'), ctx = canvas.getContext('2d');
const fx = $('confetti'), fxc = fx.getContext('2d');
const label = i => i ? String.fromCharCode(64 + i) + '집' : '치킨집';
const metres = (a, b) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * CELL;
const minutes = (d, houses) => (d / SPEED + houses * HAND).toFixed(1) + '분';
let records = {}, muted = false;
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  records = saved.records || {};
  muted = !!saved.muted;
} catch (e) { /* 저장소를 못 쓰면 기록 없이 진행 */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ records, muted })); } catch (e) { /* 무시 */ }
}
let cur = 0, map, route = [], state = 'pick', result = null, rider = null, arrived = new Set(), run = 0;

// 효과음 (Web Audio)
let audio;
function tone(freq, delay, length) {
  if (muted) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio = audio || new AC();
  if (audio.state === 'suspended') audio.resume();
  const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'triangle';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.18, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + length);
}
const click = () => tone(520, 0, 0.08);
const dingdong = () => { tone(988, 0, 0.25); tone(784, 0.16, 0.35); };
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.35));

// 거리 계산: order는 방문한 집 번호 배열
function total(order, back) {
  let d = 0, from = 0;
  for (const i of order) { d += metres(map.p[from], map.p[i]); from = i; }
  return back ? d + metres(map.p[from], map.p[0]) : d;
}
// Held-Karp: dp[방문 집합][마지막 집] = 최단 거리
function heldKarp() {
  const n = map.n, size = 1 << n, p = map.p;
  const dp = new Float64Array(size * n).fill(Infinity), prev = new Int8Array(size * n).fill(-1);
  for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = metres(p[0], p[j + 1]);
  for (let s = 1; s < size; s++) {
    for (let j = 0; j < n; j++) {
      const here = dp[s * n + j];
      if (here === Infinity) continue;
      for (let k = 0; k < n; k++) {
        if (s & (1 << k)) continue;
        const at = (s | (1 << k)) * n + k, d = here + metres(p[j + 1], p[k + 1]);
        if (d < dp[at]) { dp[at] = d; prev[at] = j; }
      }
    }
  }
  let s = size - 1, last = 0, best = Infinity;
  for (let j = 0; j < n; j++) {
    const d = dp[s * n + j] + metres(p[j + 1], p[0]);
    if (d < best) { best = d; last = j; }
  }
  const order = [];
  while (last >= 0) {
    order.unshift(last + 1);
    const before = prev[s * n + last];
    s ^= 1 << last;
    last = before;
  }
  return { order, dist: best };
}
function greedy() {
  const left = map.p.map((_, i) => i).slice(1), order = [];
  let from = 0;
  while (left.length) {
    left.sort((a, b) => metres(map.p[from], map.p[a]) - metres(map.p[from], map.p[b]) || a - b);
    from = left.shift();
    order.push(from);
  }
  return { order, dist: total(order, true) };
}
function makeHint(mine, best) {
  const path = [0, ...route, 0];
  let long = 0;
  for (let i = 1; i < path.length - 1; i++) {
    if (metres(map.p[path[i]], map.p[path[i + 1]]) > metres(map.p[path[long]], map.p[path[long + 1]])) long = i;
  }
  const longText = `가장 긴 구간은 ${label(path[long])} → ${label(path[long + 1])} (${metres(map.p[path[long]], map.p[path[long + 1]])}m)입니다.`;
  if (mine === best) return `최단 거리를 찾았습니다! ${longText}`;
  let gain = 0, from = 0, to = 0;
  for (let i = 0; i < route.length - 1; i++) {
    for (let j = i + 1; j < route.length; j++) {
      const flipped = [...route.slice(0, i), ...route.slice(i, j + 1).reverse(), ...route.slice(j + 1)];
      const save = mine - total(flipped, true);
      if (save > gain) { gain = save; from = i; to = j; }
    }
  }
  if (gain) return `${longText} ${from + 1}번째(${label(route[from])})부터 ${to + 1}번째(${label(route[to])})까지의 순서를 거꾸로 하면 ${gain}m 줄어듭니다.`;
  return `${longText} 가까운 집끼리 묶고, 치킨집에서 한 바퀴 도는 모양이 되도록 순서를 다시 생각해 보세요.`;
}

// 그리기: 내부 해상도 1080, 교차로 = PAD 36 + 칸 * 112
const size = 1080, PAD = 36, GAP = (size - PAD * 2) / 9;
const px = v => PAD + v * GAP;
const clamp = (v, m) => Math.max(m, Math.min(size - m, v));
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const load4 = name => { const i = new Image(); i.onload = () => draw(); i.src = `img/${name}.webp`; return i; };
const IMG = { town: load4('town_map'), shop: load4('chicken_shop'), house: load4('house_red'), bike: load4('scooter') };
const ready = i => i.complete && i.naturalWidth > 0;
const SCOOTER_FACES = 1; // scooter.webp가 오른쪽을 보고 있으면 1로 바꾸세요.
const eventsOn = () => $('events').checked;
let last = 0, toast = { text: '', until: 0 };
let bonus = 0, combo = 0, raining = false, passed = new Set(), detoured = false;
const tints = [];
function tinted(k) { // 지붕 색조: 한 번만 만들어 재사용
  if (!tints[k]) {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 188;
    const g = c.getContext('2d');
    g.filter = `hue-rotate(${[0, 40, 200, 290][k]}deg)`;
    g.drawImage(IMG.house, 0, 0, 200, 188);
    tints[k] = c;
  }
  return tints[k];
}
// 이벤트 위치는 맵마다 고정 (랜덤 아님)
function spots() {
  const n = map.n, used = new Set(map.p.map(p => p.x + ',' + p.y)), signals = [];
  for (let k = 0; signals.length < 2; k++) {
    const x = (cur * 3 + k * 7 + 2) % 10, y = (cur * 5 + k * 3 + 4) % 10, key = x + ',' + y;
    if (!used.has(key)) { used.add(key); signals.push({ x, y }); }
  }
  // 공사 구간: 치킨집에서 대각선 방향 첫 집 쪽으로 난 가로 한 칸
  const o = map.p[0], far = map.p.find((p, i) => i && p.x !== o.x && p.y !== o.y) || map.p[1];
  return { express: 1 + cur * 3 % n, work: { x: far.x > o.x ? o.x : o.x - 1, y: o.y }, signals };
}
const hits = (a, c, b) => {
  const w = spots().work;
  return [[a, c], [c, b]].some(([u, v]) => u.y === w.y && v.y === w.y && Math.min(u.x, v.x) <= w.x && Math.max(u.x, v.x) >= w.x + 1);
};
// 기본은 가로 먼저. 공사 구간은 길이가 같은 세로 먼저 길로 우회한다.
function corner(a, b) {
  const def = { x: b.x, y: a.y }, alt = { x: a.x, y: b.y };
  return eventsOn() && hits(a, def, b) && !hits(a, alt, b) ? alt : def;
}
function circle(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
function box(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
function poly(points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.fill();
}
function text(value, x, y, font, color) {
  ctx.fillStyle = color;
  ctx.font = `bold ${font}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}
function town() {
  if (ready(IMG.town)) return ctx.drawImage(IMG.town, 0, 0, size, size);
  box(0, 0, size, size, '#8fbf78');
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 9; j++) {
      const x = px(i) + 26, y = px(j) + 26, h = (i * 7 + j * 5 + cur) % 6;
      box(x, y + 8, 60, 52, '#00000030');
      box(x, y, 60, 52, ['#e9d8b4', '#d7b9c8', '#b9d3df', '#a7cf8d', '#e6c3a0', '#c9c3e0'][h]);
      if (h === 3) { circle(x + 22, y + 24, 15, '#f4a9c4'); circle(x + 42, y + 32, 12, '#f7bdd2'); }
      else box(x + 6, y + 6, 48, 20, ['#c96f63', '#8b6aa8', '#4f8ca8', '', '#c98a4b', '#6d77b8'][h]);
    }
  }
  for (let i = 0; i < 10; i++) {
    box(px(i) - 17, 0, 34, size, '#6d7280');
    box(0, px(i) - 17, size, 34, '#6d7280');
  }
}
function line(order, back, color, shift, width) {
  const path = [0, ...order];
  if (back) path.push(0);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (let k = 1; k < path.length; k++) {
    const a = map.p[path[k - 1]], b = map.p[path[k]], c = corner(a, b);
    ctx.beginPath();
    ctx.moveTo(px(a.x) + shift, px(a.y) + shift);
    ctx.lineTo(px(c.x) + shift, px(c.y) + shift);
    ctx.lineTo(px(b.x) + shift, px(b.y) + shift);
    ctx.stroke();
  }
}
function cars(t) {
  ['#e4576b', '#3f8fd2', '#fff4dc', '#9a72d6'].forEach((color, i) => {
    const flat = i % 2 === 0, lane = px([1, 8, 6, 3][i]) + 7, at = ((t * (0.04 + i * 0.008) + i * 0.27) % 1) * size;
    box(flat ? at : lane - 8, flat ? lane - 8 : at, flat ? 34 : 16, flat ? 16 : 34, color);
  });
}
function shop(x, y, t) {
  if (ready(IMG.shop)) ctx.drawImage(IMG.shop, x - 64, y - 84, 128, 122);
  else {
    box(x - 36, y - 24, 72, 52, '#ffd36b');
    poly([[x - 46, y - 22], [x, y - 58], [x + 46, y - 22]], '#c9303e');
    text('🍗', x, y + 4, 34, '#101a3a');
  }
  const sy = y > 180 ? y - 112 : y + 40, sx = Math.max(46, Math.min(size - 46, x));
  const glow = calm.matches || Math.floor(t * 3) % 5 ? 18 : 4;
  ctx.shadowColor = '#ff4fa3';
  ctx.shadowBlur = glow;
  box(sx - 44, sy, 88, 34, '#3a1540');
  text('치킨', sx, sy + 18, 27, '#ffd1ec');
  ctx.shadowBlur = 0;
}
function home(i, x, y) {
  if (ready(IMG.house)) ctx.drawImage(tinted(i % 4), x - 42, y - 52, 84, 79);
  else {
    box(x - 28, y - 10, 56, 38, '#fff4dc');
    poly([[x - 38, y - 8], [x, y - 44], [x + 38, y - 8]], ['#e4576b', '#d9822b', '#3f8fd2', '#9a72d6'][i % 4]);
  }
}
function events(t, s) {
  const w = s.work, x = px(w.x + 0.5), y = px(w.y);
  box(x - 36, y - 14, 72, 28, '#ffb000');
  for (let k = -30; k < 30; k += 24) poly([[x + k, y + 14], [x + k + 12, y - 14], [x + k + 24, y - 14], [x + k + 12, y + 14]], '#222');
  text('🚧', x, y - 28, 34, '#fff');
  s.signals.forEach((p, i) => {
    const gx = px(p.x) + 27, gy = px(p.y) - 30, green = passed.has(i) || Math.floor(t / 2 + i) % 2;
    box(gx - 3, gy, 6, 46, '#333');
    box(gx - 11, gy - 26, 22, 40, '#222');
    circle(gx, gy - 16, 7, green ? '#633' : '#ff5252');
    circle(gx, gy + 3, 7, green ? '#4dff88' : '#264');
  });
}
function bubble(x, y, label) {
  const bx = Math.max(4, Math.min(size - 134, x - 65)), by = y < 160 ? y + 34 : y - 108;
  box(bx, by, 130, 44, '#fff');
  text(label, bx + 65, by + 23, 25, '#101a3a');
}
function weather(t) {
  if (raining) {
    box(0, 0, size, size, '#0b1a4a66');
    if (calm.matches) return;
    ctx.strokeStyle = '#cfe6ffaa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const x = (i * 137) % size, y = (i * 89 + t * 900) % size;
      ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 24);
    }
    ctx.stroke();
  } else if (!calm.matches) {
    for (let i = 0; i < 24; i++) {
      const y = (i * 173 + t * (35 + i % 5 * 9)) % size;
      ctx.beginPath();
      ctx.fillStyle = '#ffc1d9dd';
      ctx.ellipse((i * 211 + Math.sin(t + i) * 40 + size) % size, y, 9, 5, t + i, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
function scooter(t) {
  const still = calm.matches;
  ctx.save();
  const lift = rider.jump || 0;
  ctx.translate(px(rider.x), px(rider.y) - 14 - lift - (still ? 0 : Math.abs(Math.sin(t * 16)) * 7));
  if (!still) ctx.rotate(rider.lean || 0);
  if (rider.face && rider.face !== SCOOTER_FACES) ctx.scale(-1, 1);
  if (rider.boost) circle(0, 8, 56, '#ffe56b88');
  if (ready(IMG.bike)) ctx.drawImage(IMG.bike, -48, -48, 96, 95);
  else text('🛵', 0, 0, 76, '#fff');
  ctx.restore();
}
function draw(now) {
  if (!map) return;
  const clock = now || performance.now(), t = calm.matches ? 0 : clock / 1000, on = eventsOn(), s = spots();
  town();
  cars(t);
  line(route, route.length === map.n, '#fff', -3, 17);
  line(route, route.length === map.n, '#ff6b35', -3, 10);
  if (result && $('showBest').checked) line(result.order, true, '#00a884', 8, 7);
  if (on) events(t, s);
  map.p.forEach((p, i) => {
    const x = px(p.x), y = px(p.y), order = route.indexOf(i) + 1;
    if (!i) return shop(clamp(x, 66), clamp(y, 86), t);
    circle(x, y + 8, 40, arrived.has(i) ? '#3df0b0aa' : order ? '#ff6b35aa' : '#ffffff66');
    home(i, x, y);
    box(x - 17, y + 12, 34, 32, '#fff');
    text(String.fromCharCode(64 + i), x, y + 29, 28, '#101a3a');
    if (order) {
      circle(clamp(x + 33, 23), clamp(y - 33, 23), 21, '#101a3a');
      text(order, clamp(x + 33, 23), clamp(y - 33, 23) + 1, 27, '#ffd36b');
    }
    if (arrived.has(i)) text('✅', x - 36, y - 32, 30, '#fff');
    if (on && i === s.express && !arrived.has(i)) {
      const ex = clamp(x, 42), ey = y > size - 80 ? y - 80 : y + 46;
      box(ex - 40, ey, 80, 30, '#d7263d');
      text('⚡급행', ex, ey + 16, 23, '#fff');
    }
  });
  const waiting = map.p.map((_, i) => i).filter(i => i && !route.includes(i));
  if (on && state === 'pick' && waiting.length) {
    const p = map.p[waiting[Math.floor(t / 2.5) % waiting.length]];
    bubble(px(p.x), px(p.y), '주문! 🍗');
  }
  if (rider) scooter(t);
  if (on) weather(t);
  if (on && combo >= 3 && state === 'ride') {
    ctx.strokeStyle = !calm.matches && Math.floor(t * 4) % 2 ? '#ffe56b' : '#ff4fa3';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, size - 18, size - 18);
    text(`🔥 콤보 피버 x${combo}`, size / 2, 70, 46, '#fff');
  }
  if (toast.until > clock) {
    box(size / 2 - 260, size - 100, 520, 64, '#101a3aee');
    text(toast.text, size / 2, size - 67, 34, '#ffd36b');
  }
}
function resize() { draw(); }
function ambient(now) {
  if (state !== 'ride' && !calm.matches && now - last > 41) { last = now; draw(now); }
  requestAnimationFrame(ambient);
}
function resetBonus() {
  bonus = combo = 0;
  raining = detoured = false;
  passed = new Set();
  toast = { text: '', until: 0 };
  $('bonus').textContent = eventsOn() ? '보너스 점수 0' : '이벤트 꺼짐';
}
function gain(points, why, now) {
  bonus += points;
  toast = { text: `${why} +${points}`, until: now + 1400 };
  $('bonus').textContent = `보너스 점수 ${bonus}`;
}
// 총 별과 왕관(최고 기록이 최적 거리와 같은 맵)
const optimal = [];
function crowned(i) {
  const rec = records[MAPS[i].name];
  if (!rec) return false;
  if (optimal[i] === undefined) {
    const keep = map;
    map = MAPS[i];
    optimal[i] = heldKarp().dist;
    map = keep;
  }
  return rec.dist === optimal[i];
}
function update(message) {
  const full = route.length === map.n, d = total(route, full), rec = records[map.name];
  $('dist').textContent = d + ' m';
  $('time').textContent = minutes(d, route.length);
  $('best').textContent = rec ? `${'★'.repeat(rec.stars)} ${rec.dist}m` : '없음';
  const busy = state === 'ride';
  $('events').disabled = busy;
  $('undo').disabled = $('reset').disabled = busy || !route.length;
  $('start').disabled = busy || state === 'done' || !full;
  $('result').hidden = state !== 'done';
  $('status').textContent = message || (full
    ? '복귀 구간까지 표시했습니다. 배달 시작을 누르세요.'
    : `방문할 집을 순서대로 누르세요. (${route.length}/${map.n})`);
  [...$('mapSelect').options].forEach((o, i) => {
    const m = MAPS[i], best = records[m.name];
    o.textContent = `${i + 1}. ${m.name} (${m.n}집) ${best ? '★'.repeat(best.stars) : ''}${crowned(i) ? ' 👑' : ''}`;
  });
  $('total').textContent = `총 별 ${MAPS.reduce((a, m) => a + (records[m.name] ? records[m.name].stars : 0), 0)}/60 · 👑 ${MAPS.filter((_, i) => crowned(i)).length}`;
  draw();
}
function clearResult() {
  run++;
  state = 'pick';
  result = rider = null;
  arrived = new Set();
  resetBonus();
  fxc.clearRect(0, 0, fx.width, fx.height);
}
function load(i) {
  cur = i;
  map = MAPS[i];
  route = [];
  clearResult();
  $('mapSelect').value = i;
  update();
}
function pick(i) {
  if (state !== 'pick' || i < 1 || i > map.n || route.includes(i)) return;
  route.push(i);
  click();
  update();
}

// 배달 연출: 두 직선(a → 꺾는 점 → b)을 따라 이동. 이벤트는 보너스와 연출만 바꾼다.
function ride() {
  if (state !== 'pick' || route.length !== map.n) return;
  state = 'ride';
  const id = ++run, path = [0, ...route, 0], s = spots();
  let leg = 0, gone = 0, prev = null, boostLeft = 0;
  rider = { ...map.p[0] };
  resetBonus();
  click();
  update('🛵 출발! 배달 중입니다.');
  function frame(now) {
    if (id !== run) return;
    const dt = prev === null ? 0 : Math.min(0.04, (now - prev) / 1000);
    prev = now;
    const on = eventsOn(), a = map.p[path[leg]], b = map.p[path[leg + 1]], c = corner(a, b);
    const l1 = Math.abs(c.x - a.x) + Math.abs(c.y - a.y), len = l1 + Math.abs(b.x - c.x) + Math.abs(b.y - c.y);
    gone = Math.min(len, gone + dt * (boostLeft > 0 ? 11 : 7));
    boostLeft -= dt;
    const [u, v, d] = gone < l1 ? [a, c, gone] : [c, b, gone - l1];
    const dx = Math.sign(v.x - u.x), dy = Math.sign(v.y - u.y);
    rider = { x: u.x + dx * d, y: u.y + dy * d, face: dx || rider.face, boost: boostLeft > 0 };
    const turn = l1 && len - l1 ? Math.max(0, 1 - Math.abs(gone - l1) / 0.6) : 0;
    rider.lean = turn * 0.4 * (Math.sign(b.x - a.x) * Math.sign(b.y - a.y));
    if (on) {
      const w = s.work;
      if (rider.y === w.y && rider.x > w.x && rider.x < w.x + 1) rider.jump = Math.sin((rider.x - w.x) * Math.PI) * 50;
      if (!detoured && hits(a, { x: b.x, y: a.y }, b) && c.x === a.x) { detoured = true; gain(30, '🚧 공사 우회', now); }
      s.signals.forEach((p, i) => {
        if (!passed.has(i) && Math.abs(rider.x - p.x) + Math.abs(rider.y - p.y) < 0.25) {
          passed.add(i);
          boostLeft = 0.7;
          gain(50, '🚦 부스터·황금 팁', now);
        }
      });
    }
    if (gone >= len) {
      const house = path[++leg];
      gone = 0;
      dingdong();
      if (house) {
        arrived.add(house);
        $('status').textContent = `🔔 딩동! ${label(house)} 도착`;
        if (on) {
          combo = len <= 4 ? combo + 1 : 1;
          if (combo >= 2) gain(10 * combo, `🔥 콤보 ${combo}`, now);
          if (raining) gain(20, '☔ 빗길 배달', now);
          if (house === s.express && leg <= Math.ceil(map.n / 3)) gain(100, '⚡ 급행 성공', now);
          if (!raining && leg >= Math.floor(map.n / 2)) {
            raining = true;
            toast = { text: '🌧️ 소나기가 내립니다!', until: now + 1400 };
          }
        }
      }
      if (leg === path.length - 1) { raining = false; return finish(); }
    }
    draw(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
function finish() {
  state = 'done';
  const mine = total(route, true), best = heldKarp(), g = greedy();
  result = best;
  const ratio = mine / best.dist;
  const stars = ratio <= 1.05 ? 3 : ratio <= 1.15 ? 2 : 1;
  const old = records[map.name];
  records[map.name] = {
    stars: Math.max(stars, old ? old.stars : 0),
    dist: Math.min(mine, old ? old.dist : Infinity)
  };
  save();
  $('stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars) + (mine === best.dist ? ' 👑' : '');
  $('compare').textContent = `내 경로 ${mine}m, 최적 ${best.dist}m (${ratio.toFixed(2)}배)`;
  $('hint').textContent = makeHint(mine, best.dist);
  const diff = g.dist - mine;
  $('greedy').textContent = `거리 ${g.dist}m, 시간 ${minutes(g.dist, map.n)}. ` +
    (diff > 0 ? `내 기록이 ${diff}m(${(diff / SPEED).toFixed(1)}분) 더 좋습니다.`
      : diff < 0 ? `탐욕법이 내 기록보다 ${-diff}m(${(-diff / SPEED).toFixed(1)}분) 짧습니다.`
        : '내 기록과 거리가 같습니다.');
  update('🏠 치킨집 복귀 완료! 결과를 확인하세요.');
  fanfare();
  confetti();
}
function confetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const id = run, w = fx.width = window.innerWidth, h = fx.height = window.innerHeight;
  const bits = Array.from({ length: 140 }, (_, i) => ({
    x: Math.random() * w, y: -Math.random() * h * 0.6, v: 2 + Math.random() * 4,
    c: ['#ffd36b', '#ff8a5c', '#5ee6c5', '#fff4dc'][i % 4]
  }));
  let count = 0;
  (function fall() {
    fxc.clearRect(0, 0, w, h);
    if (id !== run || count++ > 210) return;
    for (const b of bits) {
      b.y += b.v;
      b.x += Math.sin((count + b.v * 10) / 12);
      fxc.fillStyle = b.c;
      fxc.fillRect(b.x, b.y, 7, 11);
    }
    requestAnimationFrame(fall);
  })();
}

// 입력
canvas.addEventListener('click', e => {
  const box = canvas.getBoundingClientRect(), k = size / box.width, x = (e.clientX - box.left) * k, y = (e.clientY - box.top) * k;
  let near = 0, min = size * 0.06;
  for (let i = 1; i <= map.n; i++) {
    const d = Math.hypot(x - px(map.p[i].x), y - px(map.p[i].y));
    if (d < min) { min = d; near = i; }
  }
  pick(near);
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return;
  if (/^Key[A-L]$/.test(e.code)) pick(e.code.charCodeAt(3) - 64);
});
function edit(change) {
  if (state === 'ride') return;
  clearResult();
  change();
  click();
  update();
}
$('undo').onclick = () => edit(() => route.pop());
$('reset').onclick = () => edit(() => { route = []; });
$('start').onclick = ride;
$('showBest').onchange = () => draw();
$('events').onchange = () => { if (state === 'done') { rider = null; } resetBonus(); draw(); };
$('next').onclick = () => { click(); load((cur + 1) % MAPS.length); };
$('random').onclick = () => { click(); load((cur + 1 + Math.floor(Math.random() * (MAPS.length - 1))) % MAPS.length); };
$('mapSelect').onchange = e => load(+e.target.value);
function showMute() {
  $('mute').textContent = muted ? '🔇 음소거' : '🔊 소리 켬';
  $('mute').setAttribute('aria-pressed', muted);
}
$('mute').onclick = () => { muted = !muted; save(); showMute(); click(); };
MAPS.forEach((_, i) => $('mapSelect').add(new Option('', i)));
showMute();
load(0);
resize();
window.addEventListener('resize', resize);
requestAnimationFrame(ambient);
