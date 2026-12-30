'use strict';
/* ═══════════════════════════════════════════════════════════════
   치킨 배달 대작전 v7 — 16비트 도트 아케이드
   · 16비트 스프라이트 컷신(사장님 2프레임·라이더 캐치/놀람·손님·아파트 복도)
   · 한국 아파트 동 + 3D 디오라마 타워 · 라이벌 성격 3종 + 공정 경고
   · 컷신 3단계 단축(풀 800~860 / 콤보 480~520 / 피버 350ms 미니 배너)
   · 도트 미니게임 3종(3차선 질주 · 치킨 튀기기&포장 · 아파트 엘리베이터)
   · 누적 팁 성장(스쿠터 스킨 4종 · 칭호 5단계 · 시작 부스트 +1초)
   · 교육 카드(탐욕법 비교 + 라이벌 없었다면 전체 최적 경로)
   ═══════════════════════════════════════════════════════════════ */

/* ── 1. 데이터 & 상수 ───────────────────────────────────────── */
// 좌표는 0~9 격자 두 자리(x, y). 첫 항목은 치킨집(0), 나머지는 집(1..n).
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

const SIZE = 1080, PAD = 36, GAP = (SIZE - PAD * 2) / 9, CELL_M = 100;
const px = v => PAD + v * GAP;
const clamp = (v, m) => Math.max(m, Math.min(SIZE - m, v));
const KEY = 'chickenDelivery.v7';
const LEGACY_KEY = 'chickenDelivery.v6';   // v6 기록 호환 읽기 전용 (v6 키는 쓰지 않음)
const PLAYER_SPEED = 2.85;          // 격자 칸 / 초
const SCOOTER_FACES = -1;
const MAXQ = 6;
const pt = s => ({ x: +s[0], y: +s[1] });
const MAPS = DATA.map(([name, text]) => { const p = text.split(' ').map(pt); return { name, p, n: p.length - 1 }; });

/* 라이벌 성격 3종 — 스테이지 구간으로 결정 (1~6 / 7~13 / 14~20) */
const RIVALS = [
  { id: 'soft',   icon: '🐣', name: '순둥이',     style: 'soft',   speed: 1.80, pause: 0.90, hue: 200, color: '#38bdf8', badge: '#0c4a6e', ring: '#7dd3fc', desc: '가까운 집부터 차례로 · 급행 무시' },
  { id: 'hunter', icon: '⚡', name: '급행 사냥꾼', style: 'hunter', speed: 2.15, pause: 0.50, hue: 268, color: '#c084fc', badge: '#4c1d95', ring: '#d8b4fe', desc: '급행 최우선 · 급행 이동 1.15배속' },
  { id: 'king',   icon: '👑', name: '견제왕',     style: 'king',   speed: 2.45, pause: 0.25, hue: 318, color: '#fb7185', badge: '#881337', ring: '#fda4af', desc: '내 목표·예약 집 노림 · 2집 앞서면 추격 가속' }
];
const rivalTier = idx => (idx < 6 ? 0 : idx < 13 ? 1 : 2);
const HUNTER_EXP_MULT = 1.15;   // 급행 사냥꾼: 급행 향할 때
const KING_CHASE_MULT = 1.18;   // 견제왕: 내가 2집 앞서면 추격 가속
const KING_AHEAD = 2;

/* 성장 요소 — 누적 팁(totalTips) 해금. 보온통 +1은 CVRP 설계 보호를 위해 제외 */
const SKINS = [
  { id: 'red',    name: '빨강',   need: 0,    hue: 0,   sat: 1.00, bright: 1.00, color: '#e63946' },
  { id: 'yellow', name: '노랑',   need: 800,  hue: 46,  sat: 1.25, bright: 1.06, color: '#ffd166' },
  { id: 'teal',   name: '청록',   need: 2500, hue: 168, sat: 1.15, bright: 1.06, color: '#2dd4bf' },
  { id: 'neon',   name: '네온',   need: 5000, hue: 292, sat: 1.55, bright: 1.14, color: '#e879f9' }
];
const TITLES = [
  { name: '배달 새싹',    icon: '🌱', need: 0 },
  { name: '골목 대장',    icon: '🛵', need: 1500 },
  { name: '번개 라이더',  icon: '⚡', need: 4000 },
  { name: '치킨왕',       icon: '👑', need: 8000 },
  { name: '배달의 신',    icon: '🌟', need: 15000 }
];
const BOOST_NEED = 3000;        // 시작 부스트 +1초 해금 누적 팁
const BOOST_SEC = 1;            // 시작 부스트 +1초
const APT_NAMES = [101, 203, 305, 408];

const ORDER_MSGS = [
  '식기 전에 딱 왔어요!', '리뷰 별 5개!', '라이벌보다 빨랐다!', '뜨끈해서 최고다!',
  '치맥 파티 시작!', '소리 지르며 뛰어나옴!', '사장님 복 받으세요!', '오늘도 파이팅!',
  '무 추가 감사해요!', '이 집 치킨 맛집 인정!'
];

/* ── 2. DOM & 상태 ──────────────────────────────────────────── */
const $ = id => document.getElementById(id);
const canvas = $('map'), ctx = canvas.getContext('2d');
const wrap = $('wrap');
const cutCv = $('cutCanvas'), cctx = cutCv.getContext('2d');
const driveCv = $('driveCanvas'), dctx = driveCv.getContext('2d');
const fryCv = $('fryCanvas'), fctx = fryCv.getContext('2d');
const elevCv = $('elevCanvas'), ectx = elevCv.getContext('2d');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const letter = i => String.fromCharCode(64 + i);

let cur = 0, map = null, n = 0, cap = 3, timeLimit = 45, bonusSec = 3, tier = 0;
let mode = 'battle';                // 'battle' | 'solo'
let state = 'ready';                // 'ready' | 'playing' | 'over'
let miniOn = true;                  // 질주 미니게임 ON/OFF
let signals = [], work = null, expressIds = [], aptIds = new Set(), aptDong = {};
let orders = [];                    // orders[i] = { express, expState, deadline }
let deliveredBy = [];               // null | 'me' | 'rival'
let deliveredCount = 0;
let queue = [];
let player = null, rival = null;
let timeLeft = 0, gameTime = 0, score = 0, rivalScore = 0, combo = 0, maxCombo = 0;
let myDeliveries = 0, rivalDeliveries = 0, sessionTip = 0, totalTips = 0;
let boostUntil = 0, boostMult = 1.55;   // 급행 부스터
let turboUntil = 0, turboMult = 2.0;    // 미니게임 무사고 터보
let hitstopUntil = 0, flash = 0, flashColor = '255,255,255';
let lastLeader = null;
let cut = null, afterCut = null;
let drive = null;                        // 진행 중 미니게임(종류: drive·fry·elev)
let miniCount = { drive: 0, fry: 0, elev: 0 };
let driveCooldownUntil = 0;
let lastResult = null;
let toast = { text: '', until: 0 };
let particles = [], floaters = [], flyingBoxes = [], bubbles = {}, trail = [], pathLog = [];
let rivalWarn = {}, warnShown = {};      // rivalWarn: 표시 중 경고 / warnShown: 같은 집 1회 기록
let nextHeartbeat = 0, nextTick = 0, danger = false, heartPulse = 0;
let refillsDone = 0;
let warnLog = [], cutLog = [], miniLog = [];   // 검증용 기록(경고·컷신·미니게임)
let muted = false, records = {};
let skinId = 'red', boostEquip = false;  // 성장: 장착 스킨 · 시작 부스트 ON/OFF
let smoke = [];                          // 지도 스쿠터 배기 연기 파티클

try {
  const savedV7 = JSON.parse(localStorage.getItem(KEY) || 'null');
  const legacyV6 = savedV7 ? null : JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
  const saved = savedV7 || legacyV6 || {};
  records = saved.records || {};
  muted = !!saved.muted;
  totalTips = saved.totalTips || 0;
  if (saved.mode === 'solo' || saved.mode === 'battle') mode = saved.mode;
  if (typeof saved.stage === 'number') cur = Math.max(0, Math.min(MAPS.length - 1, saved.stage));
  if (typeof saved.miniOn === 'boolean') miniOn = saved.miniOn;
  if (savedV7) {
    if (SKINS.some(k => k.id === savedV7.skin)) skinId = savedV7.skin;
    boostEquip = !!savedV7.boost;
  } else if (legacyV6) {
    boostEquip = totalTips >= BOOST_NEED;   // v6 기록 이어받기 (v6 키는 수정하지 않음)
  }
  if (totalTips < skinOf(skinId).need) skinId = 'red';
  if (totalTips < BOOST_NEED) boostEquip = false;
} catch (e) { /* 저장소 사용 불가 */ }

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ records, muted, totalTips, mode, stage: cur, miniOn, skin: skinId, boost: boostEquip }));
  } catch (e) { /* 무시 */ }
}

/* ── 3. 효과음 (Web Audio · 8비트 칩튠) ─────────────────────── */
let audio = null;
function tone(freq, delay, length, type = 'triangle', vol = 0.15, slideTo = null) {
  if (muted) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    audio = audio || new AC();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + delay;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + length);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + length + 0.02);
  } catch (e) { /* 무시 */ }
}
const vibrate = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
const sfxSelect = k => { tone(440 + Math.min(k, 8) * 42, 0, 0.07, 'square', 0.06); vibrate(8); };
const sfxUndo = () => { tone(360, 0, 0.07, 'square', 0.05, 240); };
const sfxPickup = c => { for (let i = 0; i < c; i++) tone(330 + i * 95, i * 0.065, 0.09, 'square', 0.07, 560 + i * 80); vibrate([10, 20, 10]); };
const sfxDrop = c => { const sh = Math.pow(1.06, Math.min(c, 8)); tone(988 * sh, 0, 0.16, 'square', 0.08); tone(784 * sh, 0.09, 0.22, 'square', 0.08); vibrate(20); };
const sfxExpressOk = () => { [659, 880, 1175, 1319].forEach((f, i) => tone(f, i * 0.06, 0.18, 'square', 0.08)); vibrate([15, 25, 40]); };
const sfxExpressMiss = () => { tone(300, 0, 0.2, 'sawtooth', 0.07, 170); tone(220, 0.18, 0.25, 'sawtooth', 0.06, 140); };
const sfxBoost = () => { tone(420, 0, 0.2, 'square', 0.06, 1180); };
const sfxHorn = () => { tone(196, 0, 0.11, 'sawtooth', 0.09); tone(165, 0.13, 0.14, 'sawtooth', 0.09); vibrate([30, 25, 30]); };
const sfxFever = () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.055, 0.2, 'square', 0.08)); vibrate([20, 30, 20, 30]); };
const sfxSteal = () => { tone(420, 0, 0.12, 'sawtooth', 0.07, 300); tone(300, 0.1, 0.16, 'sawtooth', 0.06, 200); };
const sfxStealClose = () => { [392, 370, 311, 262].forEach((f, i) => tone(f, i * 0.09, 0.2, 'sawtooth', 0.07)); vibrate([30, 40, 60]); };
const sfxAlert = () => { tone(1040, 0, 0.05, 'square', 0.035); tone(1040, 0.11, 0.05, 'square', 0.035); };
const sfxReverseWin = () => { [523, 659, 880, 1047].forEach((f, i) => tone(f, i * 0.05, 0.16, 'square', 0.08)); };
const sfxReverseLose = () => { [440, 330, 262].forEach((f, i) => tone(f, i * 0.07, 0.16, 'sawtooth', 0.07)); };
const sfxTick = urgent => tone(urgent ? 1500 : 1150, 0, 0.035, 'square', 0.035);
const sfxHeart = () => { tone(74, 0, 0.14, 'sine', 0.26, 42); tone(62, 0.22, 0.12, 'sine', 0.2, 38); };
const sfxGo = () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.2, 'square', 0.07)); };
const sfxWin = () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.3, 'triangle', 0.15)); vibrate([25, 35, 25, 35, 80]); };
const sfxLose = () => { [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.14, 0.3, 'triangle', 0.12)); };
const sfxCut = () => { tone(880, 0, 0.05, 'square', 0.05); tone(1175, 0.05, 0.06, 'square', 0.05); };
const sfxTurbo = () => { [392, 523, 659, 880, 1175].forEach((f, i) => tone(f, i * 0.05, 0.2, 'square', 0.08)); vibrate([15, 25, 15, 25]); };
const sfxCrash = () => { tone(220, 0, 0.25, 'sawtooth', 0.1, 70); tone(140, 0.05, 0.3, 'square', 0.07, 60); vibrate([60, 30, 60]); };
const sfxDriveStart = () => { tone(220, 0, 0.3, 'sawtooth', 0.07, 660); tone(660, 0.28, 0.1, 'square', 0.06); };
const sfxCoin = () => { tone(1319, 0, 0.07, 'square', 0.07); tone(1760, 0.06, 0.12, 'square', 0.07); };
const sfxAlert2 = () => { [1240, 0, 1240, 0, 1240].forEach((f, i) => { if (f) tone(f, i * 0.09, 0.07, 'square', 0.05); }); tone(620, 0.27, 0.16, 'sawtooth', 0.05, 400); vibrate([40, 30, 40, 30, 80]); };
const sfxFryHit = g => { [784, 988, 1319].forEach((f, i) => tone(f * (g ? 1 : 0.84), i * 0.045, 0.1, 'square', 0.07)); vibrate(14); };
const sfxFryPerfect = () => { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, i * 0.05, 0.16, 'square', 0.08)); vibrate([20, 30, 50]); };
const sfxFryMiss = () => { tone(240, 0, 0.16, 'sawtooth', 0.07, 130); };
const sfxElevPress = () => { tone(1320, 0, 0.06, 'square', 0.07); vibrate(10); };
const sfxElevWrong = () => { tone(180, 0, 0.12, 'square', 0.08); tone(150, 0.1, 0.14, 'square', 0.07); vibrate(30); };
const sfxElevOpen = () => { tone(360, 0, 0.5, 'triangle', 0.06, 520); [659, 880, 1175, 1568].forEach((f, i) => tone(f, 0.18 + i * 0.055, 0.2, 'square', 0.075)); vibrate([15, 25, 15, 40]); };
const sfxElevFail = () => { [392, 330, 262].forEach((f, i) => tone(f, i * 0.1, 0.18, 'triangle', 0.08)); };

/* ── 3-b. 성장 도우미 ─────────────────────────────────────── */
function skinOf(id) { return SKINS.find(k => k.id === id) || SKINS[0]; }
function skinUnlocked(id) { return totalTips >= skinOf(id).need; }
function titleOf(tips) { let curT = TITLES[0]; for (const t of TITLES) if (tips >= t.need) curT = t; return curT; }
function boostUnlocked() { return totalTips >= BOOST_NEED; }
function boostActive() { return boostEquip && boostUnlocked(); }

/* ── 4. 이미지 에셋 ─────────────────────────────────────────── */
const load4 = name => { const i = new Image(); i.onload = () => { if (state === 'ready') draw(performance.now()); }; i.src = (window.EMBED&&EMBED[name])||`img/${name}.webp`; return i; };
const IMG = { town: load4('town_map'), shop: load4('chicken_shop'), house: load4('house_red'), bike: load4('scooter') };
const PIMG = {
  shopBg: load4('pixel_shop_bg'), doorBg: load4('pixel_door_bg'), skyline: load4('pixel_skyline'),
  street: [load4('pixel_street_a'), load4('pixel_street_b'), load4('pixel_street_c')],
  aptBg: load4('pixel_apt_bg'), streetBg: load4('pixel_street_bg'), fryBg: load4('pixel_fry_bg'), elevBg: load4('pixel_elev_bg')
};
/* v7 16비트 도트 스프라이트 (마젠타 크로마키 → NEAREST 다운샘플 → 알파 WebP) */
const SPT = {
  ownerHold: load4('owner_hold'), ownerThrow: load4('owner_throw'), riderCatch: load4('rider_catch'), riderShock: load4('rider_shock'),
  customer: load4('customer_hand'),
  scooterS: load4('scooter_straight'), scooterL: load4('scooter_left'), scooterR: load4('scooter_right'),
  taxiBlue: load4('taxi_blue'), taxiOrange: load4('taxi_orange'), bus: load4('bus'), cat: load4('cat'),
  apt: load4('apartment_tower')
};
const ready = i => i.complete && i.naturalWidth > 0;

const tints = [];
function tinted(k) {
  if (!tints[k]) {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 188;
    const g = c.getContext('2d');
    g.filter = `hue-rotate(${[0, 42, 198, 286][k]}deg)`;
    g.drawImage(IMG.house, 0, 0, 200, 188);
    tints[k] = c;
  }
  return tints[k];
}
const rivalSprites = {};
function getRivalSprite(t) {
  const ti = t == null ? tier : t;
  if (rivalSprites[ti]) return rivalSprites[ti];
  const R = RIVALS[ti];
  const c = document.createElement('canvas');
  c.width = 180; c.height = 178;
  const g = c.getContext('2d');
  g.filter = `hue-rotate(${R.hue}deg) saturate(1.35) brightness(1.05)`;
  g.drawImage(IMG.bike, 0, 0, 180, 178);
  rivalSprites[ti] = c;
  return c;
}
const skinSprites = {};
function getSkinSprite(id) {
  const k = skinOf(id);
  if (k.id === 'red') return IMG.bike;
  if (skinSprites[k.id]) return skinSprites[k.id];
  const c = document.createElement('canvas');
  c.width = 180; c.height = 178;
  const g = c.getContext('2d');
  g.filter = `hue-rotate(${k.hue}deg) saturate(${k.sat}) brightness(${k.bright})`;
  g.drawImage(IMG.bike, 0, 0, 180, 178);
  skinSprites[k.id] = c;
  return c;
}
const pixRivalSprites = {};
function getPixRival(t) {      // 스틸 컷신용 픽셀 라이더(성격 색조)
  const ti = t == null ? tier : t;
  if (pixRivalSprites[ti]) return pixRivalSprites[ti];
  const R = RIVALS[ti];
  const c = document.createElement('canvas');
  c.width = 56; c.height = 59;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.filter = `hue-rotate(${R.hue}deg) saturate(1.3) brightness(1.05)`;
  g.drawImage(SPT.riderCatch, 0, 0);
  pixRivalSprites[ti] = c;
  return c;
}

/* ── 5. 기본 드로잉 헬퍼 ────────────────────────────────────── */
function circle(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function box(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
function rrect(x, y, w, h, r, fill, stroke, lw = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function text(value, x, y, font, color) {
  ctx.fillStyle = color;
  ctx.font = `900 ${font}px system-ui, "Apple SD Gothic Neo", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}
function drawBubble(x, y, str, bg = '#fff', fg = '#101a3a') {
  ctx.font = '800 21px system-ui, "Apple SD Gothic Neo", sans-serif';
  const w = Math.max(136, ctx.measureText(str).width + 28);
  const bx = Math.max(6, Math.min(SIZE - w - 6, x - w / 2));
  const by = y < 170 ? y + 44 : y - 122;
  rrect(bx, by, w, 40, 14, bg, '#101a3a55', 2);
  text(str, bx + w / 2, by + 21, 21, fg);
}
function letterBadge(x, y, ch, size = 25) {
  rrect(x - 17, y + 12, 34, 30, 8, '#fff', '#101a3a55', 2);
  text(ch, x, y + 28, size, '#101a3a');
}

/* ── 6. 스테이지 준비 ───────────────────────────────────────── */
const distU = (i, j) => Math.abs(map.p[i].x - map.p[j].x) + Math.abs(map.p[i].y - map.p[j].y);

function gridSpots() {
  const used = new Set(map.p.map(p => p.x + ',' + p.y));
  const sigs = [];
  for (let k = 0; sigs.length < 2 && k < 80; k++) {
    const x = (cur * 3 + k * 7 + 2) % 10, y = (cur * 5 + k * 3 + 4) % 10;
    const key = x + ',' + y;
    if (!used.has(key)) { used.add(key); sigs.push({ x, y, phase: (k * 2.3 + cur * 1.7) % 5.8 }); }
  }
  let wk = null;
  for (let k = 0; wk === null && k < 400; k++) {
    const x = (cur * 3 + k * 3 + 5) % 9, y = (cur * 7 + k * 5 + 1) % 10;
    const key = x + ',' + y, key2 = (x + 1) + ',' + y;
    if (!used.has(key) && !used.has(key2)) { used.add(key); wk = { x, y }; }
  }
  return { signals: sigs, work: wk };
}

function makeMover(x, y) {
  return {
    x, y, waypoints: [], target: null, facing: 1, traveled: 0, load: 0,
    sigCool: [0, 0], workCool: 0, miniUntil: 0, slowUntil: 0,
    demoLast: 0, demoWait: 0
  };
}

function pickApartments(idx, nn) {
  // 스테이지당 1~3곳, 큰 동네일수록 많아짐 (5집:1 · 8집:2 · 10집:2 · 12집:3)
  const count = nn <= 5 ? 1 : nn <= 9 ? 2 : nn <= 10 ? 2 : 3;
  const set = new Set(), dong = {};
  let k = 0, d = 0;
  while (set.size < Math.min(count, nn) && k < 80) {
    const id = 1 + ((idx * 5 + k * 7 + 3) % nn);
    if (!set.has(id)) { set.add(id); dong[id] = APT_NAMES[d % APT_NAMES.length]; d++; }
    k++;
  }
  return { set, dong };
}

function setupStage(idx) {
  cur = idx; map = MAPS[idx]; n = map.n;
  cap = n <= 5 ? 3 : 4;
  timeLimit = n <= 5 ? 45 : n <= 9 ? 60 : n <= 10 ? 75 : 90;
  bonusSec = n <= 9 ? 3 : 2;
  tier = rivalTier(idx);
  const sp = gridSpots();
  signals = sp.signals; work = sp.work;
  const ap = pickApartments(idx, n);
  aptIds = ap.set; aptDong = ap.dong;

  orders = new Array(n + 1).fill(null);
  const expCount = n <= 5 ? 1 : n <= 10 ? 2 : 3;
  expressIds = [];
  for (let k = 0; k < expCount; k++) expressIds.push(1 + ((idx * 3 + k) % n));
  expressIds.sort((a, b) => distU(0, a) - distU(0, b));
  for (let i = 1; i <= n; i++) orders[i] = { express: false, expState: 'none', deadline: 0 };
  expressIds.forEach((id, k) => {
    const d = distU(0, id);
    orders[id].express = true;
    orders[id].expState = 'live';
    orders[id].deadline = 2.9 + (d / PLAYER_SPEED) * 1.9 + k * 3.2;
  });

  resetRound();
  state = 'ready';
  cut = null; afterCut = null; $('cutscene').hidden = true;
  $('result').hidden = true;
  $('startOverlay').hidden = false;
  hudCache = {};
  renderStageStrip();
  updateStageUI();
  updateHUD();
  $('status').innerHTML = '준비됐으면 <b>🚀 대전 시작!</b>을 누르세요. 시작하자마자 타이머가 흐릅니다!';
  save();
  draw(performance.now());
}

function resetRound() {
  deliveredBy = new Array(n + 1).fill(null);
  deliveredCount = 0; queue = [];
  timeLeft = timeLimit; gameTime = 0;
  score = 0; rivalScore = 0; combo = 0; maxCombo = 0;
  myDeliveries = 0; rivalDeliveries = 0; sessionTip = 0;
  boostUntil = 0; turboUntil = 0; hitstopUntil = 0; flash = 0;
  lastLeader = null; lastResult = null; rivalWarn = {}; warnShown = {}; smoke = [];
  particles = []; floaters = []; flyingBoxes = []; bubbles = {}; trail = [];
  toast = { text: '', until: 0 };
  danger = false; heartPulse = 0; nextHeartbeat = 0; nextTick = 0;
  refillsDone = 0;
  warnLog = []; cutLog = []; miniLog = [];
  miniCount = { drive: 0, fry: 0, elev: 0 };
  drive = null; driveCooldownUntil = 0;
  $('driveGame').hidden = true; $('fryGame').hidden = true; $('elevGame').hidden = true;
  cut = null; afterCut = null; $('cutscene').hidden = true;
  for (let i = 1; i <= n; i++) orders[i].expState = orders[i].express ? 'live' : 'none';
  const shop = map.p[0];
  player = makeMover(shop.x, shop.y); player.load = cap; player.tilt = 0; player.tiltTarget = 0;
  const T = RIVALS[tier];
  rival = makeMover(shop.x, shop.y);
  Object.assign(rival, { load: cap, speed: T.speed, pause: T.pause, style: T.style, thinkUntil: Infinity });
  pathLog = [{ x: shop.x, y: shop.y }];
  wrap.classList.remove('shake', 'fever');
}

/* ── 7. 최적 경로 솔버 (Held-Karp TSP + CVRP DP) ────────────── */
let optCache = { key: '', data: null };
function solveOptimal(ids) {
  const nn = ids.length;
  if (!nn) return { dist: 0, trips: [] };
  const nodeOf = k => (k === 0 ? 0 : ids[k - 1]);
  const total = 1 << nn, INF = 1e9;
  const D = Array.from({ length: nn + 1 }, () => new Float64Array(nn + 1));
  for (let i = 0; i <= nn; i++) for (let j = 0; j <= nn; j++) D[i][j] = distU(nodeOf(i), nodeOf(j));
  const pc = new Int8Array(total);
  for (let m = 1; m < total; m++) pc[m] = pc[m >> 1] + (m & 1);
  const hk = new Array(total).fill(null);
  const hkp = new Array(total).fill(null);
  const tcost = new Float64Array(total).fill(INF);
  for (let mask = 1; mask < total; mask++) {
    if (pc[mask] > cap) continue;
    const arr = new Float64Array(nn).fill(INF), pr = new Int8Array(nn).fill(-1);
    if (pc[mask] === 1) {
      const j = 31 - Math.clz32(mask & -mask);
      arr[j] = D[0][j + 1];
    } else {
      for (let j = 0; j < nn; j++) {
        if (!(mask & (1 << j))) continue;
        const pm = mask ^ (1 << j), parr = hk[pm];
        let best = INF, bk = -1;
        for (let k = 0; k < nn; k++) {
          if (!(pm & (1 << k))) continue;
          const v = parr[k] + D[k + 1][j + 1];
          if (v < best) { best = v; bk = k; }
        }
        arr[j] = best; pr[j] = bk;
      }
    }
    let bc = INF;
    for (let j = 0; j < nn; j++) if (mask & (1 << j)) bc = Math.min(bc, arr[j] + D[j + 1][0]);
    hk[mask] = arr; hkp[mask] = pr; tcost[mask] = bc;
  }
  const dp = new Float64Array(total).fill(INF);
  const choice = new Int32Array(total).fill(0);
  dp[0] = 0;
  for (let mask = 1; mask < total; mask++) {
    const b = mask & -mask, rest = mask ^ b;
    let best = INF, bs = 0;
    let sub = rest;
    while (true) {
      if (pc[sub] <= cap - 1) {
        const S = sub | b;
        const v = dp[mask ^ S] + tcost[S];
        if (v < best) { best = v; bs = S; }
      }
      if (sub === 0) break;
      sub = (sub - 1) & rest;
    }
    dp[mask] = best; choice[mask] = bs;
  }
  const trips = [];
  let mask = total - 1;
  while (mask) {
    const S = choice[mask];
    let best = INF, endJ = -1;
    for (let j = 0; j < nn; j++) if (S & (1 << j)) {
      const v = hk[S][j] + D[j + 1][0];
      if (v < best) { best = v; endJ = j; }
    }
    const order = [];
    let m = S, j = endJ;
    while (j >= 0) {
      order.unshift(nodeOf(j + 1));
      const pj = hkp[m][j];
      m ^= (1 << j);
      j = pj;
    }
    trips.push(order);
    mask ^= S;
  }
  return { dist: dp[total - 1], trips };
}
function getOptimal() {
  const ids = [];
  for (let i = 1; i <= n; i++) ids.push(i);
  const key = cur + '|' + cap + '|' + ids.join(',');
  if (optCache.key === key && optCache.data) return optCache.data;
  const data = solveOptimal(ids);
  optCache = { key, data };
  return data;
}

/* ── 8. 이동 엔진 (격자 도로 주행) ──────────────────────────── */
function pushWp(pts, p) {
  const L = pts[pts.length - 1];
  if (L && L.x === p.x && L.y === p.y) return;
  pts.push({ x: p.x, y: p.y });
}
function planPath(m, ti) {
  const t = map.p[ti];
  const pts = [];
  let from;
  if (m.waypoints.length) { from = m.waypoints[0]; pts.push({ x: from.x, y: from.y }); }
  else from = { x: m.x, y: m.y };
  pushWp(pts, { x: t.x, y: from.y });
  pushWp(pts, { x: t.x, y: t.y });
  while (pts.length && Math.abs(pts[0].x - m.x) < 1e-9 && Math.abs(pts[0].y - m.y) < 1e-9) pts.shift();
  m.waypoints = pts;
  m.target = ti;
}
function advance(m, distAmt) {
  let rem = distAmt;
  while (rem > 1e-12 && m.waypoints.length) {
    const wp = m.waypoints[0];
    const dx = wp.x - m.x, dy = wp.y - m.y;
    const d = Math.abs(dx) + Math.abs(dy);
    if (d < 1e-9) { m.waypoints.shift(); continue; }
    if (Math.abs(dx) > 1e-9) m.facing = dx > 0 ? 1 : -1;
    if (d <= rem) {
      m.x = wp.x; m.y = wp.y; rem -= d; m.traveled += d; m.waypoints.shift();
    } else {
      m.x += (dx / d) * rem; m.y += (dy / d) * rem; m.traveled += rem; rem = 0;
    }
  }
  return m.waypoints.length === 0;
}
function feverActive() { return combo >= 3; }
function playerMult() {
  let m = 1;
  if (feverActive()) m *= 1.25;
  if (gameTime < boostUntil) m *= boostMult;
  if (gameTime < turboUntil) m *= turboMult;
  else if (gameTime < player.miniUntil) m *= 1.25;
  if (gameTime < player.slowUntil) m *= 0.5;
  return m;
}

function syncPlayerTarget() {
  if (state !== 'playing') return;
  if (!queue.length) {
    if (player.target !== null) {
      player.target = null;
      if (player.waypoints.length > 1) player.waypoints = [player.waypoints[0]];
      if (player.waypoints.length === 1 && Math.abs(player.waypoints[0].x - player.x) < 1e-9 && Math.abs(player.waypoints[0].y - player.y) < 1e-9) player.waypoints = [];
    }
    return;
  }
  const t = queue[0];
  if (player.target === t) return;
  planPath(player, t);
  if (!player.waypoints.length) { onPlayerArriveNode(t, performance.now()); return; }
  maybeStartDrive(t, performance.now());
}

/* ── 9. 게임 시작 & 입력 ────────────────────────────────────── */
function startGame() {
  if (state !== 'ready') return;
  resetRound();
  state = 'playing';
  $('startOverlay').hidden = true;
  $('result').hidden = true;
  const now = performance.now();
  rival.thinkUntil = gameTime + 0.55 + RIVALS[tier].pause;
  nextHeartbeat = gameTime; nextTick = gameTime;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  sfxGo();
  spawnFloater(px(map.p[0].x), px(map.p[0].y) - 104, '출발!! 🛵💨', '#ffd36b', true);
  if (boostActive()) {
    timeLeft += BOOST_SEC;
    spawnFloater(SIZE / 2, 190, `🚀 시작 부스트 +${BOOST_SEC}초!`, '#7dd3fc', true);
  }
  $('status').textContent = '⏱ 시작! 집을 누르면 즉시 출발! 빨간 ⚡급행 주문부터 노려보세요!';
  updateHUD();
}

function fxToast(str) { toast = { text: str, until: performance.now() + 1300 }; }

function tapNode(i) {
  if (state !== 'playing' || cut || drive) return;
  if (i === 0) {
    const qi = queue.indexOf(0);
    if (qi >= 0) { queue.splice(qi, 1); sfxUndo(); syncPlayerTarget(); updateHUD(); return; }
    const pendingHouses = queue.filter(v => v > 0 && !deliveredBy[v]).length;
    if (player.load - pendingHouses >= cap) { fxToast('보온통이 이미 가득! 🍗'); sfxUndo(); return; }
    if (queue.length >= MAXQ) { fxToast('경로 예약은 최대 6개!'); sfxUndo(); return; }
    queue.push(0); sfxSelect(queue.length); syncPlayerTarget(); updateHUD();
    return;
  }
  if (i < 1 || i > n) return;
  if (deliveredBy[i]) { fxToast('이미 배달된 집!'); sfxUndo(); return; }
  const qi = queue.indexOf(i);
  if (qi >= 0) { queue.splice(qi, 1); sfxUndo(); syncPlayerTarget(); updateHUD(); return; }
  if (queue.length >= MAXQ) { fxToast('경로 예약은 최대 6개!'); sfxUndo(); return; }
  queue.push(i); sfxSelect(queue.length); syncPlayerTarget(); updateHUD();
}

/* ── 10. 장애물(신호등·공사) ────────────────────────────────── */
const sigGreen = (s, now) => (((now / 1000) + (s.phase || 0)) % 5.8) < 3.3;
function checkObstacles(m, isPlayer, now) {
  const gt = gameTime;
  signals.forEach((s, i) => {
    const d = Math.abs(m.x - s.x) + Math.abs(m.y - s.y);
    if (d < 0.33 && gt > (m.sigCool[i] || 0)) {
      m.sigCool[i] = gt + 1.8;
      if (sigGreen(s, now)) {
        if (isPlayer) {
          timeLeft += 1;
          player.miniUntil = Math.max(player.miniUntil, gt + 1.2);
          spawnFloater(px(s.x), px(s.y) - 46, '🟢 초록불 부스트 +1초', '#4ade80');
          spawnBurst(px(s.x), px(s.y), '#4ade80', 10, ['⚡']);
          sfxBoost();
        } else {
          m.miniUntil = Math.max(m.miniUntil || 0, gt + 0.9);
        }
      } else {
        m.slowUntil = Math.max(m.slowUntil || 0, gt + (isPlayer ? 1.3 : 0.9));
        if (isPlayer) {
          sfxHorn();
          spawnFloater(px(s.x), px(s.y) - 46, '🔴 빨간불 감속!', '#ff6b81');
          triggerShake();
        }
      }
    }
  });
  if (work) {
    const wx = work.x + 0.5, wy = work.y;
    if (Math.hypot(m.x - wx, m.y - wy) < 0.34 && gt > (m.workCool || 0)) {
      m.workCool = gt + 2.2;
      m.slowUntil = Math.max(m.slowUntil || 0, gt + (isPlayer ? 1.5 : 1.0));
      if (isPlayer) {
        sfxHorn(); triggerShake();
        spawnBurst(px(wx), px(wy), '#ffb000', 12, ['🚧']);
        spawnFloater(px(wx), px(wy) - 52, '🚧 공사 구간! 감속', '#ffb000');
      }
    }
  }
}

/* ── 11. 플레이어 주행/도착/수령/배달 ───────────────────────── */
function nearShop() {
  const s = map.p[0];
  return Math.abs(player.x - s.x) + Math.abs(player.y - s.y) < 0.34;
}
function updatePlayer(dt, now) {
  if (!player.waypoints.length) return;
  advance(player, PLAYER_SPEED * playerMult() * dt);
  const lp = pathLog[pathLog.length - 1];
  if (!lp || Math.abs(lp.x - player.x) + Math.abs(lp.y - player.y) >= 0.22) pathLog.push({ x: player.x, y: player.y });
  checkObstacles(player, true, now);
  if (player.load < cap && nearShop()) { refillPlayer(now); if (cut || drive) return; }
  if (player.waypoints.length === 0 && player.target !== null) {
    const node = player.target;
    player.target = null;
    onPlayerArriveNode(node, now);
  }
}

function onPlayerArriveNode(node, now) {
  if (queue[0] === node) queue.shift();
  if (node === 0) {
    if (player.load < cap) refillPlayer(now);
    else { fxToast('보온통이 이미 가득!'); syncPlayerTarget(); }
    return;
  }
  if (deliveredBy[node]) {
    spawnFloater(px(map.p[node].x), px(map.p[node].y) - 70, '이미 배달된 집!', '#cbd5e1');
    syncPlayerTarget();
    return;
  }
  if (player.load <= 0) {
    sfxHorn(); triggerShake();
    const hx = px(map.p[node].x), hy = px(map.p[node].y);
    spawnFloater(hx, hy - 80, '빈 보온통! 치킨집으로 🍗', '#ff8fa3', true);
    spawnBurst(hx, hy, '#ff6b81', 10, ['💢']);
    $('status').textContent = '🍗 보온통이 비었어요! 자동으로 치킨집으로 복귀합니다 — Space로 재수령!';
    const rest = queue.filter(v => v !== 0);
    queue = [0, node, ...rest];
    syncPlayerTarget();
    return;
  }
  // 아파트 동 도착 직전 → 엘리베이터 미니게임 → (끝나면) 배달 컷신
  if (aptIds.has(node) && canStartMini('elev')) { startElev(node, now); return; }
  deliverByPlayer(node, now);
}

function refillPlayer(now) {
  if (cut || drive || state !== 'playing' || player.load >= cap) return;
  if (canStartMini('fry')) { startFry(now); return; }   // 치킨집 재수령 → 튀기기&포장 타이밍 미니게임
  runPickupCut(now, null);
}

function runPickupCut(now, bonus) {
  if (cut || state !== 'playing' || player.load >= cap) return;
  const kind = refillsDone === 0 ? 'get' : 'refill';
  const stamp = kind === 'refill' ? `REFILL! x${cap}` : `GET! x${cap}`;
  const caption = kind === 'refill' ? `🍗 재수령 완료! 보온통 ×${cap} 가득!` : `🍗 치킨 수령! 보온통 ×${cap} 가득!`;
  const special = refillsDone === 0;                 // 첫 수령 → 풀 컷신(800ms)
  const miniBanner = combo >= 3 && !special;         // 피버(3연속+) 중 → 350ms 미니 배너
  startCut('pickup', now, { kind, count: cap, stamp, caption, fast: combo >= 2, special, miniBanner });
  afterCut = () => {
    player.load = cap;
    refillsDone++;
    const sx = px(player.x), sy = px(player.y);
    const shx = clamp(px(map.p[0].x), 66), shy = clamp(px(map.p[0].y), 86);
    for (let k = 0; k < Math.min(3, cap); k++) {
      tossBox(shx, shy - 58, sx, sy - 22, 250, k * 70, () => {
        spawnBurst(sx, sy - 16, '#ffd36b', 7, ['🍗']);
      });
    }
    spawnFloater(sx, sy - 82, `🍗×${cap} 리필!`, '#ffd36b', true);
    sfxPickup(cap);
    if (bonus) {
      if (bonus.tip) { sessionTip += bonus.tip; spawnFloater(sx, sy - 112, `🍗 ${bonus.label} +${bonus.tip}원`, '#ffd166', true); }
      if (bonus.boost) { boostUntil = gameTime + bonus.boost; boostMult = 1.55; spawnFloater(sx + 130, sy - 138, `🔥 즉시 출발 부스트 ${bonus.boost}초!`, '#ffe56b', true); }
    }
    $('status').textContent = bonus && bonus.tip
      ? `🍗 ${bonus.label}! 치킨 ${cap}개 수령 + 팁 ${bonus.tip}원! 이제 집으로 출발!`
      : `🍗 치킨 ${cap}개 수령 완료! 이제 집으로 출발!`;
    syncPlayerTarget();
  };
}

function deliverByPlayer(node, now) {
  const o = orders[node], hp = map.p[node];
  player.load--;
  myDeliveries++;
  combo++;
  maxCombo = Math.max(maxCombo, combo);
  const feverNow = combo >= 3;

  // 쟁탈전 & 간발의 차 판정
  let contested = false, closeCall = false, rivalEta = 999;
  if (mode === 'battle' && rival.target === node && rival.waypoints.length) {
    contested = true;
    const dR = Math.abs(hp.x - rival.x) + Math.abs(hp.y - rival.y);
    const mult = (gameTime < rival.slowUntil ? 0.5 : 1) * (gameTime < rival.miniUntil ? 1.15 : 1);
    rivalEta = dR / Math.max(0.5, rival.speed * mult);
    if (rivalEta <= 1.2) closeCall = true;
  }

  // 급행 성공?
  let expOk = false;
  if (o.express && o.expState === 'live') { expOk = true; o.expState = 'done'; }

  let pts = 100, tip = 100;
  if (expOk) { pts += 300; tip += 500; boostUntil = gameTime + 3.0; boostMult = 1.55; }
  let contestPts = 0;
  if (contested) contestPts = closeCall ? 300 : 200;
  pts += contestPts;
  if (closeCall) tip += 300;
  if (feverNow) tip *= 2;
  score += pts; sessionTip += tip;
  deliveredBy[node] = 'me'; deliveredCount++;

  const msg = closeCall ? '라이벌보다 빨랐다!' : ORDER_MSGS[(cur * 3 + node + myDeliveries) % ORDER_MSGS.length];
  const fast = combo >= 2;
  const isFirstDelivery = myDeliveries === 1;
  const special = isFirstDelivery || expOk || closeCall || contested;   // 풀 컷신 800~860ms
  const miniBanner = feverNow && !special;                              // 피버 350ms 미니 배너
  let stamp, stampColor, caption;
  if (expOk) { stamp = 'CLUTCH! +500'; stampColor = '#ffe56b'; caption = `⚡ 급행 성공! +500원 · 부스터 3초!`; }
  else if (closeCall) { stamp = 'STEAL! +300'; stampColor = '#ff6b81'; caption = `😤 간발의 차! ${rivalEta.toFixed(1)}초 차로 뺏었다!! +300`; }
  else if (contested) { stamp = 'STEAL! +200'; stampColor = '#ffb703'; caption = `💥 뺏었다! +200`; }
  else if (msg.indexOf('리뷰') >= 0) { stamp = '5 STAR!'; stampColor = '#7CFFB2'; caption = `🔔 딩동~ ${letter(node)}집 배달 완료 — “${msg}”`; }
  else { stamp = 'DELIVERED!'; stampColor = '#7CFFB2'; caption = `🔔 딩동~ ${letter(node)}집 배달 완료 — “${msg}”`; }

  startCut('deliver', now, { node, expOk, closeCall, contested, rivalEta, msg, stamp, stampColor, caption, fast, special, miniBanner, pts, tip, apt: aptIds.has(node) ? aptDong[node] : 0 });
  updateHUD();

  afterCut = () => {
    const t2 = performance.now();
    const hx = px(hp.x), hy = px(hp.y), sx = px(player.x), sy = px(player.y);
    tossBox(sx, sy - 46, hx, hy - 14, 230, 0, () => {
      spawnBurst(hx, hy - 6, '#ffd36b', 15, ['❤️', '⭐', '✨', '🍗', '💛']);
      sfxDrop(combo);
      triggerShake();
    });
    bubbles[node] = { text: msg, until: t2 + 1700 };
    spawnFloater(hx, hy - 76, `+${pts}점 · +${tip}원`, '#ffd36b', true);
    if (expOk) {
      spawnFloater(hx, hy - 106, '⚡ 급행 성공! 부스터 3초!', '#ffe56b', true);
      spawnBurst(hx, hy - 10, '#fb7185', 22, ['⚡', '💰', '🍗']);
      sfxExpressOk();
      flash = 0.22; flashColor = '255,215,90';
    }
    if (closeCall) {
      spawnFloater(hx, hy - 136, `😤 간발의 차! ${rivalEta.toFixed(1)}초 차 뺏었다!! +300`, '#ff6b81', true);
      spawnBurst(hx, hy - 10, '#ff6b81', 24, ['💥', '⚡', '💢']);
      hitstopUntil = t2 + 150;
      flash = 0.5; flashColor = '255,255,255';
    } else if (contested) {
      spawnFloater(hx, hy - 136, '💥 뺏었다! +200', '#ffb703', true);
      spawnBurst(hx, hy - 10, '#ffb703', 18, ['💥', '⚡']);
      flash = 0.2; flashColor = '255,200,80';
    }
    timeLeft += bonusSec;
    spawnFloater(hx + 74, hy - 46, `+${bonusSec}s`, '#4ade80', true);
    if (combo === 3) {
      sfxFever();
      spawnFloater(SIZE / 2, 152, '🔥 피버 타임! 속도 1.25배 · 팁 2배', '#ffe56b', true);
      spawnBurst(hx, hy, '#ffe56b', 26, ['🔥', '✨', '⭐']);
      triggerShake();
      hitstopUntil = Math.max(hitstopUntil, t2 + 90);
    }
    checkLeadChange(t2);
    $('status').textContent = `🔔 딩동! ${letter(node)}집 배달 완료 — “${msg}”`;
    if (deliveredCount >= n) { endRound('cleared'); return; }
    syncPlayerTarget();
  };
}

/* ── 12. 라이벌 AI (성격 3종) ──────────────────────────────── */
function rivalPersonMult() {
  if (!rival) return 1;
  let m = 1;
  // ⚡ 급행 사냥꾼: 급행 향할 때 1.15배속
  if (rival.style === 'hunter' && rival.target > 0 && orders[rival.target].express && orders[rival.target].expState === 'live') m *= HUNTER_EXP_MULT;
  // 👑 견제왕: 내가 2집 앞서면 추격 가속
  if (rival.style === 'king' && (myDeliveries - rivalDeliveries) >= KING_AHEAD) m *= KING_CHASE_MULT;
  return m;
}
function rivalChooseTarget(now) {
  if (deliveredCount >= n) return;
  if (rival.load <= 0) { planPath(rival, 0); return; }
  const cands = [];
  for (let i = 1; i <= n; i++) if (!deliveredBy[i]) cands.push(i);
  if (!cands.length) return;
  const d = i => Math.abs(map.p[i].x - rival.x) + Math.abs(map.p[i].y - rival.y);
  let pick;
  if (rival.style === 'hunter') {
    // ⚡ 급행 사냥꾼: 급행 최우선(마감 임박 순), 없으면 가까운 집
    const liveExp = cands.filter(i => orders[i].express && orders[i].expState === 'live');
    if (liveExp.length) liveExp.sort((a, b) => orders[a].deadline - orders[b].deadline);
    pick = liveExp.length ? liveExp[0] : cands.sort((a, b) => d(a) - d(b))[0];
  } else if (rival.style === 'king') {
    // 👑 견제왕: 내 목표·예약 집을 우선 노림 (없으면 가까운 집)
    const mine = new Set(queue.filter(v => v > 0));
    if (player.target !== null && player.target > 0) mine.add(player.target);
    const myCands = cands.filter(i => mine.has(i));
    const pool = myCands.length ? myCands : cands;
    pick = pool.sort((a, b) => (d(a) - d(b)) || ((orders[b].express ? 1 : 0) - (orders[a].express ? 1 : 0)))[0];
  } else {
    // 🐣 순둥이: 가까운 집부터 차례로, 급행 무시
    pick = cands.sort((a, b) => d(a) - d(b))[0];
  }
  planPath(rival, pick);
}
function updateRival(dt, now) {
  if (mode !== 'battle') return;
  if (rival.target === null) {
    if (gameTime >= rival.thinkUntil) rivalChooseTarget(now);
  }
  if (rival.target !== null && rival.waypoints.length) {
    let mult = rivalPersonMult();
    if (gameTime < rival.miniUntil) mult *= 1.15;
    if (gameTime < rival.slowUntil) mult *= 0.5;
    advance(rival, rival.speed * mult * dt);
    checkObstacles(rival, false, now);
    if (rival.waypoints.length === 0) {
      const node = rival.target;
      rival.target = null;
      if (node === 0) {
        rival.load = cap;
        rival.thinkUntil = gameTime + rival.pause * 0.5;
      } else if (deliveredBy[node]) {
        spawnFloater(px(map.p[node].x), px(map.p[node].y) - 72, '라이벌 헛걸음! 😆', '#7dd3fc');
        rival.thinkUntil = gameTime + rival.pause;
      } else {
        rivalDeliver(node, now);
        rival.thinkUntil = gameTime + rival.pause;
      }
    }
  }
}
function rivalDeliver(node, now) {
  const o = orders[node], hp = map.p[node];
  rival.load--;
  rivalDeliveries++;
  let pts = 100;
  if (o.express && o.expState === 'live') { o.expState = 'done'; pts += 200; }
  rivalScore += pts;
  deliveredBy[node] = 'rival'; deliveredCount++;
  const hx = px(hp.x), hy = px(hp.y);
  tossBox(px(rival.x), px(rival.y) - 46, hx, hy - 14, 220, 0, () => {
    spawnBurst(hx, hy, '#9db4e0', 10, ['💨']);
    sfxDrop(1);
  });
  const wasMine = queue.includes(node) || player.target === node;
  let myEta = 999;
  if (wasMine) {
    const d = Math.abs(hp.x - player.x) + Math.abs(hp.y - player.y);
    myEta = d / Math.max(0.5, PLAYER_SPEED * playerMult());
    queue = queue.filter(v => v !== node);
    if (myEta <= 1.2) {
      spawnFloater(hx, hy - 110, `${myEta.toFixed(1)}초 차로 뺏김...`, '#ff6b81', true);
      spawnBurst(hx, hy, '#ff6b81', 18, ['💢', '💔']);
      flash = 0.32; flashColor = '255,40,70';
      triggerShake();
      sfxStealClose();
      $('status').textContent = `😱 ${myEta.toFixed(1)}초 차로 라이벌에게 뺏겼다…!`;
    } else {
      spawnFloater(hx, hy - 110, '앗, 뺏겼다!', '#ffffff', true);
      spawnBurst(hx, hy, '#9db4e0', 10, ['💨']);
      sfxSteal();
      $('status').textContent = `😤 라이벌이 ${letter(node)}집을 먼저 배달했다!`;
    }
  } else {
    spawnFloater(hx, hy - 92, '라이벌 선점!', '#9db4e0');
    sfxSteal();
  }
  bubbles[node] = { text: '라이벌 선점!', until: now + 1500, gray: true };
  checkLeadChange(now);
  updateHUD();
  if (deliveredCount >= n) { endRound('cleared'); return; }
  if (wasMine && state === 'playing' && !cut) {
    // 라이벌 탈취(STEAL!) → 놀람 표정 풀 컷신(800ms)
    startCut('steal', now, {
      node, myEta, close: myEta <= 1.2, stamp: 'TAKEN!', stampColor: '#ff6b81',
      caption: myEta <= 1.2 ? `😱 ${myEta.toFixed(1)}초 차로 라이벌에게 뺏겼다…!` : `😱 라이벌이 ${letter(node)}집을 먼저 가져갔다!`,
      special: true
    });
    afterCut = () => { updateHUD(); if (state === 'playing') syncPlayerTarget(); };
  } else if (wasMine) {
    syncPlayerTarget();
  }
}

/* ── 13. 긴장감 연출 (공정 경고·역전·막판 10초) ─────────────── */
/* 공정 경고: 내 목표 + 예약 집 대상.
   라이벌이 3칸 이내 또는 ETA 1.5초 이내(또는 내 ETA+1.5초 이내) → ⚠️ 1단계,
   내가 더 늦으면 ⚠️⚠️ 2단계 + 경보음. 같은 집 경고는 1회만(다른 집은 다시 1회). */
const WARN_SHOW_MS = 3400;
function updateRivalWarning(now) {
  for (const k in rivalWarn) {
    if (now > rivalWarn[k].until || deliveredBy[k]) delete rivalWarn[k];
  }
  if (mode !== 'battle' || state !== 'playing') { rivalWarn = {}; return; }
  const tgt = rival.target;
  if (tgt === null || tgt <= 0 || deliveredBy[tgt] || warnShown[tgt]) return;
  const mine = new Set(queue.filter(v => v > 0));
  if (player.target !== null && player.target > 0) mine.add(player.target);
  if (!mine.has(tgt)) return;
  const hp = map.p[tgt];
  const dR = Math.abs(hp.x - rival.x) + Math.abs(hp.y - rival.y);
  const rSpd = Math.max(0.5, rival.speed * rivalPersonMult() * (gameTime < rival.slowUntil ? 0.5 : 1));
  const rivalEta = dR / rSpd;
  const dP = Math.abs(hp.x - player.x) + Math.abs(hp.y - player.y);
  const playerEta = dP / Math.max(0.5, PLAYER_SPEED * playerMult());
  const near = dR <= 3 || rivalEta <= 1.5 || rivalEta <= playerEta + 1.5;
  if (!near) return;
  const level = playerEta > rivalEta ? 2 : 1;
  warnShown[tgt] = { level, at: now };
  rivalWarn[tgt] = { level, eta: rivalEta, until: now + WARN_SHOW_MS, at: now };
  warnLog.push({ house: tgt, level, dR: +dR.toFixed(2), rivalEta: +rivalEta.toFixed(2), playerEta: +playerEta.toFixed(2), at: +gameTime.toFixed(2) });
  if (level === 2) {
    sfxAlert2();
    triggerShake();
    spawnFloater(px(hp.x), px(hp.y) - 150, '⚠️⚠️ 내가 더 늦어요! 지금 출발!', '#ff6b81', true);
  } else {
    sfxAlert();
    spawnFloater(px(hp.x), px(hp.y) - 150, '⚠️ 라이벌 접근!', '#ffd166', true);
  }
  $('status').textContent = level === 2
    ? `⚠️⚠️ 라이벌이 ${letter(tgt)}집에 더 빨리 도착해요! 지금 바로 뺏어오세요!`
    : `⚠️ 라이벌이 ${letter(tgt)}집을 노려요! (${rival.icon} ${rival.name})`;
}
let sigAlertCool = {};

function beatPulse(since, at) {
  const d = since - at;
  if (d < 0 || d > 0.3) return 0;
  const k = 1 - d / 0.3;
  return k * k;
}
function updateDanger(dt, now) {
  if (timeLeft <= 10) {
    danger = true;
    const cyc = Math.max(0.5, 0.4 + timeLeft * 0.048);
    if (gameTime >= nextHeartbeat) {
      nextHeartbeat = gameTime + cyc;
      sfxHeart();
    }
    if (gameTime >= nextTick) {
      nextTick = gameTime + Math.max(0.13, timeLeft * 0.085);
      sfxTick(timeLeft <= 3);
    }
    const since = Math.max(0, cyc - (nextHeartbeat - gameTime));
    heartPulse = Math.min(1, Math.max(beatPulse(since, 0), beatPulse(since, 0.24) * 0.75));
  } else {
    danger = false; heartPulse = 0; nextHeartbeat = gameTime; nextTick = gameTime;
  }
}

function checkLeadChange(now) {
  if (mode !== 'battle') return;
  const curLeader = score > rivalScore ? 'me' : score < rivalScore ? 'rival' : null;
  if (curLeader && lastLeader && curLeader !== lastLeader) {
    if (curLeader === 'me') {
      spawnFloater(SIZE / 2, 208, '역전!! 🔥', '#ffe56b', true);
      spawnBurst(SIZE / 2, 260, '#ffe56b', 24, ['⚡', '🔥', '⭐']);
      flash = 0.3; flashColor = '255,225,120';
      sfxReverseWin();
    } else {
      spawnFloater(SIZE / 2, 208, '역전당했다! ⚠️', '#ff6b81', true);
      flash = 0.25; flashColor = '255,50,90';
      triggerShake();
      sfxReverseLose();
    }
  }
  if (curLeader) lastLeader = curLeader;
}

/* ── 14. 도트(픽셀아트) 컷신 ────────────────────────────────── */
const CPAL = {
  R: '#e63946', r: '#9d1f2c', W: '#f8f9fa', w: '#94a3b8', S: '#ffd7a8', s: '#d9a273',
  B: '#3a86ff', b: '#1d4e89', K: '#12122a', k: '#2b2d42', Y: '#ffd166', y: '#f4a261',
  O: '#f97316', o: '#b5651d', C: '#ffe8b0', G: '#4ade80', g: '#15803d', P: '#ff70a6',
  H: '#7c4a1e', T: '#e9c46a', E: '#7dd3fc', e: '#1e3a8a', F: '#ff7a45'
};
const SPR = {
  box: [
    'OOOOOOOOOOOO',
    'OCCCCYCCCCCO',
    'OCCCCYCCCCCO',
    'ORRRRRRRRRRO',
    'OOOOOOOOOOOO',
    'OoOoOoOoOoOO',
    'OOCCCCCCCCOO',
    '.oooooooooo.'
  ],
  owner: [
    '..WWWWWW..',
    '..WWWWWW..',
    '.WWWWWWWW.',
    '..SSSSSS..',
    '..SKSKSS..',
    '..SSSSSS..',
    '...SSSS...',
    '..WWWWWW..',
    '.WWWWWWWW.',
    '.WWWWWWWW.',
    '.WWWWWWWW.',
    '.WWWWWWWW.',
    '.WWWWWWWW.',
    '..WWWWWW..',
    '..WW..WW..',
    '..WW..WW..'
  ],
  scooter: [
    '......RRRRRR........',
    '.....RRRRRRRR.......',
    '.....RRKKKKKK.......',
    '.....RSSSSSS........',
    '......SSSSSS........',
    '......BBBBBBB..CCC..',
    '.....BBBBBBBBB.CCC..',
    '....BBBBBBBBBBBCCC..',
    '....BBBBBBBBBB.CCC..',
    '....bBBBBBBBB..ooo..',
    '....bBBBBBBB........',
    '.....BBBBBB.........',
    '.....BB.BB..........',
    '....KK..KK..........',
    '..KKKKKKKKKKKKKK....',
    '.KKKKKKKKKKKKKKKK...',
    '.KwwK........KwwK...',
    '.KwwK........KwwK...',
    '..KK..........KK....'
  ],
  customer: [
    '...HHHHHH...',
    '..HHHHHHHH..',
    '..SSSSSSSS..',
    '..SKSSSSKS..',
    '..SSSSSSSS..',
    '...SSSSSS...',
    '..PPPPPPPP..',
    '.PPPPPPPPPP.',
    '.PPPPPPPPPP.',
    '.PPPPPPPPPP.',
    '..PPPPPPPP..',
    '...PP..PP...',
    '...PP..PP...',
    '...kk..kk...',
    '...kk..kk...',
    '..KKK..KKK..'
  ],
  heart: [
    '.P.P.',
    'PPPPP',
    'PPPPP',
    '.PPP.',
    '..P..'
  ],
  star: [
    '..Y..',
    '.YYY.',
    'YYYYY',
    '.YYY.',
    '..Y..'
  ]
};
const DSPR = {
  cone: [
    '....YY....',
    '...YOOY...',
    '...YOOY...',
    '...WWWW...',
    '..YYOOYY..',
    '..YOOOOY..',
    '..WWWWWW..',
    '.YYOOOOYY.',
    '.YOOOOOOY.',
    'YOOOOOOOOY',
    'OOOOOOOOOO',
    'K.K.K.K.K.'
  ],
  taxi: [
    '.....YYYYYY.....',
    '....KBBBBBBK....',
    '...KBBBBBBBBK...',
    '..KBBBBBBBBBBK..',
    '..KBWWBBBBWWBK..',
    '..KBKKBBBBKKBK..',
    '..KBBBBBBBBBBK..',
    '..KBBBBBBBBBBK..',
    '..KBYYYYYYYYBK..',
    '..KBBBBBBBBBBK..',
    '.KKBBBBBBBBBBKK.',
    'KWKKKKKKKKKKKKWK',
    'KWWKYYYYYYYYKWWK',
    'KYYKKKKKKKKKKYYK',
    '.KKKKKKKKKKKKKK.',
    '..KkkK....KkkK..',
    '..KkkK....KkkK..',
    '...KK......KK...'
  ],
  barrier: [
    'YYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
    'KKKYYKKKYYKKKYYKKKYYKKKYYKKKYY',
    'KKKYYKKKYYKKKYYKKKYYKKKYYKKKYY',
    'YYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
    'K..K......................K..K',
    'K..K......................K..K'
  ],
  puddle: [
    '....eeeeeeeeeeeeee....',
    '..eeEEEEEEEEEEEEEEee..',
    '.eEEEEEEEWWEEEEEEEEEe.',
    'eEEEEEEEWWWWEEEEEEEEEEe',
    '.eEEEEEEEEEEEEEWEEEEEe.',
    '..eeEEEEEEEEEEEEEEee..',
    '....eeeeeeeeeeeeee....'
  ],
  coin: [
    '....YYYY....',
    '..YYYYYYYY..',
    '.YYYYYYYYYY.',
    '.YYYKKKKYYY.',
    '.YYKKKKYYYY.',
    '.YYKKKYYYYY.',
    '.YYKKKKKKYY.',
    '.YYYYYKKKYY.',
    '.YYYYKKKYYY.',
    '.YYYKKYYYYY.',
    '..YYYYYYYY..',
    '....YYYY....'
  ],
  gold: [
    '....YYYYYY....',
    '...YYYYYYYY...',
    '..YYYYYYYYYY..',
    '..YYYYYYYYYY..',
    '..WWYYYYYYYY..',
    '...WYYYYYYY...',
    '....YYYYYY....',
    '.....YYYY.....',
    '.....OOO......',
    '....OOOO......',
    '....OOO.......'
  ],
  scooter: [
    '.....RRRRRR.....',
    '....RRRRRRRR....',
    '....RRRRRRRR....',
    '....rRRRRRRr....',
    '.....BBBBBB.....',
    '....BBBBBBBB....',
    '...BBBBBBBBBB...',
    '...BBbBBBBbBB...',
    '...BBBBBBBBBB...',
    '...BBBBBBBBBB...',
    '....bBBBBBBb....',
    '.....KKKKKK.....',
    '....RRRRRRRR....',
    '...RRRRRRRRRR...',
    '..RRRRRRRRRRRR..',
    '..RRrRRRRRRrRR..',
    '..RRRRWWWWRRRR..',
    '..RRRRRRRRRRRR..',
    '...RRRRRRRRRR...',
    '....KKRRRRKK....',
    '....KK....KK....',
    '....KK....KK....'
  ]
};
const PIXFONT = {
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  'J': ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  'x': ['00000', '00000', '10001', '01010', '00100', '01010', '10001'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'],
  ':': ['00000', '00100', '00000', '00000', '00100', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

function drawSpr(c, spr, x, y, flip, scale) {
  const S = scale || 1;
  for (let r = 0; r < spr.length; r++) {
    const row = spr[r];
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      const col = CPAL[ch];
      if (!col) continue;
      c.fillStyle = col;
      c.fillRect(Math.round(x + (flip ? (row.length - 1 - i) : i) * S), Math.round(y + r * S), S, S);
    }
  }
}
function pixTextWidth(str, scale) { return str.length * 6 * scale - scale; }
function drawPixText(c, str, x, y, color, scale, shadow) {
  const S = scale || 1;
  let cx = Math.round(x);
  for (const ch of str) {
    const g = PIXFONT[ch] || PIXFONT[' '];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let i = 0; i < 5; i++) {
        if (row[i] !== '1') continue;
        if (shadow) { c.fillStyle = shadow; c.fillRect(cx + i * S + 1, y + r * S + 1, S, S); }
        c.fillStyle = color; c.fillRect(cx + i * S, y + r * S, S, S);
      }
    }
    cx += 6 * S;
  }
}
function pixelArc(c, cx, cy, r, a0, a1, color) {
  c.fillStyle = color;
  const steps = Math.max(8, Math.round(r * 5));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * i / steps;
    c.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 1.15), 1, 1);
  }
}
function pixSparkle(c, x, y, color) {
  c.fillStyle = color;
  c.fillRect(x, y - 1, 1, 3); c.fillRect(x - 1, y, 3, 1);
}
function drawStamp(c, str, fg, bg, now, W) {
  const len = str.length;
  let sc = Math.min(4, Math.floor((W - 36) / (len * 6)));
  if (sc < 1) sc = 1;
  const w = pixTextWidth(str, sc), h = 7 * sc;
  const x = Math.round((W - w) / 2), y = 12;
  const blink = Math.floor(now / 70) % 2;
  const padX = 8, padY = 7;
  c.fillStyle = blink ? bg : '#0b0a1e';
  c.fillRect(x - padX, y - padY, w + padX * 2 + sc, h + padY * 2);
  c.fillStyle = fg;
  c.fillRect(x - padX, y - padY, w + padX * 2 + sc, 2);
  c.fillRect(x - padX, y + h + padY - 2, w + padX * 2 + sc, 2);
  c.fillRect(x - padX, y - padY, 2, h + padY * 2);
  c.fillRect(x + w + padX + sc - 2, y - padY, 2, h + padY * 2);
  drawPixText(c, str, x, y, fg, sc, '#000000');
  if (Math.floor(now / 60) % 2 === 0) {
    pixSparkle(c, x - padX - 6, y + 4, '#fff7c2');
    pixSparkle(c, x + w + padX + sc + 4, y + h - 4, '#fff7c2');
  }
}

function drawImg(c, img, x, y) {
  if (!img || !ready(img)) return;
  c.drawImage(img, Math.round(x), Math.round(y));
}
function drawFocusLines(c, cx, cy, W, H, strength, color) {
  // 만화식 집중선: 중심 바깥에서 화면 밖으로 뻗는 방사형 선
  const n = 36, R = Math.max(W, H) * 1.1;
  c.save();
  c.fillStyle = color || '#ffffff';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + ((i * 37) % 11) * 0.011;
    const r0 = (0.42 + ((i * 7) % 5) * 0.06) * Math.max(W, H) * 0.5;
    c.globalAlpha = strength * (0.34 + ((i * 3) % 4) * 0.12);
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    c.lineTo(cx + Math.cos(a + 0.045) * R, cy + Math.sin(a + 0.045) * R);
    c.lineTo(cx + Math.cos(a + 0.055) * r0, cy + Math.sin(a + 0.055) * r0);
    c.fill();
  }
  c.restore();
}
function drawComicCorners(c, W, H) {
  // 만화 컷 테두리 ㄱ자 + 모서리 하프톤 점
  c.fillStyle = '#ffffff';
  const L = 8, T = 2;
  c.fillRect(2, 2, L, T); c.fillRect(2, 2, T, L);
  c.fillRect(W - 2 - L, 2, L, T); c.fillRect(W - 2 - T, 2, T, L);
  c.fillRect(2, H - 2 - T, L, T); c.fillRect(2, H - 2 - L, T, L);
  c.fillRect(W - 2 - L, H - 2 - T, L, T); c.fillRect(W - 2 - T, H - 2 - L, T, L);
  c.fillStyle = '#ffd166';
  for (let k = 0; k < 3; k++) {
    c.fillRect(W - 6 - k * 3, H - 4 - k * 3, 1, 1);
    c.fillRect(5 + k * 3, H - 4 - k * 3, 1, 1);
  }
}

/* 컷신 3단계: full(800~860ms) / short(480~520ms, 콤보 2연속부터) / mini(350ms, 피버 배너) */
function startCut(type, now, data) {
  let mode, dur;
  if (data.miniBanner) { mode = 'mini'; dur = 350; }
  else if (data.special) { mode = 'full'; dur = type === 'deliver' ? 860 : 800; }
  else if (data.fast) { mode = 'short'; dur = type === 'deliver' ? 510 : 490; }
  else { mode = 'full'; dur = type === 'deliver' ? 860 : 800; }
  cut = { type, start: now, end: now + dur, dur, mode, data };
  cutLog.push({ type, dur, mode, special: !!data.special, fast: !!data.fast, miniBanner: !!data.miniBanner, apt: data.apt || 0, at: +gameTime.toFixed(2) });
  $('cutCaption').textContent = data.miniBanner ? '' : (data.caption || '');
  const el = $('cutscene');
  el.classList.toggle('short', mode === 'short');
  el.classList.toggle('mini', mode === 'mini');
  el.classList.toggle('fast', mode !== 'full');
  el.hidden = false;
  sfxCut();
  drawCut(now);
}
function finishCut(now) {
  if (!cut) return;
  cut = null;
  $('cutscene').hidden = true;
  const fn = afterCut; afterCut = null;
  if (fn) fn(now);
}
function drawCut(now) {
  if (!cut) return;
  const p = cut.freezeP != null ? cut.freezeP : Math.max(0, Math.min(1, (now - cut.start) / (cut.end - cut.start)));
  if (cut.mode === 'mini') drawCutMini(p, now);
  else if (cut.type === 'pickup') drawCutPickup(p, now);
  else if (cut.type === 'steal') drawCutSteal(p, now);
  else drawCutDeliver(p, now);
}

/* 피버 350ms 미니 배너 — 레트로 집중선 + 큰 스탬프 + 미니 라이더 */
function drawCutMini(p, now) {
  const c = cctx, d = cut.data, W = 240, H = 108;
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#0b0f28'; c.fillRect(0, 0, W, H);
  drawFocusLines(c, W / 2, H / 2, W, H, 0.9, '#ffb703');
  c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(0, 0, W, 3); c.fillRect(0, H - 3, W, 3);
  drawImg(c, SPT.riderCatch, 6, 42);
  const stampColor = d.stampColor || '#7CFFB2';
  let sc = Math.min(4, Math.floor((W - 96) / (d.stamp.length * 6)));
  sc = Math.max(1, sc);
  const tx = Math.round(164 - pixTextWidth(d.stamp, sc) / 2);
  drawPixText(c, d.stamp, tx, 22, stampColor, sc, '#000000');
  if (d.miniSub) {
    const sw = pixTextWidth(d.miniSub, 2);
    drawPixText(c, d.miniSub, Math.round(164 - sw / 2), 66, '#ffe56b', 2, '#000000');
  }
  drawComicCorners(c, W, H);
}

/* 16비트 수령 컷신 — 사장님 2프레임(박스 들고 → 던지는 팔) + 라이더 캐치 포즈 */
function drawCutPickup(p, now) {
  const c = cctx, d = cut.data, W = 240, H = 108;
  c.imageSmoothingEnabled = false;
  if (ready(PIMG.shopBg)) c.drawImage(PIMG.shopBg, 0, 0);
  else { c.fillStyle = '#1a1740'; c.fillRect(0, 0, W, H); }
  c.fillStyle = 'rgba(8,6,24,0.14)'; c.fillRect(0, 84, W, 24);

  const lift = p < 0.22 ? Math.round(Math.sin(p / 0.22 * Math.PI) * 2) : 0;
  // 사장님: 박스 들고 웃음(owner_hold, 25×48) → 던지는 팔(owner_throw, 37×48)
  const throwing = p >= 0.30 && p < 0.62;
  if (throwing) {
    const oy = p < 0.46 ? Math.round(Math.sin((p - 0.30) / 0.16 * Math.PI) * 2) : 0;
    drawImg(c, SPT.ownerThrow, 83, 80 - 48 - lift - oy);
  } else {
    drawImg(c, SPT.ownerHold, 88, 80 - 48 - lift);
  }
  // 라이더 (오른쪽, 빨간 헬멧 캐치 포즈 56×59)
  const bob = p > 0.56 && p < 0.88 ? Math.floor(now / 110) % 2 : 0;
  drawImg(c, SPT.riderCatch, 180, 46 - bob);
  if (p > 0.1) { c.fillStyle = '#9aa0b5'; c.fillRect(236, 98 + bob, 2, 2); c.fillRect(239, 95 + bob, 2, 2); }

  // 치킨 박스: 사장님 손 → 라이더 손 (포물선)
  let bx = null, by = null;
  if (p < 0.30) { bx = 102; by = 56 - lift; }
  else if (p < 0.60) {
    const q = (p - 0.30) / 0.30;
    bx = 108 + (184 - 108) * q;
    by = 52 + (44 - 52) * q - Math.sin(q * Math.PI) * 30;
  } else if (p < 0.88) { bx = 184; by = 44 - bob; }
  if (bx !== null) {
    drawSpr(c, SPR.box, bx, by, false, 1);
    if (p < 0.60) {
      const st = Math.floor(now / 80) % 3;
      c.fillStyle = '#ffffff';
      c.fillRect(Math.round(bx) + 4 + st, Math.round(by) - 4 - st * 2, 1, 2);
      c.fillRect(Math.round(bx) + 8 - st, Math.round(by) - 6, 1, 2);
    }
  }
  // 캐치 반짝이 + xN 배지
  if (p >= 0.60) {
    const q = Math.min(1, (p - 0.60) / 0.3);
    const spin = Math.floor(now / 55);
    pixSparkle(c, 188 + ((spin * 7) % 13) - 4, 44 + ((spin * 11) % 10) - 5, '#fff3b0');
    pixSparkle(c, 174 + ((spin * 5) % 17) - 6, 36 + ((spin * 3) % 8), '#ffd166');
    pixSparkle(c, 208 - ((spin * 3) % 9), 62 - ((spin * 7) % 9), '#ffffff');
    if (q > 0.25) {
      const txt = `x${d.count}`;
      const tw = pixTextWidth(txt, 2);
      c.fillStyle = '#12122a'; c.fillRect(202, 56, tw + 12, 22);
      c.fillStyle = '#ffd166';
      c.fillRect(202, 56, tw + 12, 2); c.fillRect(202, 76, tw + 12, 2);
      c.fillRect(202, 56, 2, 22); c.fillRect(202 + tw + 10, 56, 2, 22);
      drawPixText(c, txt, 208, 61, '#ffd166', 2);
    }
  }
  // 스탬프 + 집중선
  if (p >= 0.80) {
    drawFocusLines(c, 120, 46, W, H, 0.55, '#fff3b0');
    drawStamp(c, d.stamp, '#ffd166', '#2a1600', now, W);
  }
  drawComicCorners(c, W, H);
}

/* 16비트 배달 컷신 — 손님 받는 손+활짝 웃음 + 라이더 캐치 포즈 (아파트는 복도 배경) */
function drawCutDeliver(p, now) {
  const c = cctx, d = cut.data, W = 240, H = 108;
  c.imageSmoothingEnabled = false;
  const isApt = !!d.apt;
  const bg = isApt ? PIMG.aptBg : PIMG.doorBg;
  if (ready(bg)) c.drawImage(bg, 0, 0);
  else { c.fillStyle = '#141233'; c.fillRect(0, 0, W, H); }
  if (isApt) {
    c.fillStyle = 'rgba(6,10,26,0.18)'; c.fillRect(0, 0, W, H);
    drawPixText(c, 'APT ' + d.apt, 5, 5, '#7CFFB2', 1, '#000000');
  }

  // 1) 문 열림
  let doorOpen = 0;
  if (p >= 0.42) doorOpen = Math.min(1, (p - 0.42) / 0.14);
  if (doorOpen > 0) {
    if (isApt) {
      c.fillStyle = `rgba(255,214,130,${(0.20 + 0.42 * doorOpen).toFixed(2)})`;
      c.fillRect(47, 30, 31, 60);
    } else if (ready(PIMG.doorBg)) {
      c.fillStyle = '#0d0b1f'; c.fillRect(66, 31, 16, 42);
      const dw = Math.max(4, Math.round(16 - doorOpen * 11));
      c.drawImage(PIMG.doorBg, 66, 31, 16, 42, 66, 31, dw, 42);
    }
  }
  // 2) 손님 (받는 손 + 활짝 웃음, 27×50)
  const custX = isApt ? 49 : 59;
  const custY = isApt ? 41 : 31;
  if (doorOpen >= 0.55) {
    const rise = Math.min(1, (doorOpen - 0.55) / 0.45);
    drawImg(c, SPT.customer, custX, custY + Math.round((1 - rise) * 4));
  }
  // 3) 라이더 (오른쪽에서 끼이익 급정거, 56×59)
  const endRx = isApt ? 122 : 124;
  let rx;
  if (p < 0.2) {
    const q = p / 0.2, e = 1 - Math.pow(1 - q, 3);
    rx = 240 - e * (240 - endRx);
  } else rx = endRx;
  const bounce = p >= 0.2 ? Math.floor((now / 110) % 2) : 0;
  drawImg(c, SPT.riderCatch, rx, 45 - bounce);
  if (p < 0.26) {
    c.fillStyle = '#cbd5e1';
    for (let k = 0; k < 5; k++) c.fillRect(Math.round(rx) + 46 + k * 3, 104, 2, 1);
    c.fillStyle = '#9aa0b5';
    c.fillRect(Math.round(rx) + 50, 99, 3, 2); c.fillRect(Math.round(rx) + 55, 95, 3, 2);
    if (p < 0.16) drawPixText(c, 'SKRR!', Math.round(rx) + 34, 34, '#ffffff', 2, '#000000');
  }
  // 4) 초인종 링
  const bellX = isApt ? 63 : 88, bellY = isApt ? 44 : 46;
  if (p >= 0.2 && p < 0.5) {
    const q = (p - 0.2) / 0.3;
    for (let k = 0; k < 3; k++) {
      const rr = 3 + ((q * 14 + k * 5) % 15);
      pixelArc(c, bellX, bellY, rr, -0.85, 0.85, k % 2 ? '#ffd166' : '#fff3b0');
    }
    if (Math.floor(now / 80) % 2 === 0) drawPixText(c, 'DING DONG', bellX + 4, 24, '#ffe8b0', 1, '#000000');
  }
  // 5) 박스: 라이더 → 손님 (손님 스프라이트가 이미 상자를 받고 있으므로 비행 구간만 그림)
  const toX = custX + 8, toY = custY + 20;
  if (p >= 0.42 && p < 0.68) {
    const q = Math.min(1, (p - 0.42) / 0.24);
    const bx = 116 + (toX - 116) * q;
    const by = 54 + (toY - 54) * q - Math.sin(q * Math.PI) * 24;
    drawSpr(c, SPR.box, bx, by, false, 1);
    const st = Math.floor(now / 80) % 3;
    c.fillStyle = '#ffffff';
    c.fillRect(Math.round(bx) + 4 + st, Math.round(by) - 4 - st * 2, 1, 2);
  }
  // 6) 하트·별 폭발
  if (p >= 0.6 && p < 0.94) {
    const q = (p - 0.6) / 0.34;
    const t0 = Math.floor(now / 70);
    drawSpr(c, SPR.heart, 34 + ((t0 * 5) % 8), Math.round(40 - q * 16), false, 1);
    drawSpr(c, SPR.star, 78 + ((t0 * 3) % 12), Math.round(36 - q * 14), false, 1);
    drawSpr(c, SPR.heart, 96 - ((t0 * 2) % 10), Math.round(46 - q * 12), false, 1);
  }
  // 7) 스탬프 + 집중선
  if (p >= 0.76) {
    drawFocusLines(c, 120, 48, W, H, 0.5, d.stampColor === '#7CFFB2' ? '#e6fff4' : '#fff3b0');
    drawStamp(c, d.stamp, d.stampColor, '#12122a', now, W);
  }
  drawComicCorners(c, W, H);
}

/* 라이벌 탈취(STEAL!) 컷신 — 내 라이더 놀람 표정 + 성격 색조 라이벌 도망 */
function drawCutSteal(p, now) {
  const c = cctx, d = cut.data, W = 240, H = 108;
  c.imageSmoothingEnabled = false;
  if (ready(PIMG.streetBg)) c.drawImage(PIMG.streetBg, 0, 0);
  else { c.fillStyle = '#0d1030'; c.fillRect(0, 0, W, H); }
  c.fillStyle = 'rgba(8,6,24,0.22)'; c.fillRect(0, 78, W, 30);
  // 라이벌 (성격 색조) — 오른쪽으로 도망
  const sc = Math.max(0, Math.min(1, (p - 0.06) / 0.58));
  const rx = 70 + sc * 165;
  const rv = getPixRival();
  c.save(); c.scale(-1, 1); drawImg(c, rv, -Math.round(rx) - 56, 44); c.restore();
  if (p > 0.12 && p < 0.86) {
    c.fillStyle = 'rgba(255,255,255,0.55)';
    for (let k = 0; k < 5; k++) c.fillRect(Math.round(rx) - 4 - k * 5, 54 + k * 9, 3, 1);
  }
  // 내 라이더 놀람 표정 (27×48)
  const shakeX = p < 0.65 ? Math.round(Math.sin(now / 28) * 1.2) : 0;
  drawImg(c, SPT.riderShock, 12 + shakeX, 100 - 48);
  if (p < 0.75 && Math.floor(now / 90) % 2 === 0) drawPixText(c, '!!', 38, 40, '#ff6b81', 2, '#000000');
  if (p >= 0.72) {
    drawFocusLines(c, 120, 46, W, H, 0.5, '#ffd6dc');
    drawStamp(c, d.stamp || 'TAKEN!', '#ff6b81', '#2a0a12', now, W);
  }
  drawComicCorners(c, W, H);
}
function finishCutEarly() { if (cut) finishCut(performance.now()); }

/* ── 15. 도트 미니게임 3종 (질주 · 치킨 튀기기&포장 · 아파트 엘리베이터) ──
   한 판에 종류별 최대 1회.
   · 5집 스테이지: 질주 1 + (치킨 or 엘베) 1 = 최대 2회
   · 8~12집 스테이지: 3종 각 1회 = 최대 3회
   모두 타이머·라이벌 정지(gameTime 멈춤), 탭/Space 스킵·입력 가능. */
function canStartMini(kind) {
  if (!miniOn || state !== 'playing' || cut || drive) return false;
  if (miniCount[kind] >= 1) return false;
  if (n <= 5 && kind !== 'drive' && (miniCount.fry + miniCount.elev) >= 1) return false;
  return true;
}
function hideMiniDom() {
  $('driveGame').hidden = true; $('fryGame').hidden = true; $('elevGame').hidden = true;
}

/* ─ 15-1. 3차선 도트 질주 ─────────────────────────────────── */
function maybeStartDrive(targetNode, now) {
  if (!canStartMini('drive')) return false;
  if (now < driveCooldownUntil) return false;
  const hp = map.p[targetNode];
  const d = Math.abs(hp.x - player.x) + Math.abs(hp.y - player.y);
  const o = targetNode > 0 ? orders[targetNode] : null;
  const isExp = !!(o && o.express && o.expState === 'live');
  if (!(isExp || (d >= 4 && myDeliveries >= 1))) return false;
  startDrive(targetNode, now);
  return true;
}
function startDrive(targetNode, now) {
  drive = {
    kind: 'drive', start: now, end: now + 3200, t: 0, lane: 1, laneF: 1, scroll: 0, obs: [],
    nextRowAt: 4, hits: 0, invulnUntil: 0, bonusTip: 0, bonusTime: 0, coins: 0, golds: 0,
    hitAt: -1e9, fx: [], targetNode
  };
  $('driveGame').hidden = false;
  $('driveHud').textContent = '💥0 · ⚡0 · 🍗0';
  $('driveBar').style.width = '100%';
  sfxDriveStart();
  drawDrive(now);
}
function driveMove(dir) {
  if (!drive || drive.kind !== 'drive') return;
  const nl = Math.max(0, Math.min(2, drive.lane + dir));
  if (nl !== drive.lane) { drive.lane = nl; sfxSelect(nl + 2); }
}
function laneCenter(l) { return 44 + (l + 0.5) * (104 / 3); }
function nextDriveKind(d) {
  // 한 바퀴에 차량·고양이·라바콘 등이 고루 나오도록 주머니(셔플백)에서 꺼냄 (첫 바퀴는 버스→고양이→택시 순으로 등장)
  if (!d.bag || !d.bag.length) {
    const rest = ['cone', 'cone', 'barrier', 'puddle', 'taxi2', 'cat', 'bus', 'taxi'];
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    d.bag = [...rest.slice(0, 5), 'taxi', 'cat', 'bus'];
  }
  return d.bag.pop();
}
function spawnDriveRow() {
  const lanes = [0, 1, 2];
  for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
  const blocks = (drive.t < 0.7 || drive.t > 2.1) ? 1 : (Math.random() < 0.55 ? 2 : 1);
  const blocked = lanes.slice(0, blocks), free = lanes.slice(blocks);
  for (const l of blocked) {
    drive.obs.push({ kind: nextDriveKind(drive), lane: l, y: -18, item: false });
  }
  for (const l of free) {
    if (Math.random() < 0.5) {
      drive.obs.push({ kind: Math.random() < 0.5 ? 'coin' : 'gold', lane: l, y: -14, item: true });
    }
  }
}
function stepDrive(dt, now) {
  if (now >= drive.end) { finishDrive(now); return; }
  drive.t = (now - drive.start) / 1000;
  drive.laneF += (drive.lane - drive.laneF) * Math.min(1, dt * 20);
  const spd = 104;
  drive.scroll += spd * dt;
  while (drive.scroll >= drive.nextRowAt && drive.t < 2.55) {
    spawnDriveRow();
    drive.nextRowAt += 48 + Math.random() * 12;
  }
  const myX = laneCenter(drive.laneF), myY = 96;
  for (let i = drive.obs.length - 1; i >= 0; i--) {
    const o = drive.obs[i];
    o.y += spd * dt;
    if (o.y > 140) { drive.obs.splice(i, 1); continue; }
    const ox = laneCenter(o.lane);
    if (o.item) {
      if (Math.abs(o.y - myY) < 13 && Math.abs(ox - myX) < 16) {
        if (o.kind === 'coin') { drive.bonusTime += 1; drive.coins++; drive.fx.push({ text: '⚡ +1초!', color: '#ffe56b', born: now }); sfxCoin(); }
        else { drive.bonusTip += 100; drive.golds++; drive.fx.push({ text: '🍗 +100원!', color: '#ffd166', born: now }); sfxDrop(2); }
        drive.obs.splice(i, 1);
      }
    } else {
      const hw = o.kind === 'barrier' ? 16 : o.kind === 'puddle' ? 11 : o.kind === 'bus' ? 13 : o.kind === 'taxi' || o.kind === 'taxi2' ? 12 : o.kind === 'cat' ? 9 : 6;
      const hh = o.kind === 'bus' ? 12 : o.kind === 'taxi' || o.kind === 'taxi2' ? 10 : o.kind === 'barrier' ? 8 : o.kind === 'puddle' ? 6 : o.kind === 'cat' ? 8 : 6;
      if (now > drive.invulnUntil && Math.abs(o.y - myY) < hh + 9 && Math.abs(ox - myX) < hw + 4) {
        drive.hits++;
        drive.invulnUntil = now + 800;
        drive.hitAt = now;
        drive.fx.push({ text: '끼이익! 💥', color: '#ff6b81', born: now });
        drive.fx.push({ text: '치킨 흔들림!', color: '#ffd166', born: now + 60 });
        sfxCrash();
        triggerShake();
        const fr = $('driveFrame');
        fr.classList.remove('shake'); void fr.offsetWidth; fr.classList.add('shake');
        drive.obs.splice(i, 1);
      }
    }
  }
  // HUD
  const left = Math.max(0, 1 - (now - drive.start) / (drive.end - drive.start));
  $('driveBar').style.width = (left * 100).toFixed(1) + '%';
  $('driveHud').textContent = `💥${drive.hits} · ⚡${drive.bonusTime} · 🍗${drive.bonusTip}`;
}
function finishDrive(now) {
  const d = drive;
  drive = null;
  $('driveGame').hidden = true;
  miniCount.drive++;
  miniLog.push({ kind: 'drive', hits: d.hits, totalTip: d.bonusTip + (d.hits === 0 ? 200 : 0), totalTime: d.bonusTime + (d.hits === 0 ? 2 : 0), turbo: d.hits === 0 });
  driveCooldownUntil = now + 5000;
  timeLeft += d.bonusTime;
  sessionTip += d.bonusTip;
  const sx = px(player.x), sy = px(player.y);
  if (d.hits === 0) {
    turboUntil = gameTime + 3.0; turboMult = 2.0;
    sessionTip += 200; timeLeft += 2;
    spawnFloater(SIZE / 2, 196, '⚡ 터보 질주! 속도 2배 + 팁 200원 + 2초!', '#ffe56b', true);
    spawnBurst(sx, sy - 10, '#ffe56b', 26, ['🔥', '⚡', '💨']);
    flash = 0.3; flashColor = '255,215,90';
    sfxTurbo();
    $('status').textContent = '🛵💨 질주 성공! 무사고 터보! 이동 속도 2배(3초) + 팁 200원 + 2초!';
  } else {
    player.slowUntil = Math.max(player.slowUntil, gameTime + 1.8);
    spawnFloater(sx, sy - 72, '🍗 치킨 흔들림! 감속…', '#ff8fa3', true);
    spawnBurst(sx, sy - 10, '#ff8fa3', 12, ['💢', '🍗']);
    sfxHorn();
    $('status').textContent = `😵 끼이익! ${d.hits}번 부딪혀 치킨이 흔들렸다… 잠깐 감속!${d.bonusTip ? ` (보너스 팁 +${d.bonusTip}원)` : ''}`;
  }
  if (d.bonusTime) spawnFloater(SIZE / 2 - 150, 248, `⚡ 코인 +${d.bonusTime}초`, '#ffe56b');
  if (d.bonusTip) spawnFloater(SIZE / 2 + 150, 248, `🍗 황금팁 +${d.bonusTip}원`, '#ffd166');
  updateHUD();
}

function drawDrive(now) {
  if (!drive || drive.kind !== 'drive') return;
  const c = dctx, W = 192, H = 120, t = now / 1000;
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#0a0a1c'; c.fillRect(0, 0, W, H);
  // 스카이라인 밴드 (상단 22px, 가로 패럴랙스)
  if (ready(PIMG.skyline)) {
    const off = (drive.scroll * 0.18) % 192;
    c.drawImage(PIMG.skyline, -Math.round(off), 0);
    c.drawImage(PIMG.skyline, Math.round(192 - off), 0);
  } else { c.fillStyle = '#141433'; c.fillRect(0, 0, W, 22); }
  c.fillStyle = '#05060f'; c.fillRect(0, 21, W, 2);

  c.save();
  c.beginPath(); c.rect(0, 22, W, H - 22); c.clip();
  // 좌우 거리 타일 (스크롤)
  c.fillStyle = '#151328'; c.fillRect(0, 22, 44, H - 22); c.fillRect(148, 22, 44, H - 22);
  const tileH = 52, off = drive.scroll % tileH;
  for (let i = -1; i < 3; i++) {
    const y = 22 + i * tileH + off - tileH;
    const ta = PIMG.street[((i % 3) + 3) % 3];
    const tb = PIMG.street[(((i + 1) % 3) + 3) % 3];
    if (ready(ta)) c.drawImage(ta, 0, Math.round(y));
    if (ready(tb)) c.drawImage(tb, 148, Math.round(y));
  }
  // 도로
  c.fillStyle = '#1c1c2e'; c.fillRect(44, 22, 104, H - 22);
  // 아스팔트 결 (스크롤되는 밝은 띠)
  c.fillStyle = 'rgba(255,255,255,0.035)';
  const gOff = drive.scroll % 48;
  for (let y = -48; y < H + 48; y += 48) c.fillRect(44, Math.round(y + gOff), 104, 10);
  // 가로등 빛 번짐 (도로 양옆 웜 글로우)
  const lampOff = drive.scroll % 84;
  for (let y = -84; y < H + 84; y += 84) {
    for (const lx of [46, 146]) {
      const ly = Math.round(y + lampOff);
      const g = c.createRadialGradient(lx, ly, 0, lx, ly, 30);
      g.addColorStop(0, 'rgba(255,200,110,0.28)');
      g.addColorStop(0.5, 'rgba(255,170,80,0.12)');
      g.addColorStop(1, 'rgba(255,170,80,0)');
      c.fillStyle = g; c.fillRect(lx - 30, ly - 30, 60, 60);
    }
  }
  c.fillStyle = '#232338';
  const dOff = drive.scroll % 24;
  for (let y = -24; y < H + 24; y += 24) {
    c.fillRect(48, Math.round(y + dOff), 2, 8);
    c.fillRect(142, Math.round(y + dOff), 2, 8);
  }
  // 차선 구분선 (하이라이트 2겹)
  const lOff = drive.scroll % 32;
  for (const lx of [77, 112]) {
    for (let y = -32; y < H + 32; y += 32) {
      const yy = Math.round(y + lOff);
      c.fillStyle = 'rgba(226,232,240,0.22)'; c.fillRect(lx - 1, yy, 4, 14);
      c.fillStyle = '#e2e8f0'; c.fillRect(lx, yy, 2, 14);
      c.fillStyle = '#ffffff'; c.fillRect(lx, yy, 1, 5);
    }
  }
  // 커브 (네온)
  c.fillStyle = '#e11d48'; c.fillRect(44, 22, 2, H - 22); c.fillRect(146, 22, 2, H - 22);
  c.fillStyle = '#38bdf8'; c.fillRect(46, 22, 1, H - 22); c.fillRect(145, 22, 1, H - 22);

  // 장애물 & 아이템 (16비트 스프라이트)
  for (const o of drive.obs) {
    const x = Math.round(laneCenter(o.lane)), y = Math.round(o.y);
    if (o.kind === 'cone') drawSpr(c, DSPR.cone, x - 5, y - 6, false, 1);
    else if (o.kind === 'barrier') drawSpr(c, DSPR.barrier, x - 15, y - 3, false, 1);
    else if (o.kind === 'puddle') drawSpr(c, DSPR.puddle, x - 11, y - 3, false, 1);
    else if (o.kind === 'taxi' || o.kind === 'taxi2') {
      Image_drawVehicle(c, o.kind === 'taxi' ? SPT.taxiBlue : SPT.taxiOrange, x, y, 32, 28, Math.sin(t * 24 + o.lane) * 1 > 0);
    } else if (o.kind === 'bus') {
      Image_drawVehicle(c, SPT.bus, x, y, 30, 31, false);
    } else if (o.kind === 'cat') {
      // 고양이 그림자 + 몸 앞으로 살짝 흔들
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - 9, y + 10, 18, 2);
      const ty = Math.round(Math.sin(t * 18 + o.lane) * 1);
      if (ready(SPT.cat)) c.drawImage(SPT.cat, x - 12, y - 12 + ty);
    } else if (o.kind === 'coin') { const b = Math.sin(t * 20 + o.lane * 2) > 0 ? 0 : 1; drawSpr(c, DSPR.coin, x - 5, y - 5 + b, false, 1); c.fillStyle = '#fff7c2'; c.fillRect(x + 4, y - 7, 1, 1); }
    else if (o.kind === 'gold') { const b = Math.sin(t * 20 + o.lane * 2) > 0 ? 0 : 1; drawSpr(c, DSPR.gold, x - 7, y - 5 + b, false, 1); c.fillStyle = '#fff7c2'; c.fillRect(x + 6, y - 7, 1, 1); }
  }

  // 플레이어 빨간 스쿠터 (후면 뷰, 기울기 3프레임 + 배기 불꽃)
  const mx = Math.round(laneCenter(drive.laneF)), my = 96;
  const blink = now < drive.invulnUntil && Math.floor(now / 80) % 2 === 0;
  const lean = drive.lane - drive.laneF;
  const spr = lean < -0.14 ? SPT.scooterL : lean > 0.14 ? SPT.scooterR : SPT.scooterS;
  const sw = spr && ready(spr) ? spr.naturalWidth : 19, sh = spr && ready(spr) ? spr.naturalHeight : 40;
  // 그림자
  c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(mx - 8, 104, 16, 3);
  if (!blink) {
    // 배기 불꽃 (터보/평소)
    const fl = Math.floor(now / 45) % 3;
    c.fillStyle = '#ffd166'; c.fillRect(mx - 3, 104 + fl, 6, 2);
    c.fillStyle = '#ff7a45'; c.fillRect(mx - 2, 106 + fl, 4, 2 + fl);
    c.fillStyle = '#fff7c2'; c.fillRect(mx - 1, 103, 2, 2);
    if (ready(spr)) c.drawImage(spr, mx - Math.floor(sw / 2), 106 - sh);
  }
  // 횡이동 잔상
  if (Math.abs(drive.laneF - drive.lane) > 0.08) {
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(mx - 12, my - 8, 2, 12); c.fillRect(mx + 11, my - 8, 2, 12);
  }
  // FX 텍스트 (도트 폰트 2배)
  for (const f of drive.fx) {
    const age = now - f.born;
    if (age < 0 || age > 650) continue;
    const k = age / 650;
    const w = pixTextWidth(f.text, 2);
    c.globalAlpha = 1 - k;
    drawPixText(c, f.text, Math.round(mx - w / 2), Math.round(my - 30 - k * 16), f.color, 2, '#000000');
    c.globalAlpha = 1;
  }
  if (now < drive.invulnUntil) { c.fillStyle = 'rgba(255,60,90,' + (0.25 * (1 - (drive.invulnUntil - now) / 800)).toFixed(3) + ')'; c.fillRect(0, 22, W, H - 22); }
  c.restore();

  // "GO!" 안내 첫 순간
  if (drive.t < 0.5 && Math.floor(now / 90) % 2 === 0) {
    drawPixText(c, 'GO!!', W - 44, 30, '#ffe56b', 2, '#000000');
  }
}
function Image_drawVehicle(c, img, cx, cy, w, h, bob) {
  // 차량 그림자 + 스프라이트 (좌우 살짝 흔들)
  c.fillStyle = 'rgba(0,0,0,0.36)';
  c.fillRect(cx - w / 2 + 2, cy + h / 2 - 3, w - 4, 3);
  if (!ready(img)) return;
  c.drawImage(img, cx - Math.floor(w / 2) + (bob ? 1 : 0), cy - Math.floor(h / 2));
}

/* ─ 15-2. 도트 치킨 튀기기 & 박스 포장 타이밍 ──────────────── */
const FRY_P1 = 1050, FRY_P2 = 1050, FRY_RES = 380;   // 합계 2480ms (2.0~2.5초)
const triWave = u => { const x = u - Math.floor(u); return x < 0.5 ? x * 2 : 2 - x * 2; };
function fryPos(d, now) {
  const period = d.phase === 0 ? 900 : 680;
  return triWave((now - d.phaseStart) / period);
}
function startFry(now) {
  drive = {
    kind: 'fry', start: now, end: now + FRY_P1 + FRY_P2 + FRY_RES,
    phase: 0, phaseStart: now, hit1: null, hit2: null, result: null, fx: []
  };
  $('fryHud').textContent = '① 튀기기';
  $('fryBar').style.width = '100%';
  $('fryBtn').disabled = false;
  $('fryBtn').innerHTML = '🍗 지금! <kbd>Space</kbd>';
  $('fryHint').innerHTML = '황금 존에서 탭!<small>① 튀기기 → ② 박스 포장, 두 번의 타이밍!</small>';
  $('fryGame').hidden = false;
  sfxDriveStart();
  drawFry(now);
}
function fryPress(now) {
  if (!drive || drive.kind !== 'fry') return;
  const d = drive;
  if (d.phase >= 2) return;
  const pos = fryPos(d, now);
  const dist = Math.abs(pos - 0.5);
  const grade = dist <= 0.095 ? 'perfect' : dist <= 0.24 ? 'good' : 'miss';
  if (d.phase === 0) {
    d.hit1 = grade;
    d.phase = 1; d.phaseStart = now;
    if (grade === 'perfect') { sfxFryHit(true); d.fx.push({ text: 'PERFECT!', color: '#ffe56b', born: now }); }
    else if (grade === 'good') { sfxFryHit(false); d.fx.push({ text: 'GOOD!', color: '#7CFFB2', born: now }); }
    else { sfxFryMiss(); d.fx.push({ text: 'MISS...', color: '#94a3b8', born: now }); }
    $('fryHud').textContent = '② 포장!';
    $('fryHint').innerHTML = '이제 <b>박스 포장</b> 타이밍!<small>한 번 더! 황금 존에서 탭!</small>';
  } else {
    d.hit2 = grade;
    d.phase = 2; d.phaseStart = now;
    d.fx.length = 0;
    const sc = (d.hit1 === 'perfect' ? 2 : d.hit1 === 'good' ? 1 : 0) + (grade === 'perfect' ? 2 : grade === 'good' ? 1 : 0);
    d.result = sc >= 4 ? 'perfect' : sc >= 2 ? 'good' : 'miss';
    d.end = now + FRY_RES;
    if (d.result === 'perfect') sfxFryPerfect(); else if (d.result === 'good') sfxFryHit(true); else sfxFryMiss();
    $('fryHud').textContent = d.result === 'perfect' ? 'PERFECT!' : d.result === 'good' ? 'GOOD!' : 'MISS...';
    $('fryBtn').disabled = true;
  }
}
function stepFry(dt, now) {
  const d = drive;
  if (!d) return;
  if (d.phase === 0 && now >= d.phaseStart + FRY_P1) {
    d.hit1 = 'miss'; d.phase = 1; d.phaseStart = now;
    d.fx.push({ text: 'MISS...', color: '#94a3b8', born: now });
    sfxFryMiss();
    $('fryHud').textContent = '② 포장!';
  } else if (d.phase === 1 && now >= d.phaseStart + FRY_P2) {
    d.hit2 = 'miss'; d.phase = 2; d.phaseStart = now; d.end = now + FRY_RES; d.fx.length = 0;
    const sc = (d.hit1 === 'perfect' ? 2 : d.hit1 === 'good' ? 1 : 0);
    d.result = sc >= 2 ? 'good' : 'miss';
    d.fx.push({ text: 'MISS...', color: '#94a3b8', born: now });
    sfxFryMiss();
    $('fryHud').textContent = d.result === 'good' ? 'GOOD!' : 'MISS...';
    $('fryBtn').disabled = true;
  } else if (d.phase === 2 && now >= d.end) {
    finishFry(now); return;
  }
  $('fryBar').style.width = (Math.max(0, 1 - (now - d.start) / (d.end - d.start)) * 100).toFixed(1) + '%';
}
function finishFry(now) {
  const d = drive;
  drive = null;
  $('fryGame').hidden = true;
  miniCount.fry++;
  const r = d.result || 'miss';
  let bonus = null;
  if (r === 'perfect') {
    bonus = { boost: 2.5, tip: 200, label: '겉바속촉 PERFECT!' };
    flash = 0.25; flashColor = '255,215,90';
    $('status').textContent = '🍗 겉바속촉 PERFECT! 즉시 출발 부스트 2.5초 + 팁 200원!';
  } else if (r === 'good') {
    bonus = { boost: 1.0, tip: 100, label: 'GOOD 포장!' };
    $('status').textContent = '🍗 GOOD! 소소한 보너스 팁 100원 + 부스트 1초!';
  } else {
    $('status').textContent = '🍗 타이밍을 놓쳤다… 그래도 치킨은 뜨끈하게 받았어요!';
  }
  miniLog.push({ kind: 'fry', hit1: d.hit1, hit2: d.hit2, result: r, tip: bonus ? bonus.tip : 0, boost: bonus ? bonus.boost : 0 });
  runPickupCut(now, bonus);
}
function drawFry(now) {
  if (!drive || drive.kind !== 'fry') return;
  const c = fctx, W = 192, H = 120, d = drive;
  c.imageSmoothingEnabled = false;
  if (ready(PIMG.fryBg)) c.drawImage(PIMG.fryBg, 0, 0);
  else { c.fillStyle = '#0e1a24'; c.fillRect(0, 0, W, H); }
  // 상단 어둠 띠 + 단계 라벨
  c.fillStyle = 'rgba(5,8,20,0.6)'; c.fillRect(0, 0, W, 17);
  const label = d.phase === 0 ? 'FRY!' : d.phase === 1 ? 'PACK!' : '';
  if (label) drawPixText(c, label, 4, 4, d.phase === 0 ? '#ffe56b' : '#7dd3fc', 1, '#000000');
  drawPixText(c, d.phase === 0 ? '1/2' : d.phase === 1 ? '2/2' : 'OK', W - 22, 4, '#cbd5ff', 1, '#000000');
  // 타이밍 바 (하단) — 황금 존 + 마커
  if (d.phase < 2) {
    const bx = 12, bw = 168, by = 102, bh = 11;
    c.fillStyle = '#0b0f24'; c.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    c.fillStyle = '#1c2a52'; c.fillRect(bx, by, bw, bh);
    const gx = bx + bw * 0.26, gw = bw * 0.48;
    c.fillStyle = '#14532d'; c.fillRect(gx, by, gw, bh);
    const px0 = bx + bw * 0.405, pw = bw * 0.19;
    c.fillStyle = '#b45309'; c.fillRect(px0, by, pw, bh);
    c.fillStyle = '#ffd166'; c.fillRect(px0 + 1, by + 1, pw - 2, bh - 5);
    c.fillStyle = '#fff7c2'; c.fillRect(px0 + 2, by + 1, pw - 4, 2);
    c.strokeStyle = '#f8f9fa'; c.lineWidth = 1; c.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
    const pos = fryPos(d, now);
    const mx = Math.round(bx + bw * pos);
    c.fillStyle = '#ffffff'; c.fillRect(mx, by - 4, 2, bh + 8);
    c.fillStyle = '#ff4d6d'; c.fillRect(mx, by - 6, 2, 3); c.fillRect(mx, by + bh + 4, 2, 3);
    c.fillStyle = '#ffe56b'; c.fillRect(mx, by - 3, 2, bh + 6);
  }
  // 판정 텍스트
  for (const f of d.fx) {
    const age = now - f.born;
    if (age < 0 || age > 850) continue;
    const k = age / 850;
    c.globalAlpha = 1 - k * k;
    const w = pixTextWidth(f.text, 3);
    drawPixText(c, f.text, Math.round(W / 2 - w / 2), Math.round(40 - k * 12), f.color, 3, '#000000');
    c.globalAlpha = 1;
  }
  if (d.phase === 2) {
    const r = d.result || 'miss';
    const txt = r === 'perfect' ? 'PERFECT!' : r === 'good' ? 'GOOD!' : 'MISS...';
    const col2 = r === 'perfect' ? '#ffe56b' : r === 'good' ? '#7CFFB2' : '#94a3b8';
    if (r !== 'miss') drawFocusLines(c, W / 2, H / 2, W, H, 0.55, '#fff3b0');
    const sc = r === 'miss' ? 2 : 3;
    const w = pixTextWidth(txt, sc);
    c.fillStyle = '#0b0f24'; c.fillRect(Math.round(W / 2 - w / 2) - 8, 38, w + 16, 7 * sc + 12);
    c.fillStyle = col2; c.fillRect(Math.round(W / 2 - w / 2) - 8, 38, w + 16, 2); c.fillRect(Math.round(W / 2 - w / 2) - 8, 38 + 7 * sc + 10, w + 16, 2);
    drawPixText(c, txt, Math.round(W / 2 - w / 2), 45, col2, sc, '#000000');
    if (r === 'perfect') {
      const sp = Math.floor(now / 55);
      for (let k = 0; k < 10; k++) {
        const sx = 16 + ((sp * 13 + k * 41) % 158), sy = 20 + ((sp * 7 + k * 29) % 66);
        pixSparkle(c, sx, sy, k % 2 ? '#fff7c2' : '#ffe56b');
      }
    }
  }
  // 기름 방울 반짝이
  const sp2 = Math.floor(now / 90);
  pixSparkle(c, 60 + ((sp2 * 11) % 70), 58 + ((sp2 * 7) % 30), '#ffe56b');
  pixSparkle(c, 120 + ((sp2 * 5) % 50), 46 + ((sp2 * 9) % 30), '#fff7c2');
  if (d.phase < 2) {
    // 남은 시간 바 (하단 얇게, 바 아래)
    const left = Math.max(0, Math.min(1, (now - d.start) / (d.phase === 0 ? FRY_P1 : FRY_P1 + FRY_P2)));
    c.fillStyle = '#0b0f24'; c.fillRect(14, 116, 164, 3);
    c.fillStyle = '#ffd166'; c.fillRect(15, 117, Math.round(162 * (1 - left)), 1);
  }
}

/* ─ 15-3. 도트 아파트 엘리베이터 타기 ──────────────────────── */
const ELEV_FLOORS = [304, 502, 702, 808, 1102, 1205, 1503, 1802];
function startElev(node, now) {
  if (!canStartMini('elev')) { deliverByPlayer(node, now); return; }
  const pool = ELEV_FLOORS;
  const t1 = pool[(cur * 3 + node) % pool.length];
  let t2 = pool[(cur * 5 + node * 3 + 2) % pool.length];
  if (t2 === t1) t2 = pool[(pool.indexOf(t1) + 3) % pool.length];
  const opts = [t1, t2];
  let k = 1;
  while (opts.length < 4 && k < 24) {
    const f = pool[(cur + node + k * 2) % pool.length];
    if (!opts.includes(f)) opts.push(f);
    k++;
  }
  opts.sort((a, b) => a - b);
  drive = {
    kind: 'elev', start: now, end: now + 2800, node, targets: [t1, t2], idx: 0, opts,
    doneAt: 0, wrong: 0, fx: [], flash: -1e9
  };
  const panel = $('elevPanel'); panel.innerHTML = '';
  opts.forEach((f, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'elev-btn'; b.dataset.i = i;
    b.innerHTML = `${f}<small>호</small>`;
    b.addEventListener('click', e => { e.preventDefault(); elevPress(i, performance.now()); });
    panel.appendChild(b);
  });
  $('elevHud').textContent = `목표 ${t1}호 (1/2)`;
  $('elevHint').innerHTML = '화면의 <b>목표 층수 버튼</b>을 누르세요!<small>2층 연속 성공하면 VIP 엘베! (숫자키 1~4도 가능)</small>';
  $('elevGame').hidden = false;
  sfxDriveStart();
  drawElev(now);
}
function elevPress(i, now) {
  if (!drive || drive.kind !== 'elev' || drive.idx >= 2) return;
  const d = drive;
  const btn = $('elevPanel').children[i];
  if (!btn || btn.disabled) return;
  if (d.opts[i] === d.targets[d.idx]) {
    d.idx++;
    btn.classList.add('hit'); btn.disabled = true;
    sfxElevPress();
    d.fx.push({ text: d.idx >= 2 ? 'OPEN!' : 'UP!', color: '#7CFFB2', born: now });
    if (d.idx >= 2) {
      d.doneAt = now;
      d.end = Math.min(d.end, now + 480);
      $('elevHud').textContent = 'VIP 성공! 문 열림';
      sfxElevOpen();
    } else {
      $('elevHud').textContent = `목표 ${d.targets[d.idx]}호 (2/2)`;
    }
  } else {
    d.wrong++; d.flash = now;
    btn.classList.add('wrong');
    setTimeout(() => { try { btn.classList.remove('wrong'); } catch (e) {} }, 220);
    sfxElevWrong();
    d.end = Math.max(now + 300, d.end - 200);
    d.fx.push({ text: 'X', color: '#ff6b81', born: now });
    const fr = $('elevFrame');
    fr.classList.remove('shake'); void fr.offsetWidth; fr.classList.add('shake');
  }
}
function stepElev(dt, now) {
  const d = drive;
  if (!d) return;
  if (d.doneAt) { if (now >= d.end) finishElev(now, true); return; }
  if (now >= d.end) { finishElev(now, false); return; }
  $('elevBar').style.width = (Math.max(0, Math.min(1, (d.end - now) / Math.max(1, d.end - d.start))) * 100).toFixed(1) + '%';
}
function finishElev(now, ok) {
  const d = drive;
  drive = null;
  $('elevGame').hidden = true;
  miniCount.elev++;
  const node = d.node;
  miniLog.push({ kind: 'elev', ok: !!ok, wrong: d.wrong, tip: ok ? 300 : 0, time: ok ? 2 : 0, floors: d.targets.slice() });
  if (ok) {
    sessionTip += 300; timeLeft += 2;
    spawnFloater(SIZE / 2, 190, '🛗 VIP 엘베 성공! +300원 + 2초!', '#ffe56b', true);
    spawnBurst(px(map.p[node].x), px(map.p[node].y) - 60, '#ffe56b', 20, ['✨', '⭐', '🛗']);
    flash = 0.25; flashColor = '255,215,90';
    $('status').textContent = '🛗 딱! 문 열림 — VIP 엘베 성공! 팁 +300원 + 2초!';
  } else {
    spawnFloater(SIZE / 2, 190, '🪜 계단으로 올라감… (보너스 없음)', '#cbd5e1');
    $('status').textContent = '🪜 목표 층을 못 눌렀어요… 계단으로 올라갑니다 (보너스 없음)';
  }
  updateHUD();
  if (state === 'playing') deliverByPlayer(node, now);
}
function drawElev(now) {
  if (!drive || drive.kind !== 'elev') return;
  const c = ectx, W = 192, H = 120, d = drive;
  c.imageSmoothingEnabled = false;
  if (ready(PIMG.elevBg)) c.drawImage(PIMG.elevBg, 0, 0);
  else { c.fillStyle = '#16203a'; c.fillRect(0, 0, W, H); }
  if (d.doneAt) {
    const k = Math.min(1, (now - d.doneAt) / 420);
    c.fillStyle = `rgba(255,230,150,${(0.18 + 0.55 * k).toFixed(2)})`;
    c.fillRect(67, 25, Math.round(58 * k), 80);
    drawFocusLines(c, W / 2, 58, W, H, 0.5, '#fff3b0');
  }
  // 층 표시기 (도어 위) — 목표 층을 도트 숫자로
  c.fillStyle = '#0b0f24'; c.fillRect(66, 2, 60, 22);
  c.strokeStyle = d.doneAt ? '#7CFFB2' : '#ffd166'; c.strokeRect(66.5, 2.5, 59, 21);
  const target = d.idx < 2 ? d.targets[d.idx] : d.targets[1];
  const txt = String(target);
  const tw = pixTextWidth(txt, 2);
  drawPixText(c, txt, Math.round(W / 2 - tw / 2), 8, d.doneAt ? '#7CFFB2' : '#ffe56b', 2, '#000000');
  // 진행 표시 (2칸) + GO
  for (let k = 0; k < 2; k++) {
    c.fillStyle = k < d.idx ? '#7CFFB2' : '#2d3d73';
    c.fillRect(8 + k * 8, 4, 5, 5);
  }
  drawPixText(c, 'GO', 8, 13, '#7dd3fc', 1, '#000000');
  drawPixText(c, 'TARGET', W - 40, 13, '#ffe6b5', 1, '#000000');
  // 판정 fx
  for (const f of d.fx) {
    const age = now - f.born;
    if (age < 0 || age > 600) continue;
    const k = age / 600;
    c.globalAlpha = 1 - k;
    const w = pixTextWidth(f.text, 2);
    drawPixText(c, f.text, Math.round(W / 2 - w / 2), Math.round(42 - k * 12), f.color, 2, '#000000');
    c.globalAlpha = 1;
  }
  if (d.doneAt) {
    const txt2 = 'VIP OPEN!';
    const w = pixTextWidth(txt2, 2);
    c.fillStyle = '#0b0f24'; c.fillRect(Math.round(W / 2 - w / 2) - 6, 44, w + 12, 22);
    c.fillStyle = '#ffe56b'; c.fillRect(Math.round(W / 2 - w / 2) - 6, 44, w + 12, 2); c.fillRect(Math.round(W / 2 - w / 2) - 6, 64, w + 12, 2);
    drawPixText(c, txt2, Math.round(W / 2 - w / 2), 49, '#ffe56b', 2, '#000000');
  }
  // 실수 붉은 플래시
  const wf = (now - d.flash) / 220;
  if (wf >= 0 && wf < 1) { c.fillStyle = `rgba(255,60,90,${(0.32 * (1 - wf)).toFixed(2)})`; c.fillRect(0, 0, W, H); }
  // 남은 시간 바 (하단)
  const left = Math.max(0, Math.min(1, (d.end - now) / Math.max(1, d.end - d.start)));
  c.fillStyle = '#0b0f24'; c.fillRect(14, 112, 164, 5);
  c.fillStyle = left < 0.3 ? '#ff4d6d' : '#38bdf8'; c.fillRect(15, 113, Math.round(162 * left), 3);
}

/* ── 16. FX 헬퍼 ────────────────────────────────────────────── */
function spawnBurst(x, y, color, count = 14, emojis = []) {
  if (calm.matches) return;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const sp = 2.2 + Math.random() * 4.6;
    particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5,
      life: 1, decay: 0.022 + Math.random() * 0.02,
      r: 5 + Math.random() * 5, color,
      emoji: emojis.length && i < emojis.length ? emojis[i] : null
    });
  }
}
function spawnFloater(x, y, str, color = '#ffd36b', big = false) {
  floaters.push({ x, y, str, color, life: 1, big });
}
function triggerShake() {
  if (calm.matches) return;
  wrap.classList.remove('shake');
  void wrap.offsetWidth;
  wrap.classList.add('shake');
}
function tossBox(x1, y1, x2, y2, dur, delay, onDone) {
  flyingBoxes.push({ x1, y1, x2, y2, dur, start: performance.now() + (delay || 0), t: undefined, onDone });
}

/* ── 17. 메인 업데이트 ──────────────────────────────────────── */
function step(dt, now) {
  timeLeft -= dt;
  if (timeLeft <= 0) { timeLeft = 0; endRound('time'); return; }
  gameTime += dt;

  // 급행 마감
  for (const id of expressIds) {
    const o = orders[id];
    if (o.expState === 'live' && gameTime >= o.deadline) {
      o.expState = 'miss';
      spawnFloater(px(map.p[id].x), px(map.p[id].y) - 72, '급행 시간 초과… 식음 😭', '#ff6b81', true);
      if (combo > 0) { combo = 0; spawnFloater(SIZE / 2, 250, '콤보 리셋!', '#ff8fa3'); }
      sfxExpressMiss();
      $('status').textContent = `⚡ ${letter(id)}집 급행 주문이 식어버렸어요… (콤보 리셋)`;
    }
  }

  updateDanger(dt, now);

  updatePlayer(dt, now);
  updateScooterFX(dt);
  if (cut || drive || state !== 'playing') return;

  updateRival(dt, now);
  updateRivalWarning(now);

  if (gameTime < boostUntil || gameTime < turboUntil || feverActive()) {
    trail.push({ x: player.x, y: player.y, life: 1, gold: feverActive() || gameTime < boostUntil || gameTime < turboUntil });
    if (trail.length > 90) trail.shift();
  }
  flash = Math.max(0, flash - dt * 2.2);
}

function stepDemo(dt, now) {
  const demoMove = (m, speed) => {
    if (!m.waypoints.length) {
      if (now < m.demoWait) return;
      let pick = 1, guard = 0;
      do { pick = 1 + Math.floor(Math.random() * n); guard++; } while (pick === m.demoLast && guard < 20);
      m.demoLast = pick;
      planPath(m, pick);
      if (!m.waypoints.length) return;
    }
    const arrived = advance(m, speed * dt);
    if (arrived) {
      const node = m.demoLast;
      const hx = px(map.p[node].x), hy = px(map.p[node].y);
      spawnBurst(hx, hy - 10, m === player ? '#ffd36b' : '#60a5fa', 10, ['✨', '🍗']);
      bubbles[node] = { text: m === player ? '주문! 🍗' : '라이벌 등장!', until: now + 1400, gray: m !== player };
      tossBox(px(m.x), px(m.y) - 46, hx, hy - 14, 220, 0, null);
      m.demoWait = now + 350;
      m.waypoints = []; m.target = null;
    }
  };
  demoMove(player, PLAYER_SPEED * 0.9);
  if (mode === 'battle') demoMove(rival, RIVALS[tier].speed * 0.9);
  flash = Math.max(0, flash - dt * 2.2);
}

/* 지도 3D 스쿠터: 코너 기울기 + 배기 연기 */
function updateScooterFX(dt) {
  if (!player) return;
  const moving = player.waypoints && player.waypoints.length > 0;
  let target = 0;
  if (moving) {
    const wp = player.waypoints[0];
    const dx = wp.x - player.x, dy = wp.y - player.y;
    if (Math.abs(dx) > Math.abs(dy)) target = Math.sign(dx);   // 좌/우 코너면 기울기
  }
  player.tiltF = (player.tiltF || 0) + (target - (player.tiltF || 0)) * Math.min(1, dt * 9);
  if (moving) {
    player.smokeAt = player.smokeAt || 0;
    if (gameTime >= player.smokeAt) {
      player.smokeAt = gameTime + 0.085;
      smoke.push({ x: player.x, y: player.y, vx: -0.04 + Math.random() * 0.08, vy: 0.18 + Math.random() * 0.16, life: 1, r: 7 + Math.random() * 4 });
      if (smoke.length > 44) smoke.shift();
    }
  }
}

function updateFX(dt, now) {
  for (let i = trail.length - 1; i >= 0; i--) { trail[i].life -= dt * 2.8; if (trail[i].life <= 0) trail.splice(i, 1); }
  for (let i = smoke.length - 1; i >= 0; i--) {
    const s = smoke[i];
    s.x += s.vx; s.y += s.vy; s.life -= dt * 2.4; s.r += dt * 16;
    if (s.life <= 0) smoke.splice(i, 1);
  }
  for (let i = flyingBoxes.length - 1; i >= 0; i--) {
    const b = flyingBoxes[i];
    if (now < b.start) { b.t = undefined; continue; }
    const p = Math.min(1, (now - b.start) / b.dur);
    b.t = p;
    if (p >= 1) {
      flyingBoxes.splice(i, 1);
      if (b.onDone) b.onDone();
    }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.y -= f.big ? 0.8 : 1.15; f.life -= dt * 0.85;
    if (f.life <= 0) floaters.splice(i, 1);
  }
  for (const k in bubbles) { if (now > bubbles[k].until) delete bubbles[k]; }
  if (toast.until && now > toast.until) toast = { text: '', until: 0 };
}

/* ── 18. 라운드 종료 & 결과 ─────────────────────────────────── */
function makeHint(eff) {
  if (eff <= 105) return '👑 거의 최단 경로! 동선 설계가 완벽에 가까워요.';
  if (eff <= 115) return '👍 아주 효율적! 같은 방향 집끼리 묶어 다녔네요.';
  if (eff <= 130) return '🙂 좋아요! 다음엔 보온통 재수령 지점과 순서를 더 신중히 골라 보세요.';
  return '🧭 아직 여유! 최적 경로(점선)를 보며 한 바퀴 도는 동선을 다시 짜 보세요.';
}
/* 탐욕법(가까운 집부터) 거리 — CVRP 최적과 같은 기준(마지막 복귀 포함)으로 계산 */
function greedyDistance(ids) {
  const rest = ids.slice();
  let ux = map.p[0].x, uy = map.p[0].y, load = cap, dist = 0;
  while (rest.length) {
    if (load <= 0) {
      dist += Math.abs(ux - map.p[0].x) + Math.abs(uy - map.p[0].y);
      ux = map.p[0].x; uy = map.p[0].y; load = cap;
    }
    let bi = 0, bd = Infinity;
    for (let k = 0; k < rest.length; k++) {
      const hp = map.p[rest[k]];
      const dd = Math.abs(hp.x - ux) + Math.abs(hp.y - uy);
      if (dd < bd) { bd = dd; bi = k; }
    }
    const h = map.p[rest[bi]];
    dist += bd; ux = h.x; uy = h.y; load--; rest.splice(bi, 1);
  }
  dist += Math.abs(ux - map.p[0].x) + Math.abs(uy - map.p[0].y);
  return dist;
}
function endRound(reason) {
  if (state !== 'playing') return;
  state = 'over';
  if (cut) { cut = null; $('cutscene').hidden = true; afterCut = null; }
  if (drive) { drive = null; hideMiniDom(); }
  player.target = null; player.waypoints = [];
  rival.target = null; rival.waypoints = [];
  queue = [];
  const myIds = [];
  for (let i = 1; i <= n; i++) if (deliveredBy[i] === 'me') myIds.push(i);
  const opt = solveOptimal(myIds);
  const optAll = getOptimal();                 // 라이벌 없었다면 전체 집 최적
  const greedyDistU = greedyDistance(myIds);   // 탐욕법 비교용
  const myDistU = player.traveled;
  let verdict, sub;
  if (mode === 'battle') {
    if (score > rivalScore) { verdict = 'WIN'; sub = `라이벌을 ${score - rivalScore}점 차로 이겼다! 🏆`; }
    else if (score < rivalScore) { verdict = 'LOSE'; sub = `라이벌에게 ${rivalScore - score}점 차로 졌다… 다시 도전!`; }
    else { verdict = '무승부'; sub = '점수가 똑같다! 한 끗 차 승부였어요.'; }
  } else {
    if (myDeliveries >= n) { verdict = 'WIN'; sub = `${n}집 모두 배달 완료! 완벽 클리어 🏆`; }
    else { verdict = 'LOSE'; sub = `${n}집 중 ${myDeliveries}집 배달 — 시간이 부족했어요!`; }
  }
  const won = verdict === 'WIN';
  const prev = records[cur];
  records[cur] = {
    best: Math.max(score, prev ? prev.best || 0 : 0),
    won: won || !!(prev && prev.won),
    tip: (prev ? prev.tip || 0 : 0) + sessionTip,
    plays: (prev ? prev.plays || 0 : 0) + 1
  };
  totalTips += sessionTip;
  save();
  lastResult = { opt, optAll, greedyDistU, myDistU, reason, verdict, won, optDistU: opt.dist };
  if (window.__cd && window.__cd.onRoundEnd) window.__cd.onRoundEnd(lastResult);

  const vEl = $('verdict');
  vEl.textContent = verdict === 'WIN' ? '🏆 WIN!' : verdict === 'LOSE' ? '😵 LOSE…' : '🤝 무승부';
  vEl.className = 'verdict ' + (verdict === 'WIN' ? 'win' : verdict === 'LOSE' ? 'lose' : 'draw');
  $('verdictSub').textContent = sub;
  $('rMyScore').textContent = score + '점';
  $('rRivalScore').textContent = mode === 'battle' ? rivalScore + '점' : '혼자';
  $('rMyDeliver').textContent = `${myDeliveries}집`;
  $('rRivalDeliver').textContent = mode === 'battle' ? `${rivalDeliveries}집` : '—';
  $('rCombo').textContent = 'x' + maxCombo;
  $('rTip').textContent = sessionTip.toLocaleString() + '원';
  $('rTime').textContent = Math.max(0, timeLeft).toFixed(1) + '초';
  const myM = Math.round(myDistU * CELL_M), optM = Math.round(opt.dist * CELL_M);
  $('rDist').textContent = myM.toLocaleString() + 'm';
  $('rOpt').textContent = myIds.length ? optM.toLocaleString() + 'm' : '—';
  const eff = opt.dist > 0 ? Math.round((myDistU / opt.dist) * 100) : 100;
  $('rEff').textContent = myIds.length ? eff + '%' : '—';
  // 🧠 탐욕법 비교 한 줄 카드 (실제 계산 숫자)
  const gCard = $('greedCard');
  if (myIds.length) {
    const optM = Math.round(opt.dist * CELL_M), greedyM = Math.round(greedyDistU * CELL_M);
    const diffM = greedyM - optM;
    gCard.hidden = false;
    if (diffM > 0) $('greedLine').textContent = `가까운 집부터 갔다면 ${diffM.toLocaleString()}m 더 걸렸어요!`;
    else if (diffM === 0) $('greedLine').textContent = '탐욕법과 같은 효율이었어요!';
    else $('greedLine').textContent = `가까운 집부터가 ${Math.abs(diffM).toLocaleString()}m 더 짧았어요!`;
    $('greedSub').textContent = `탐욕법(가까운 집 우선) ${greedyM.toLocaleString()}m vs 최적 ${optM.toLocaleString()}m · 내가 맡은 ${myIds.length}집 기준`;
  } else {
    gCard.hidden = true;
  }
  $('rHint').textContent = (myIds.length ? makeHint(eff) : '이번 라운드엔 내가 배달한 집이 없어요.') + (reason === 'time' && deliveredCount < n ? ` (시간 초과로 ${n - deliveredCount}집 미배달)` : '') + (mode === 'battle' && myIds.length && myIds.length < n ? ` 내가 맡은 ${myIds.length}집 기준 최적 거리예요.` : '') + (mode === 'battle' && myIds.length < n ? ' [라이벌 없었다면 전체 최적 경로]를 켜서 전체 최적도 비교해 보세요.' : '');
  $('result').classList.toggle('solo-mode', mode === 'solo');
  $('result').hidden = false;
  renderGrowth();
  if (!$('shopModal').hidden) renderShop();
  $('nextStage').textContent = cur + 1 < MAPS.length ? '다음 스테이지 ▶' : '처음부터 다시 ▶';
  $('status').textContent = '🏁 라운드 종료! 결과를 확인하고 다시 도전하거나 다음 스테이지로 가세요.';
  updateStageUI(); renderStageStrip(); updateHUD();
  if (won) { sfxWin(); spawnBurst(SIZE / 2, 300, '#ffd36b', 30, ['🎉', '⭐', '🍗', '✨']); }
  else sfxLose();
  if (window.matchMedia('(max-width: 880px)').matches) {
    setTimeout(() => { const r = $('result'); if (r && !r.hidden) r.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
  }
}

/* ── 19. 메인 캔버스 드로잉 ─────────────────────────────────── */
function town() {
  if (ready(IMG.town)) return ctx.drawImage(IMG.town, 0, 0, SIZE, SIZE);
  box(0, 0, SIZE, SIZE, '#8fbf78');
}
function cars(t) {
  ['#e4576b', '#3f8fd2', '#fff4dc', '#9a72d6'].forEach((color, i) => {
    const flat = i % 2 === 0, lane = px([1, 8, 6, 3][i]) + 7;
    const at = ((t * (0.04 + i * 0.008) + i * 0.27) % 1) * SIZE;
    box(flat ? at : lane - 8, flat ? lane - 8 : at, flat ? 34 : 16, flat ? 16 : 34, color);
  });
}
function drawSignal(s, t) {
  const gx = px(s.x) + 27, gy = px(s.y) - 30;
  const green = sigGreen(s, performance.now());
  box(gx - 3, gy, 6, 46, '#333');
  box(gx - 11, gy - 26, 22, 40, '#222');
  circle(gx, gy - 16, 7, green ? '#533' : '#ff5252');
  circle(gx, gy + 3, 7, green ? '#4dff88' : '#253');
  if (green && !calm.matches) {
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 6);
    circle(gx, gy + 3, 14, '#4dff88');
    ctx.globalAlpha = 1;
  }
}
function drawWork(t) {
  const w = work, x = px(w.x + 0.5), y = px(w.y);
  box(x - 36, y - 14, 72, 28, '#ffb000');
  for (let k = -30; k < 30; k += 24) {
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.moveTo(x + k, y + 14); ctx.lineTo(x + k + 12, y - 14);
    ctx.lineTo(x + k + 24, y - 14); ctx.lineTo(x + k + 12, y + 14);
    ctx.fill();
  }
  rrect(x - 46, y - 46, 92, 26, 8, '#1b1200ee', '#ffb000', 2);
  text('🚧 공사', x, y - 33, 17, '#ffd36b');
}
function drawArc(cx, cy, r, frac, color) {
  ctx.save();
  ctx.lineWidth = 10; ctx.lineCap = 'butt';
  ctx.strokeStyle = '#00000077';
  ctx.beginPath(); ctx.arc(cx, cy + 6, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.arc(cx, cy + 6, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, frac)); ctx.stroke();
  ctx.restore();
}
function drawHome(i, x, y) {
  if (aptIds.has(i)) {
    // 3D 미니어처 한국 아파트 타워 (80×128)
    if (ready(SPT.apt)) ctx.drawImage(SPT.apt, x - 40, y - 100, 80, 128);
    return;
  }
  if (ready(IMG.house)) ctx.drawImage(tinted(i % 4), x - 42, y - 52, 84, 79);
}
function drawHouse(i, t, now, clock) {
  const hp = map.p[i], x = px(hp.x), y = px(hp.y);
  const o = orders[i], by = deliveredBy[i];
  const qIdx = queue.indexOf(i);
  const isExp = o.express && o.expState === 'live';
  const apt = aptIds.has(i);
  const off = apt ? 60 : 0;              // 아파트는 타워가 크므로 배지들을 위로 올림
  const topMin = v => Math.max(4, v);   // 화면 위로 벗어나지 않게
  // 바닥 링
  if (by === 'me') circle(x, y + 6, apt ? 50 : 46, '#34d399aa');
  else if (by === 'rival') circle(x, y + 6, apt ? 48 : 42, '#64748baa');
  else if (qIdx === 0) circle(x, y + 6, (apt ? 50 : 46) + (calm.matches ? 0 : Math.sin(t * 8) * 3), '#ff7a45cc');
  else if (qIdx > 0) circle(x, y + 6, apt ? 48 : 42, '#ff7a4599');
  else if (isExp) circle(x, y + 6, (apt ? 50 : 46) + (calm.matches ? 0 : Math.sin(t * 7) * 5), '#ff3b5c88');
  else circle(x, y + 6, apt ? 44 : 38, '#ffffff55');
  drawHome(i, x, y);
  if (apt) {
    // 한국 아파트 동 배지 (예: APT 101동) — 배달 완료 시 ✓ 표시로 교체
    const tagW = 88;
    const tagY = topMin(y - 122);
    const bg = by === 'me' ? '#059669' : by === 'rival' ? '#475569' : '#0f766e';
    const bd = by === 'me' ? '#d1fae5' : by === 'rival' ? '#cbd5e1' : '#99f6e4';
    rrect(x - tagW / 2, tagY, tagW, 22, 6, bg, bd, 2);
    text(`${by ? '✓' : ''} APT ${aptDong[i]}동`, x, tagY + 11, 14, '#ecfeff');
  }
  letterBadge(x, y, letter(i));
  // 배달 완료 표시 (단독주택만 ∵ 아파트는 동 배지가 ✓ 로 바뀜)
  if (!apt && by === 'me') {
    rrect(x - 20, topMin(y - 64), 40, 34, 10, '#059669', '#fff', 2);
    text('✓', x, topMin(y - 46), 26, '#fff');
  } else if (!apt && by === 'rival') {
    rrect(x - 20, topMin(y - 64), 40, 34, 10, '#64748b', '#cbd5e1', 2);
    text('✓', x, topMin(y - 46), 26, '#e2e8f0');
  }
  // 급행 카운트다운 링
  if (isExp && state === 'playing') {
    const rem = Math.max(0, o.deadline - gameTime);
    const frac = Math.max(0, Math.min(1, rem / o.deadline));
    drawArc(x, y, 58, frac, rem <= 2.5 ? '#ff375f' : '#ff9f1c');
    if (!calm.matches && Math.floor(t * 6) % 2 === 0) {
      ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(x, y, 68, 0, Math.PI * 2); ctx.stroke();
    }
    const ey = topMin(y - 94 - off);
    rrect(x - 50, ey, 100, 30, 9, '#b3122b', '#fff', 2);
    text(`⚡${rem.toFixed(1)}s`, x, ey + 15, 20, '#fff');
  } else if (isExp) {
    const ey = topMin(y - 94 - off);
    rrect(x - 44, ey, 88, 30, 9, '#b3122b', '#fff', 2);
    text('⚡급행', x, ey + 15, 20, '#fff');
  }
  // 예약 번호 뱃지
  if (qIdx >= 0 && !by) {
    const num = queue.slice(0, qIdx + 1).filter(v => v > 0).length;
    const bx = clamp(x + 38, 30), by2 = clamp(y - 30 - off * 0.5, 30);
    circle(bx, by2, 22, '#101a3a');
    ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(bx, by2, 22, 0, Math.PI * 2); ctx.stroke();
    text(String(num), bx, by2 + 1, 26, '#ffd36b');
  }
  // 공정 경고 배지 (1회만, 3.4초 표시): ⚠️ 1단계 / ⚠️⚠️ 2단계
  const w = rivalWarn[i];
  if (w && state === 'playing' && !by) {
    const pulse = calm.matches ? 1 : 0.65 + 0.35 * Math.sin(t * 14);
    ctx.save(); ctx.globalAlpha = pulse;
    const txt = w.level === 2 ? '⚠️⚠️ 위험!' : '⚠️ 라이벌 접근!';
    const bw = w.level === 2 ? 148 : 178;
    const wy = topMin(y - 134 - off);
    rrect(x - bw / 2, wy, bw, 34, 10, w.level === 2 ? '#e11d48' : '#c2410c', '#fff', 3);
    text(txt, x, wy + 17, 21, '#fff');
    ctx.restore();
  }
  // 주문 멘트 버블
  const b = bubbles[i];
  if (b && clock <= b.until) drawBubble(x, y - (apt ? 48 : 0), b.text, b.gray ? '#e2e8f0' : '#ecfdf5', b.gray ? '#334155' : '#065f46');
}
function drawShop(t, now) {
  const sp = map.p[0], x = clamp(px(sp.x), 66), y = clamp(px(sp.y), 86);
  const needReload = state === 'playing' && player.load === 0;
  const queuedShop = queue.includes(0);
  if (needReload || queuedShop) {
    const r = 70 + (calm.matches ? 0 : Math.sin(t * 7) * 9);
    circle(x, y, r, needReload ? '#ffb70355' : '#ff7a4533');
    ctx.strokeStyle = needReload ? '#ffd36b' : '#ff7a45';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x, y, r - 6, 0, Math.PI * 2); ctx.stroke();
  }
  if (ready(IMG.shop)) ctx.drawImage(IMG.shop, x - 64, y - 84, 128, 122);
  const sy = y > 180 ? y - 114 : y + 40, sx = clamp(x, 62);
  const glow = calm.matches || Math.floor(t * 3) % 5 ? 18 : 6;
  ctx.shadowColor = needReload ? '#ffd36b' : '#ff4fa3';
  ctx.shadowBlur = glow;
  rrect(sx - 56, sy, 112, 34, 10, needReload ? '#ff6b35' : '#3a1540', '#ffd36b', 2);
  text(needReload ? '재수령! 🍗' : '치킨집', sx, sy + 18, 22, '#fff4dc');
  ctx.shadowBlur = 0;
  if (queuedShop && state === 'playing') {
    circle(sx + 52, sy - 6, 20, '#101a3a');
    text('🍗', sx + 52, sy - 6, 20, '#fff');
  }
}
function drawPlayer(t, now) {
  for (const p of trail) {
    ctx.globalAlpha = Math.max(0, p.life) * 0.45;
    circle(px(p.x), px(p.y) - 8, 32 * p.life + 6, p.gold ? '#ffb703' : '#7dd3fc');
    ctx.globalAlpha = Math.max(0, p.life) * 0.8;
    circle(px(p.x), px(p.y) - 8, 16 * p.life + 2, '#fff3b0');
  }
  ctx.globalAlpha = 1;
  const x = px(player.x), y = px(player.y);
  const bounce = calm.matches ? 0 : Math.abs(Math.sin(t * 16)) * 5;
  const boosting = gameTime < boostUntil || gameTime < turboUntil || feverActive();
  const tilt = (player.tiltF || 0) * 0.22;            // 코너/이동 방향 기울기
  ctx.save();
  ctx.translate(x, y - 14 - bounce);
  ctx.rotate(tilt);
  if (player.facing !== SCOOTER_FACES) ctx.scale(-1, 1);
  if (boosting) circle(0, 8, 58, feverActive() ? '#ffe56b88' : '#ffcf5a77');
  if (gameTime < player.miniUntil) circle(0, 8, 46, '#7dffb088');
  if (gameTime < player.slowUntil) circle(0, 8, 44, '#64748b66');
  if (ready(IMG.bike)) ctx.drawImage(getSkinSprite(skinId), -48, -48, 96, 95);
  ctx.restore();
  // 이름 + 보온통 배지 (스킨 색 테두리, 글자 폭에 맞춰 배지 폭 자동)
  const skin = skinOf(skinId);
  const label = `나 🍗×${player.load}`;
  ctx.font = '900 21px system-ui, "Apple SD Gothic Neo", sans-serif';
  const bw = Math.max(116, Math.ceil(ctx.measureText(label).width) + 26);
  const bx = Math.max(bw / 2 + 4, Math.min(SIZE - bw / 2 - 4, x)), by = clamp(y - 82 - bounce, 26);
  rrect(bx - bw / 2, by - 16, bw, 32, 11, player.load > 0 ? '#c2410ce6' : '#7f1d1de6', skin.color, 3);
  text(label, bx, by, 21, '#fff');
}
function drawSmoke(t) {
  for (const s of smoke) {
    ctx.globalAlpha = Math.max(0, s.life) * 0.34;
    circle(px(s.x) - 16, px(s.y) - 4 - (1 - s.life) * 24, s.r, '#e2e8f0');
  }
  ctx.globalAlpha = 1;
}
function drawRival(t, now) {
  if (mode !== 'battle') return;
  const R = RIVALS[tier];
  const x = px(rival.x), y = px(rival.y);
  const near4 = rival.target !== null && rival.target === player.target && state === 'playing';
  ctx.save();
  const bounce = calm.matches ? 0 : Math.abs(Math.sin(t * 15 + 1)) * 5;
  ctx.translate(x, y - 14 - bounce);
  if (rival.facing !== SCOOTER_FACES) ctx.scale(-1, 1);
  if (near4) {
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 12);
    circle(0, 8, 60, R.color);
    ctx.globalAlpha = 1;
  }
  if (ready(IMG.bike)) ctx.drawImage(getRivalSprite(), -48, -48, 96, 95);
  ctx.restore();
  // 성격 배지: 색·아이콘·이름 (🐣 순둥이 / ⚡ 급행 사냥꾼 / 👑 견제왕) — 글자 폭에 맞춰 배지 폭 자동
  const label = `${R.icon} ${R.name} 🍗×${rival.load}`;
  ctx.font = '900 19px system-ui, "Apple SD Gothic Neo", sans-serif';
  const bw = Math.max(156, Math.ceil(ctx.measureText(label).width) + 26);
  const bx = Math.max(bw / 2 + 4, Math.min(SIZE - bw / 2 - 4, x)), by = clamp(y - 82 - bounce, 26);
  rrect(bx - bw / 2, by - 16, bw, 32, 11, R.badge + 'ee', R.ring, 2);
  text(label, bx, by, 19, '#fff');
}
function drawQueuePath() {
  if (!queue.length) return;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,170,90,0.7)';
  ctx.lineWidth = 7;
  ctx.setLineDash([12, 14]);
  ctx.beginPath();
  ctx.moveTo(px(player.x), px(player.y));
  for (const wp of player.waypoints) ctx.lineTo(px(wp.x), px(wp.y));
  for (let k = 1; k < queue.length; k++) {
    const a = map.p[queue[k - 1]], b = map.p[queue[k]];
    ctx.lineTo(px(b.x), px(a.y));
    ctx.lineTo(px(b.x), px(b.y));
  }
  ctx.stroke();
  if (player.target !== null) {
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffffffdd';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(px(player.x), px(player.y));
    for (const wp of player.waypoints) ctx.lineTo(px(wp.x), px(wp.y));
    ctx.stroke();
  }
  ctx.restore();
}
function drawOptimal(opt, color, dash, lw) {
  ctx.save();
  ctx.strokeStyle = color || '#2dd4bf'; ctx.lineWidth = lw || 8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash || [18, 13]);
  for (const trip of opt.trips) {
    ctx.beginPath();
    let prev = 0;
    ctx.moveTo(px(map.p[0].x), px(map.p[0].y));
    for (const node of [...trip, 0]) {
      const a = map.p[prev], b = map.p[node];
      ctx.lineTo(px(b.x), px(a.y));
      ctx.lineTo(px(b.x), px(b.y));
      prev = node;
    }
    ctx.stroke();
  }
  ctx.restore();
}
function drawMyTrail() {
  if (pathLog.length < 2) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,122,69,0.95)'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(pathLog[0].x), px(pathLog[0].y));
  for (let i = 1; i < pathLog.length; i++) ctx.lineTo(px(pathLog[i].x), px(pathLog[i].y));
  ctx.stroke();
  ctx.restore();
}
function drawFX(now) {
  for (const b of flyingBoxes) {
    if (b.t === undefined) continue;
    const tt = b.t;
    const x = b.x1 + (b.x2 - b.x1) * tt;
    const y = b.y1 + (b.y2 - b.y1) * tt - Math.sin(tt * Math.PI) * 90;
    circle(x, y + 6, 18, '#00000044');
    rrect(x - 20, y - 16, 40, 32, 8, '#ffe59c', '#b45309', 3);
    text('🍗', x, y + 1, 22, '#000');
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    if (p.emoji) text(p.emoji, p.x, p.y, 26, '#fff');
    else circle(p.x, p.y, p.r * p.life, p.color);
  }
  ctx.globalAlpha = 1;
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.7));
    ctx.font = `900 ${f.big ? 30 : 21}px system-ui, "Apple SD Gothic Neo", sans-serif`;
    const w = Math.max(120, ctx.measureText(f.str).width + 34);
    const px0 = Math.max(6, Math.min(SIZE - w - 6, f.x - w / 2));
    const h = f.big ? 46 : 34;
    rrect(px0, f.y - h / 2, w, h, 12, '#101a3aee', f.color, 3);
    text(f.str, px0 + w / 2, f.y, f.big ? 26 : 19, f.color);
    ctx.globalAlpha = 1;
  }
}
function drawSpeedLines(t, gold) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const e = i % 4;
    const u = (i * 0.618033 + t * (1.1 + (i % 5) * 0.25)) % 1;
    const inset = 14 + ((i * 37) % 26);
    const len = 70 + ((i * 53) % 90);
    const alpha = 0.2 + 0.5 * (0.5 + 0.5 * Math.sin(t * 11 + i * 1.7));
    ctx.strokeStyle = gold ? `rgba(255,224,100,${alpha.toFixed(3)})` : `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    if (e === 0) { const x = u * (SIZE + 200) - 100; ctx.moveTo(x, inset); ctx.lineTo(x + len, inset); }
    else if (e === 2) { const x = u * (SIZE + 200) - 100; ctx.moveTo(x + len, SIZE - inset); ctx.lineTo(x, SIZE - inset); }
    else if (e === 1) { const y = u * (SIZE + 200) - 100; ctx.moveTo(SIZE - inset, y + len); ctx.lineTo(SIZE - inset, y); }
    else { const y = u * (SIZE + 200) - 100; ctx.moveTo(inset, y); ctx.lineTo(inset, y + len); }
    ctx.stroke();
  }
  ctx.restore();
}
function drawFeverBorder(t) {
  const a = 0.55 + 0.35 * Math.sin(t * 10);
  ctx.save();
  ctx.strokeStyle = `rgba(255,214,80,${a.toFixed(3)})`;
  ctx.lineWidth = 20; ctx.strokeRect(10, 10, SIZE - 20, SIZE - 20);
  ctx.strokeStyle = `rgba(255,255,255,${(a * 0.5).toFixed(3)})`;
  ctx.lineWidth = 5; ctx.strokeRect(22, 22, SIZE - 44, SIZE - 44);
  ctx.restore();
}
function drawDangerVignette() {
  const pulse = calm.matches ? 0.4 : heartPulse;
  const g = ctx.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.28, SIZE / 2, SIZE / 2, SIZE * 0.72);
  g.addColorStop(0, 'rgba(255,0,60,0)');
  g.addColorStop(0.62, `rgba(255,0,60,${(0.05 + 0.16 * pulse).toFixed(3)})`);
  g.addColorStop(1, `rgba(170,0,34,${(0.32 + 0.42 * pulse).toFixed(3)})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = `rgba(255,50,90,${(0.35 + 0.55 * pulse).toFixed(3)})`;
  ctx.lineWidth = 14; ctx.strokeRect(7, 7, SIZE - 14, SIZE - 14);
  // 마지막 5초: 거대 카운트다운 숫자
  if (timeLeft <= 5.05 && timeLeft > 0) {
    const num = Math.ceil(timeLeft);
    const fr = timeLeft - Math.floor(timeLeft);
    const sc = 1 + 0.35 * fr * fr;
    ctx.save();
    ctx.translate(SIZE / 2, 158);
    ctx.scale(sc, sc);
    ctx.globalAlpha = 0.45 + 0.5 * fr;
    ctx.font = '900 150px system-ui, "Apple SD Gothic Neo", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 18; ctx.strokeStyle = '#2b0008'; ctx.strokeText(String(num), 0, 0);
    ctx.fillStyle = '#ff4d6d'; ctx.fillText(String(num), 0, 0);
    ctx.restore();
  }
}

function draw(now) {
  if (!map) return;
  const clock = now || performance.now(), t = clock / 1000;

  town();
  cars(t);
  signals.forEach(s => drawSignal(s, t));
  if (work) drawWork(t);

  // 결과 화면: 내 주행 괘적 & 최적 경로 (내 집 기준 / 전체 기준 토글)
  if (state === 'over' && lastResult) {
    if ($('showOpt').checked) { drawMyTrail(); drawOptimal(lastResult.opt, '#2dd4bf', [18, 13], 8); }
    if ($('showOptAll').checked) drawOptimal(lastResult.optAll, '#c084fc', [5, 9], 6);
  }
  if (state === 'playing' && !cut && !drive) drawQueuePath();

  for (let i = 1; i <= n; i++) drawHouse(i, t, now, clock);
  drawShop(t, now);
  drawSmoke(t);
  drawRival(t, now);
  drawPlayer(t, now);
  drawFX(now);

  if (state === 'playing' && !cut && !drive) {
    if (feverActive()) drawFeverBorder(t);
    if (gameTime < boostUntil || gameTime < turboUntil || gameTime < player.miniUntil || feverActive()) {
      drawSpeedLines(t, feverActive() || gameTime < boostUntil || gameTime < turboUntil);
    }
    if (danger) drawDangerVignette();
  }
  if (flash > 0) {
    ctx.fillStyle = `rgba(${flashColor},${(flash * 0.55).toFixed(3)})`;
    ctx.fillRect(0, 0, SIZE, SIZE);
  }
  if (toast.until > clock) {
    ctx.font = '900 30px system-ui, "Apple SD Gothic Neo", sans-serif';
    const tw = Math.max(300, ctx.measureText(toast.text).width + 70);
    rrect(SIZE / 2 - tw / 2, SIZE - 104, tw, 64, 16, '#101a3af0', '#ffd36b', 3);
    text(toast.text, SIZE / 2, SIZE - 71, 30, '#ffd36b');
  }
  wrap.classList.toggle('fever', state === 'playing' && !cut && !drive && feverActive());
}

/* ── 20. HUD & UI 갱신 ──────────────────────────────────────── */
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHUD() {
  if (!player) return;
  setText('timeVal', Math.max(0, timeLeft).toFixed(1));
  const tp = $('timerPill');
  tp.classList.toggle('danger', state === 'playing' && timeLeft <= 10);
  tp.classList.toggle('critical', state === 'playing' && timeLeft <= 5);
  setText('myScore', String(score));
  setText('rivalScore', String(rivalScore));
  setText('bagVal', `${player.load}/${cap}`);
  $('bagPill').classList.toggle('warn', state === 'playing' && player.load === 0);
  setText('comboVal', combo >= 3 ? `피버 x${combo}` : `${combo}/3`);
  $('comboPill').classList.toggle('fever', combo >= 3);
  $('cbarFill').style.width = Math.min(100, (combo / 3) * 100) + '%';
  // 급행 임박 표시
  let showExp = false, expTxt = '';
  if (state === 'playing') {
    let minRem = Infinity;
    for (const id of expressIds) {
      const o = orders[id];
      if (o.expState === 'live') { const rem = o.deadline - gameTime; if (rem > 0) { showExp = true; minRem = Math.min(minRem, rem); } }
    }
    if (showExp) expTxt = `${minRem.toFixed(1)}초`;
  } else if (state === 'ready' && expressIds.length) {
    showExp = true; expTxt = `${expressIds.length}건`;
  }
  $('expPill').hidden = !showExp;
  if (showExp) setText('expVal', expTxt);
  // 공정 경고 HUD 배지
  let wTxt = '', wLv = 0;
  if (state === 'playing' && mode === 'battle') {
    const nowMs = performance.now();
    for (const k in rivalWarn) {
      const w = rivalWarn[k];
      if (w.until > nowMs) { wTxt = `${w.level === 2 ? '⚠️⚠️' : '⚠️'} ${letter(+k)}집`; wLv = Math.max(wLv, w.level); }
    }
  }
  const wp = $('warnPill');
  wp.hidden = !wTxt;
  if (wTxt) { setText('warnVal', wTxt); wp.classList.toggle('lv2', wLv === 2); }
  $('reloadBtn').disabled = state !== 'playing';
}

function renderStageStrip() {
  const strip = $('stageStrip');
  if (strip.children.length !== MAPS.length) {
    strip.innerHTML = '';
    MAPS.forEach((m, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.i = i;
      b.innerHTML = `<b>${i + 1}</b><i class="crown">👑</i>`;
      b.setAttribute('aria-label', `스테이지 ${i + 1} ${m.name}`);
      b.addEventListener('click', () => { sfxSelect(1); setupStage(i); });
      strip.appendChild(b);
    });
  }
  [...strip.children].forEach((b, i) => {
    const rec = records[i];
    const t = rivalTier(i);
    b.classList.toggle('cur', i === cur);
    b.classList.toggle('won', !!(rec && rec.won));
    b.classList.toggle('t0', t === 0); b.classList.toggle('t1', t === 1); b.classList.toggle('t2', t === 2);
    b.title = `${i + 1}. ${MAPS[i].name} · ${MAPS[i].n}집 · ${RIVALS[t].icon} ${RIVALS[t].name}${rec && rec.won ? ' · 👑 클리어' : ''}`;
  });
}
function updateStageUI() {
  $('stageNo').textContent = `스테이지 ${cur + 1}`;
  $('stageName').textContent = map.name;
  const T = RIVALS[tier];
  const boostTxt = boostActive() ? `+${BOOST_SEC}` : '';
  $('stageMeta').textContent = mode === 'battle'
    ? `${T.icon} ${T.name} · 주문 ${n}집 · ⏱ ${timeLimit}초${boostTxt} · 🍗 보온통 ${cap}개 · ⚡ 급행 ${expressIds.length}건 · 🏢 아파트 ${aptIds.size}동`
    : `🧘 혼자 연습 · 주문 ${n}집 · ⏱ ${timeLimit}초${boostTxt} · 🍗 보온통 ${cap}개 · 🏢 아파트 ${aptIds.size}동`;
  const rec = records[cur];
  $('stageBest').textContent = rec
    ? `최고 ${rec.best}점 · ${rec.won ? '👑 클리어' : '미클리어'} · 누적 팁 ${(rec.tip || 0).toLocaleString()}원`
    : '최고 기록: 아직 없음';
  $('total').textContent = `누적 팁 ${totalTips.toLocaleString()}원 · 👑 ${MAPS.filter((_, i) => records[i] && records[i].won).length}/${MAPS.length}`;
  $('startSub').textContent = mode === 'battle'
    ? `⏱ ${timeLimit + (boostActive() ? BOOST_SEC : 0)}초 · ${T.icon} ${T.name}와 ${n}집 쟁탈전!`
    : `⏱ ${timeLimit + (boostActive() ? BOOST_SEC : 0)}초 · 혼자서 ${n}집 모두 배달!`;
  $('startBtn').textContent = mode === 'battle' ? '🚀 대전 시작!' : '🚀 연습 시작!';
  $('modeBattle').classList.toggle('on', mode === 'battle');
  $('modeSolo').classList.toggle('on', mode === 'solo');
  $('modeBattle').setAttribute('aria-pressed', mode === 'battle');
  $('modeSolo').setAttribute('aria-pressed', mode === 'solo');
  document.body.classList.toggle('solo', mode === 'solo');
  $('miniOn').checked = miniOn;
  showMute();
  renderGrowth();
}
function showMute() {
  $('mute').textContent = muted ? '🔇 음소거' : '🔊 소리 켬';
  $('mute').setAttribute('aria-pressed', muted);
}
function setMode(m) {
  if (mode === m) return;
  mode = m;
  save();
  setupStage(cur);
  sfxSelect(1);
}

/* ── 20-b. 성장 UI (스킨·칭호·시작 부스트) & 상점 모달 ─────── */
function buildSwatches() {
  const box = $('skinSwatches');
  if (box.children.length) return;
  for (const k of SKINS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'swatch'; b.dataset.skin = k.id;
    b.style.background = k.color;
    b.setAttribute('aria-label', `스쿠터 스킨 ${k.name}`);
    b.addEventListener('click', () => equipSkin(k.id));
    box.appendChild(b);
  }
}
function equipSkin(id) {
  const k = skinOf(id);
  if (!skinUnlocked(id)) { fxToast(`🔒 누적 팁 ${k.need.toLocaleString()}원이면 해금!`); sfxUndo(); return; }
  if (skinId === id) return;
  skinId = id; save(); sfxSelect(2);
  renderGrowth(); if (!$('shopModal').hidden) renderShop();
  draw(performance.now());
  fxToast(`🛵 ${k.name} 스쿠터 장착!`);
}
function toggleBoost() {
  if (!boostUnlocked()) { fxToast(`🔒 누적 팁 ${BOOST_NEED.toLocaleString()}원이면 해금!`); sfxUndo(); return; }
  boostEquip = !boostEquip; save(); sfxSelect(1);
  renderGrowth(); if (!$('shopModal').hidden) renderShop();
  updateStageUI();
  fxToast(boostEquip ? `🚀 시작 부스트 +${BOOST_SEC}초 켬!` : '🚀 시작 부스트 끔');
}
function renderGrowth() {
  if (!player) return;
  buildSwatches();
  const t = titleOf(totalTips);
  $('gTitle').textContent = `${t.icon} ${t.name}`;
  [...$('skinSwatches').children].forEach(b => {
    const k = skinOf(b.dataset.skin);
    b.classList.toggle('on', k.id === skinId);
    b.classList.toggle('locked', !skinUnlocked(k.id));
    b.title = skinUnlocked(k.id) ? `스쿠터 스킨: ${k.name}` : `${k.name} — 누적 팁 ${k.need.toLocaleString()}원 필요`;
  });
  const bt = $('gBoostToggle');
  if (!boostUnlocked()) { bt.textContent = `🔒 잠김 (${BOOST_NEED.toLocaleString()}원)`; bt.disabled = true; bt.classList.remove('on'); bt.setAttribute('aria-pressed', 'false'); }
  else { bt.disabled = false; bt.textContent = boostEquip ? `🚀 켜짐 +${BOOST_SEC}초` : '꺼둠 (탭해서 켜기)'; bt.classList.toggle('on', boostEquip); bt.setAttribute('aria-pressed', String(boostEquip)); }
}
function renderShop() {
  $('shopTips').textContent = totalTips.toLocaleString() + '원';
  const sk = $('shopSkins'); sk.innerHTML = '';
  for (const k of SKINS) {
    const unlocked = skinUnlocked(k.id), on = k.id === skinId;
    const card = document.createElement('div');
    card.className = 'skin-card' + (on ? ' on' : '') + (unlocked ? '' : ' locked');
    card.dataset.skin = k.id;
    const cv = document.createElement('canvas'); cv.width = 68; cv.height = 68;
    card.appendChild(cv);
    if (ready(IMG.bike)) {
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = true;
      g.drawImage(getSkinSprite(k.id), 4, 6, 60, 56);
    }
    const nm = document.createElement('strong'); nm.textContent = `🛵 ${k.name}`; card.appendChild(nm);
    const pr = document.createElement('small');
    pr.textContent = unlocked ? (on ? '지금 장착 중!' : '해금 완료 — 눌러서 장착') : `🔒 누적 팁 ${k.need.toLocaleString()}원 필요`;
    card.appendChild(pr);
    const btn = document.createElement('button'); btn.type = 'button';
    if (!unlocked) { btn.textContent = '잠김'; btn.disabled = true; }
    else if (on) { btn.textContent = '장착 중'; btn.className = 'equip'; btn.disabled = true; }
    else { btn.textContent = '장착'; btn.className = 'equip'; btn.addEventListener('click', () => equipSkin(k.id)); }
    card.appendChild(btn);
    sk.appendChild(card);
  }
  const ts = $('shopTitles'); ts.innerHTML = '';
  const curT = titleOf(totalTips);
  for (const t of TITLES) {
    const got = totalTips >= t.need, isCur = t === curT;
    const row = document.createElement('div');
    row.className = 'title-row' + (got ? ' got' : '') + (isCur ? ' cur' : '');
    row.innerHTML = `<span>${t.icon}</span><span class="t-name">${t.name}</span><span class="t-state">${isCur ? '👑 현재 칭호' : got ? '해금 완료' : `🔒 ${t.need.toLocaleString()}원`}</span>`;
    ts.appendChild(row);
  }
  const sb = $('shopBoost'); sb.innerHTML = '';
  const bu = boostUnlocked();
  sb.innerHTML = `<span style="flex:1">🚀 <b>시작 부스트 +${BOOST_SEC}초</b> — 게임 시작 시 타이머 +${BOOST_SEC}초<br><small style="color:#b9c6ee">${bu ? (boostEquip ? '지금 켜져 있어요' : '해금 완료 — 꺼둔 상태') : `🔒 누적 팁 ${BOOST_NEED.toLocaleString()}원이면 해금 (보온통 +1은 없음!)`}</small></span>`;
  const bb = document.createElement('button'); bb.type = 'button';
  if (!bu) { bb.textContent = '🔒 잠김'; bb.disabled = true; }
  else { bb.textContent = boostEquip ? '🔥 켜짐 (눌러서 끄기)' : '켜기'; bb.className = boostEquip ? 'on' : ''; bb.addEventListener('click', () => toggleBoost()); }
  sb.appendChild(bb);
}
function openShop() { renderShop(); $('shopModal').hidden = false; sfxSelect(2); }
function closeShop() { $('shopModal').hidden = true; }

/* ── 21. 메인 루프 ──────────────────────────────────────────── */
let lastFrame = 0;
function frame(now) {
  const dtRaw = lastFrame ? (now - lastFrame) / 1000 : 0;
  lastFrame = now;
  const dt = Math.min(0.05, Math.max(0, dtRaw));
  if (state === 'playing') {
    if (cut) {
      if (now >= cut.end) finishCut(now);
    } else if (drive) {
      if (drive.kind === 'drive') stepDrive(dt, now);
      else if (drive.kind === 'fry') stepFry(dt, now);
      else if (drive.kind === 'elev') stepElev(dt, now);
    } else if (now >= hitstopUntil) {
      step(dt, now);
    }
  } else if (state === 'ready') {
    stepDemo(dt, now);
  }
  const frozen = !!cut || !!drive || (state === 'playing' && now < hitstopUntil);
  if (!frozen) updateFX(dt, now);
  updateHUD();
  draw(now);
  if (cut) drawCut(now);
  if (drive) {
    if (drive.kind === 'drive') drawDrive(now);
    else if (drive.kind === 'fry') drawFry(now);
    else if (drive.kind === 'elev') drawElev(now);
  }
  requestAnimationFrame(frame);
}

/* ── 22. 입력 이벤트 ────────────────────────────────────────── */
canvas.addEventListener('click', e => {
  if (cut) { finishCut(performance.now()); return; }
  if (state !== 'playing' || drive) return;
  const rect = canvas.getBoundingClientRect();
  const k = SIZE / rect.width;
  const x = (e.clientX - rect.left) * k, y = (e.clientY - rect.top) * k;
  const hitR = Math.max(82, SIZE * 0.085);
  let near = -1, min = hitR;
  for (let i = 0; i <= n; i++) {
    const dx = x - px(map.p[i].x), dy = y - px(map.p[i].y);
    const d = Math.hypot(dx, dy);
    if (d < min) { min = d; near = i; }
  }
  if (near >= 0) tapNode(near);
});
$('cutscene').addEventListener('click', () => finishCutEarly());

// 질주 미니게임 터치/마우스 조작 (캔버스 좌·우 절반 탭 + 큰 버튼)
$('driveCanvas').addEventListener('pointerdown', e => {
  if (!drive) return;
  const rect = driveCv.getBoundingClientRect();
  const x = e.clientX - rect.left;
  driveMove(x < rect.width / 2 ? -1 : 1);
});
$('driveLeft').addEventListener('click', e => { e.preventDefault(); driveMove(-1); });
$('driveRight').addEventListener('click', e => { e.preventDefault(); driveMove(1); });
// 미니게임 공통: 치킨 튀기기 버튼/캔버스 탭, 엘리베이터 버튼은 DOM 생성
$('fryBtn').addEventListener('click', e => { e.preventDefault(); if (drive && drive.kind === 'fry') fryPress(performance.now()); });
$('fryCanvas').addEventListener('pointerdown', e => { e.preventDefault(); if (drive && drive.kind === 'fry') fryPress(performance.now()); });

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && !$('shopModal').hidden) { closeShop(); return; }
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (drive) {
    if (drive.kind === 'fry') {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) fryPress(performance.now()); }
      return;
    }
    if (drive.kind === 'elev') {
      if (/^(Digit|Numpad)[1-4]$/.test(e.code)) { e.preventDefault(); if (!e.repeat) elevPress(+e.code.slice(-1) - 1, performance.now()); }
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); if (!e.repeat) driveMove(-1); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); if (!e.repeat) driveMove(1); }
    return;
  }
  if (cut) {
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) finishCut(performance.now()); }
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    if (state === 'ready') startGame();
    else if (state === 'playing') tapNode(0);
    return;
  }
  if (e.code === 'Enter' && state === 'ready') { e.preventDefault(); startGame(); return; }
  if (/^Key[A-L]$/.test(e.code) && state === 'playing') tapNode(e.code.charCodeAt(3) - 64);
});

$('startBtn').onclick = startGame;
$('reloadBtn').onclick = () => tapNode(0);
$('resetStage').onclick = () => { sfxUndo(); setupStage(cur); };
$('retry').onclick = () => { sfxSelect(1); setupStage(cur); startGame(); };
$('nextStage').onclick = () => { sfxSelect(2); setupStage((cur + 1) % MAPS.length); };
$('showOpt').onchange = () => draw(performance.now());
$('showOptAll').onchange = () => draw(performance.now());
$('shopBtn').onclick = openShop;
$('openShop').onclick = openShop;
$('shopClose').onclick = closeShop;
$('shopModal').addEventListener('click', e => { if (e.target === $('shopModal')) closeShop(); });
$('gBoostToggle').onclick = toggleBoost;
$('modeBattle').onclick = () => setMode('battle');
$('modeSolo').onclick = () => setMode('solo');
$('miniOn').onchange = e => { miniOn = e.target.checked; save(); fxToast(miniOn ? '🕹 질주 미니게임 켬!' : '질주 미니게임 끔'); };
$('mute').onclick = () => { muted = !muted; save(); showMute(); sfxSelect(1); };
window.addEventListener('resize', () => draw(performance.now()));

/* ── 23. 테스트/검수용 디버그 훅 ────────────────────────────── */
window.__cd = {
  get state() { return state; },
  get cut() { return cut ? { type: cut.type, dur: cut.end - cut.start, mode: cut.mode } : null; },
  get drive() {
    if (!drive) return null;
    if (drive.kind === 'drive') return { kind: 'drive', t: drive.t, lane: drive.lane, hits: drive.hits, coins: drive.coins, golds: drive.golds, obs: drive.obs.length };
    if (drive.kind === 'fry') return { kind: 'fry', phase: drive.phase, hit1: drive.hit1, hit2: drive.hit2, result: drive.result, pos: +fryPos(drive, performance.now()).toFixed(3) };
    return { kind: 'elev', idx: drive.idx, targets: drive.targets.slice(), opts: drive.opts.slice(), wrong: drive.wrong, doneAt: drive.doneAt };
  },
  snapshot() {
    return {
      state, mode, cur, n, cap, timeLimit, timeLeft: +timeLeft.toFixed(2), gameTime: +gameTime.toFixed(2),
      score, rivalScore, combo, maxCombo, load: player.load, queue: queue.slice(), target: player.target,
      px: player.x, py: player.y, rx: rival.x, ry: rival.y, rtarget: rival.target,
      rivalStyle: rival.style, rivalName: RIVALS[tier].name, rivalSpeedMult: +rivalPersonMult().toFixed(3),
      tier: RIVALS[tier].id,
      aptIds: [...aptIds], aptDong: { ...aptDong },
      deliveredBy: deliveredBy.slice(),
      express: expressIds.map(id => ({ id, state: orders[id].expState, deadline: +orders[id].deadline.toFixed(2) })),
      cut: cut ? { type: cut.type, dur: cut.end - cut.start, mode: cut.mode } : null,
      drive: drive ? {
        kind: drive.kind,
        t: drive.kind === 'drive' ? +drive.t.toFixed(2) : undefined,
        lane: drive.kind === 'drive' ? drive.lane : undefined,
        laneF: drive.kind === 'drive' ? +drive.laneF.toFixed(2) : undefined,
        hits: drive.kind === 'drive' ? drive.hits : undefined,
        coins: drive.kind === 'drive' ? drive.coins : undefined,
        golds: drive.kind === 'drive' ? drive.golds : undefined,
        obs: drive.kind === 'drive' ? drive.obs.map(o => ({ l: o.lane, y: Math.round(o.y), k: o.kind, item: !!o.item })) : undefined,
        phase: drive.kind === 'fry' ? drive.phase : undefined,
        pos: drive.kind === 'fry' ? +fryPos(drive, performance.now()).toFixed(3) : undefined,
        result: drive.kind === 'fry' ? drive.result : undefined,
        idx: drive.kind === 'elev' ? drive.idx : undefined,
        targets: drive.kind === 'elev' ? drive.targets.slice() : undefined,
        opts: drive.kind === 'elev' ? drive.opts.slice() : undefined
      } : null,
      result: lastResult ? {
        verdict: lastResult.verdict, my: score, rv: rivalScore, opt: lastResult.optDistU, myDist: lastResult.myDistU,
        greedyDist: lastResult.greedyDistU, optAll: lastResult.optAll ? lastResult.optAll.dist : null, won: lastResult.won
      } : null,
      myDeliveries, rivalDeliveries, sessionTip, totalTips,
      driveCount: miniCount.drive, miniCount: { ...miniCount },
      danger, heartPulse: +heartPulse.toFixed(3),
      warning: Object.keys(rivalWarn).map(k => ({ house: +k, level: rivalWarn[k].level })),
      warnShown: Object.keys(warnShown).map(k => ({ house: +k, level: warnShown[k].level })),
      warnLog: warnLog.map(w => ({ ...w })), cutLog: cutLog.map(c => ({ ...c })), miniLog: miniLog.map(m => ({ ...m })),
      boost: gameTime < boostUntil, turbo: gameTime < turboUntil,
      slow: gameTime < player.slowUntil, fever: feverActive(),
      miniOn, skin: skinId, boostEquip: boostActive(),
      tilt: +(player.tiltF || 0).toFixed(2), smoke: smoke.length,
      optDist: getOptimal().dist, optTrips: getOptimal().trips
    };
  },
  tap(i) { tapNode(i); },
  nodePoint(i) {
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (px(map.p[i].x) / SIZE) * r.width, y: r.top + (px(map.p[i].y) / SIZE) * r.height };
  },
  start() { startGame(); },
  setup(i) { setupStage(i); },
  setMode(m) { setMode(m); },
  opt() { return getOptimal(); },
  greedy(ids) { return greedyDistance(ids || Array.from({ length: n }, (_, i) => i + 1)); },
  optFor(ids) { return solveOptimal(ids); },
  skipCut() { finishCutEarly(); },
  forceTime(t) { timeLeft = t; },
  debugCut(type, opts, freezeP) {
    if (type === 'pickup') startCut('pickup', performance.now(), Object.assign({ kind: 'get', count: cap, stamp: `GET! x${cap}`, caption: '🍗 치킨 수령! 보온통 ×3 가득!', fast: false }, opts || {}));
    else if (type === 'steal') startCut('steal', performance.now(), Object.assign({ node: 1, myEta: 0.8, close: true, stamp: 'TAKEN!', stampColor: '#ff6b81', caption: '😱 0.8초 차로 라이벌에게 뺏겼다…!', special: true }, opts || {}));
    else startCut('deliver', performance.now(), Object.assign({ node: 1, expOk: false, closeCall: false, contested: false, rivalEta: 3, msg: '식기 전에 딱 왔어요!', stamp: 'DELIVERED!', stampColor: '#7CFFB2', caption: '🔔 딩동~ A집 배달 완료!', fast: false }, opts || {}));
    afterCut = null;
    if (freezeP != null) { cut.freezeP = freezeP; cut.end = performance.now() + 1e6; }
    drawCut(performance.now());
  },
  move(dir) { driveMove(dir); },
  fryPress() { fryPress(performance.now()); },
  elevPress(i) { elevPress(i, performance.now()); },
  debugDrive() { if (state === 'playing' && !cut && !drive) startDrive(queue[0] || 1, performance.now()); },
  debugFry() { if (state === 'playing' && !cut && !drive) startFry(performance.now()); },
  debugElev() { if (state === 'playing' && !cut && !drive && canStartMini('elev')) startElev(queue[0] > 0 ? queue[0] : 1, performance.now()); },
  skipDrive() { if (!drive) return; if (drive.kind === 'drive') finishDrive(performance.now()); else if (drive.kind === 'fry') finishFry(performance.now()); else finishElev(performance.now(), !!drive.doneAt); },
  openShop, closeShop, equipSkin, toggleBoost,
  setTips(v) { totalTips = v; save(); renderGrowth(); updateStageUI(); if (!$('shopModal').hidden) renderShop(); },
  rivalWarnState() { return { rivalWarn: JSON.parse(JSON.stringify(rivalWarn)), warnShown: JSON.parse(JSON.stringify(warnShown)) }; },
  fxState() { return { flyingBoxes: flyingBoxes.map(b => ({ t: b.t, start: b.start, dur: b.dur })), floaters: floaters.length, particles: particles.length, bubbles: Object.keys(bubbles).length, smoke: smoke.length }; },
  assets() {
    const o = {};
    for (const [k, v] of Object.entries(IMG)) o['img_' + k] = v.complete ? v.naturalWidth + 'x' + v.naturalHeight : 0;
    for (const [k, v] of Object.entries(PIMG)) {
      if (Array.isArray(v)) v.forEach((im, i) => { o['pimg_' + k + i] = im.complete ? im.naturalWidth + 'x' + im.naturalHeight : 0; });
      else o['pimg_' + k] = v.complete ? v.naturalWidth + 'x' + v.naturalHeight : 0;
    }
    for (const [k, v] of Object.entries(SPT)) o['spt_' + k] = v.complete ? v.naturalWidth + 'x' + v.naturalHeight : 0;
    return o;
  }
};

/* ── 24. 초기화 ─────────────────────────────────────────────── */
setupStage(cur);
requestAnimationFrame(frame);
