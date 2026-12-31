'use strict';
/* ═══════════════════════════════════════════════════════════════
   치킨 배달 대작전 v8 — 16비트 픽셀 아케이드
   · 16비트 픽셀아트 통합(월드 27종 + 이펙트·UI·미니게임 42종 + v7 유지 9종 = 78장)
   · 극도의 재미 TOP 7: 치킨 온도 · 니어미스 부스트 · 욕심 적재 · 콤보 저금
     · 3지선다 강화 카드 12종 · AI 점장 고스트 · 막판 20초 VIP 러시
   · 라이벌 특수 패턴(순둥이 코인 · 사냥꾼 경고선 돌진 · 견제왕 기름통) & 피버(5콤보 8초)
   · 미니게임 3종 v8 에셋 완전 교체(질주 30초 · 튀기기 · 엘리베이터)
   · Web Audio 합성 효과음 + 8마디 칩튠 BGM(피버 1.2배속)
   · 별 판정 = 경로 거리 비율(Held-Karp/CVRP) · 아케이드 점수와 분리
   · 서버 0 · 외부 API/CDN 0 · 개인정보 0 · localStorage chickenDelivery.v8 (v7 읽기 호환)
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

const SIZE = 448, CELL = 44.8, PAD = 22.4, CELL_M = 100;   // 내부 448×448 · 10×10 격자
const gx = v => PAD + CELL * v;
const KEY = 'chickenDelivery.v8';
const LEGACY_KEY = 'chickenDelivery.v7';    // v7 기록 호환 읽기 전용 (v7 키는 쓰지 않음)
const LEGACY2_KEY = 'chickenDelivery.v6';   // v6 기록도 읽기만
const PLAYER_SPEED = 2.85;                  // 격자 칸 / 초
const MAXQ = 6;
const THEMES = ['residential', 'market', 'campus', 'downtown', 'riverside'];
const CUSTOMERS = ['student', 'worker', 'grandma', 'gamer', 'family', 'vip'];
const CUSTOMER_NAME = { student: '학생', worker: '직장인', grandma: '할머니', gamer: '게이머', family: '가족', vip: 'VIP' };
const pt = s => ({ x: +s[0], y: +s[1] });
const MAPS = DATA.map(([name, text]) => { const p = text.split(' ').map(pt); return { name, p, n: p.length - 1 }; });

/* 라이벌 성격 3종 — 스테이지 구간으로 결정 (1~6 / 7~13 / 14~20) */
const RIVALS = [
  { id: 'soft',   icon: '🐣', name: '순둥이',     style: 'soft',   speed: 2.50, pause: 0.40, color: '#38bdf8', desc: '길 잃고 코인 흘림' },
  { id: 'hunter', icon: '⚡', name: '급행 사냥꾼', style: 'hunter', speed: 2.85, pause: 0.25, color: '#c084fc', desc: '1초 경고선 후 돌진' },
  { id: 'block',  icon: '👑', name: '견제왕',     style: 'block',  speed: 3.15, pause: 0.10, color: '#fb7185', desc: '기름통 투척' }
];
const rivalTier = idx => (idx < 6 ? 0 : idx < 13 ? 1 : 2);
const HUNTER_EXP_MULT = 1.15;
const HUNTER_DASH_MULT = 1.85;
const BLOCK_CHASE_MULT = 1.18;
const KING_AHEAD = 2;

/* 성장 요소 — 누적 팁(totalTips) 해금. 보온통 +1은 CVRP 설계 보호를 위해 제외 */
const SKINS = [
  { id: 'red',    name: '빨강', need: 0,    color: '#e63946' },
  { id: 'yellow', name: '노랑', need: 800,  color: '#ffd166' },
  { id: 'teal',   name: '청록', need: 2500, color: '#2dd4bf' },
  { id: 'neon',   name: '네온', need: 5000, color: '#e879f9' }
];
const TITLES = [
  { name: '배달 새싹',   icon: '🌱', need: 0 },
  { name: '골목 대장',   icon: '🛵', need: 1500 },
  { name: '번개 라이더', icon: '⚡', need: 4000 },
  { name: '치킨왕',      icon: '👑', need: 8000 },
  { name: '배달의 신',   icon: '🌟', need: 15000 }
];
const BOOST_NEED = 3000, BOOST_SEC = 1;
const APT_NAMES = [101, 203, 305, 408];

/* 3지선다 강화 카드 12종 */
const CARDS = [
  { id: 'thermal',   icon: '🍗', name: '보온 가방',  desc: '온도가 25% 더 천천히 식어요' },
  { id: 'bigbag',    icon: '🎒', name: '큰 가방',    desc: '보온통 용량 +1 (비교 최적도 다시 계산)' },
  { id: 'nerves',    icon: '⚡', name: '아슬 본능',  desc: '니어미스 부스트 충전 2배' },
  { id: 'helmet',    icon: '🪖', name: '헬멧',       desc: '충돌 1회 방어 (스테이지마다 1회)' },
  { id: 'fever3',    icon: '🔥', name: '불타는 손',  desc: '피버 지속 +3초 (8→11초)' },
  { id: 'golden',    icon: '👁',  name: '황금 눈',   desc: '튀김 황금 구간 70~92%' },
  { id: 'turbo',     icon: '🚀', name: '터보',       desc: '부스트 지속 시간 +30%' },
  { id: 'magnet',    icon: '🧲', name: '코인 자석',  desc: '질주 코인을 자동으로 끌어당겨요' },
  { id: 'regular',   icon: '⭐', name: '단골',       desc: '모든 팁 +20%' },
  { id: 'insurance', icon: '🛡', name: '콤보 보험',  desc: '충돌 콤보 손실 50% → 25%' },
  { id: 'legs',      icon: '🦵', name: '튼튼한 다리', desc: '계단 연타 4회 → 3회' },
  { id: 'nav',       icon: '🧭', name: '내비',       desc: 'VIP 러시 5초 연장 (20→25초)' }
];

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
const dashCv = $('dashCanvas'), dctx = dashCv.getContext('2d');
const fryCv = $('fryCanvas'), fctx = fryCv.getContext('2d');
const elevCv = $('elevCanvas'), ectx = elevCv.getContext('2d');
const gHeat = $('gHeat'), gBoost = $('gBoost'), gBag = $('gBag');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const letter = i => String.fromCharCode(64 + i);

let cur = 0, map = null, n = 0, baseCap = 3, cap = 3, timeLimit = 45, bonusSec = 3, tier = 0;
let mode = 'battle';
let state = 'ready';                // 'ready' | 'playing' | 'over'
let miniOn = true, ghostOn = true;
let obstacles = [], expressIds = [], aptIds = new Set(), aptDong = {}, custOf = [];
let orders = [];                    // orders[i] = { express, expState, deadline, vip }
let deliveredBy = [], deliveredCount = 0;
let queue = [];
let player = null, rival = null;
let timeLeft = 0, gameTime = 0, score = 0, rivalScore = 0, combo = 0, maxCombo = 0, bankedCombo = 0;
let myDeliveries = 0, rivalDeliveries = 0, sessionTip = 0, totalTips = 0;
let heat = 100, heatWarned = false, boostGauge = 0, boostingUntil = 0, overpack = false, overpacks = 0;
let helmetReady = false;
let boostUntil = 0, boostMult = 1.55, turboUntil = 0, turboMult = 2.0;
let feverUntil = 0;
let hitstopUntil = 0, shakeUntil = 0, shakeAmp = 0;
let timeScaleUntil = 0, timeScaleVal = 1;
let flash = 0, flashColor = '255,255,255';
let lastLeader = null;
let cut = null, afterCut = null;
let mini = null;                    // { kind: 'dash'|'fry'|'elev', ... }
let miniCount = { dash: 0, fry: 0, elev: 0 };
let miniCooldownUntil = 0;
let lastResult = null;
let toast = { text: '', until: 0 };
let fxSprites = [], particles = [], floaters = [], bubbles = {}, trail = [], pathLog = [];
let enemyShots = [], coins = [], oilSpills = [];
let rivalWarn = {}, warnShown = {}, warnLog = [], cutLog = [], miniLog = [];
let rush = null;                    // { node, end, done, active }
let ghost = null;                   // { waypoints, x, y, pauseUntil, done, delivered, t }
let cards = [], cardsChapter = 0;
let ghostWin = {}, ghostRoutes = {};
let muted = false, records = {};
let skinId = 'red', boostEquip = false;
let nextHeartbeat = 0, nextTick = 0, nextLast5 = 0, danger = false, heartPulse = 0;
let refillsDone = 0;
let dashRoadKind = 'dry', dashSideKind = 'residential';

try {
  const savedV8 = JSON.parse(localStorage.getItem(KEY) || 'null');
  const savedV7 = savedV8 ? null : JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
  const savedV6 = (savedV8 || savedV7) ? null : JSON.parse(localStorage.getItem(LEGACY2_KEY) || 'null');
  const saved = savedV8 || savedV7 || savedV6 || {};
  records = saved.records || {};
  muted = !!saved.muted;
  totalTips = saved.totalTips || 0;
  if (saved.mode === 'solo' || saved.mode === 'battle') mode = saved.mode;
  if (typeof saved.stage === 'number') cur = Math.max(0, Math.min(MAPS.length - 1, saved.stage));
  if (typeof saved.miniOn === 'boolean') miniOn = saved.miniOn;
  if (savedV8) {
    if (SKINS.some(k => k.id === savedV8.skin)) skinId = savedV8.skin;
    boostEquip = !!savedV8.boost;
    if (Array.isArray(savedV8.cards)) cards = savedV8.cards.filter(id => CARDS.some(c => c.id === id));
    cardsChapter = typeof savedV8.cardsChapter === 'number' ? savedV8.cardsChapter : Math.floor(cur / 3);
    ghostWin = savedV8.ghostWin && typeof savedV8.ghostWin === 'object' ? savedV8.ghostWin : {};
    ghostRoutes = savedV8.ghostRoutes && typeof savedV8.ghostRoutes === 'object' ? savedV8.ghostRoutes : {};
    if (typeof savedV8.ghostOn === 'boolean') ghostOn = savedV8.ghostOn;
  } else if (savedV7 || savedV6) {
    boostEquip = totalTips >= BOOST_NEED;
  }
  if (totalTips < skinOf(skinId).need) skinId = 'red';
  if (totalTips < BOOST_NEED) boostEquip = false;
} catch (e) { /* 저장소 사용 불가 */ }

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      records, muted, totalTips, mode, stage: cur, miniOn, skin: skinId, boost: boostEquip,
      cards, cardsChapter, ghostOn, ghostWin, ghostRoutes
    }));
  } catch (e) { /* 무시 */ }
}
function hasCard(id) { return cards.indexOf(id) >= 0; }

/* ── 3. 효과음 (Web Audio 합성 0바이트) + 8마디 칩튠 BGM ─────── */
let audio = null, master = null, noiseBuf = null;
function ensureAudio() {
  if (audio) return audio;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    audio = new AC();
    master = audio.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(audio.destination);
  } catch (e) { audio = null; }
  return audio;
}
function tone(freq, delay, length, type = 'square', vol = 0.07, slideTo = null) {
  if (muted) return;
  const c = ensureAudio(); if (!c) return;
  try {
    if (c.state === 'suspended') c.resume();
    const t = c.currentTime + Math.max(0, delay);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + length + 0.03);
  } catch (e) { /* 무시 */ }
}
function noise(delay, length, vol = 0.06, f0 = 1000, f1 = null, type = 'bandpass') {
  if (muted) return;
  const c = ensureAudio(); if (!c) return;
  try {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime + Math.max(0, delay);
    const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + length);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + length + 0.03);
  } catch (e) { /* 무시 */ }
}
const vibrate = p => { try { if (navigator.vibrate && !muted) navigator.vibrate(p); } catch (e) {} };

const sfxBtn = () => { tone(660, 0, 0.05, 'square', 0.05); };
const sfxSelect = k => { tone(660 + Math.min(k, 6) * 40, 0, 0.05, 'square', 0.045); vibrate(8); };
const sfxUndo = () => { tone(360, 0, 0.06, 'square', 0.04, 240); };
const sfxPickup = () => { tone(523, 0, 0.06, 'square', 0.07); tone(784, 0.06, 0.07, 'square', 0.07); vibrate(10); };
const sfxDeliver = (comboN = 1) => {
  const sh = Math.pow(2, Math.min(12, Math.max(0, comboN - 1)) / 12);
  [784, 988, 1319].forEach((f, i) => tone(f * sh, i * 0.055, 0.1, 'triangle', 0.09));
  vibrate(18);
};
const sfxComboBreak = () => { tone(330, 0, 0.12, 'square', 0.06, 165); };
const sfxFever = () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.05, 0.14, 'sawtooth', 0.055)); vibrate([20, 30, 20, 30, 60]); };
const sfxNearMiss = () => { noise(0, 0.18, 0.09, 800, 3000, 'bandpass'); };
const sfxCrash = () => { tone(120, 0, 0.22, 'sine', 0.12, 40); noise(0, 0.14, 0.08, 900, 300, 'lowpass'); vibrate([60, 30, 60]); };
const sfxSpill = () => { for (let i = 0; i < 3; i++) noise(i * 0.07, 0.05, 0.07, 1400, 600, 'bandpass'); };
const sfxBoost = () => { tone(110, 0, 0.22, 'sawtooth', 0.08, 440); };
const sfxCoin = () => { tone(988, 0, 0.05, 'square', 0.06); tone(1319, 0.05, 0.08, 'square', 0.06); };
const sfxHeatWarn = () => { tone(440, 0, 0.12, 'sine', 0.1); tone(440, 0.18, 0.12, 'sine', 0.1); };
const sfxRivalWarn = () => { tone(880, 0, 0.07, 'square', 0.06); tone(880, 0.14, 0.07, 'square', 0.06); };
const sfxOilThrow = () => { tone(500, 0, 0.22, 'sine', 0.08, 150); };
const sfxRush = () => { [660, 880, 660, 880].forEach((f, i) => tone(f, i * 0.08, 0.09, 'square', 0.07)); };
const sfxLast5 = () => { tone(1000, 0, 0.05, 'square', 0.05); };
const sfxFryLoop = () => { noise(0, 0.12, 0.028, 5200, 7000, 'highpass'); };
const sfxGolden = () => { tone(1568, 0, 0.16, 'sine', 0.1); };
const sfxBurnt = () => { tone(110, 0, 0.2, 'sawtooth', 0.08, 90); };
const sfxFryUnder = () => { tone(784, 0, 0.08, 'triangle', 0.07); };
const sfxPack = () => { tone(392, 0, 0.08, 'triangle', 0.07); tone(587, 0.07, 0.1, 'triangle', 0.07); };
const sfxDoorClose = () => { noise(0, 0.16, 0.09, 260, 90, 'lowpass'); };
const sfxFloorPass = () => { tone(700, 0, 0.05, 'sine', 0.05); };
const sfxElevArrive = () => { tone(1319, 0, 0.1, 'sine', 0.1); tone(1047, 0.1, 0.14, 'sine', 0.09); };
const sfxElevPress = () => { tone(1320, 0, 0.05, 'square', 0.05); vibrate(8); };
const sfxElevWrong = () => { tone(180, 0, 0.1, 'square', 0.07); tone(150, 0.09, 0.12, 'square', 0.06); };
const sfxStairs = side => { noise(0, 0.08, 0.06, side ? 420 : 300, side ? 250 : 180, 'lowpass'); };
const sfxStar = n2 => { const b = 660 + n2 * 110; tone(b, 0, 0.09, 'triangle', 0.08); tone(b * 1.25, 0.08, 0.12, 'triangle', 0.08); };
const sfxCard = () => { tone(660, 0, 0.08, 'triangle', 0.08); tone(990, 0.08, 0.14, 'triangle', 0.08); };
const sfxAchieve = () => { [523, 659, 784].forEach((f, i) => tone(f, i * 0.07, 0.12, 'square', 0.06)); };
const sfxWin = () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, 'triangle', 0.11)); vibrate([25, 35, 25, 35, 80]); };
const sfxLose = () => { [392, 330, 262].forEach((f, i) => tone(f, i * 0.13, 0.3, 'triangle', 0.09)); };
const sfxAlert = () => { tone(1040, 0, 0.05, 'square', 0.04); tone(1040, 0.11, 0.05, 'square', 0.04); };
const sfxHeart = () => { tone(74, 0, 0.14, 'sine', 0.2, 42); tone(62, 0.22, 0.12, 'sine', 0.16, 38); };
const sfxGo = () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.06, 0.16, 'square', 0.06)); };
const sfxReverseWin = () => { [523, 659, 880, 1047].forEach((f, i) => tone(f, i * 0.05, 0.14, 'square', 0.06)); };
const sfxReverseLose = () => { [440, 330, 262].forEach((f, i) => tone(f, i * 0.07, 0.14, 'sawtooth', 0.06)); };
const sfxTurbo = () => { [392, 523, 659, 880, 1175].forEach((f, i) => tone(f, i * 0.045, 0.16, 'square', 0.06)); };

/* 8마디 칩튠 BGM (사각파 멜로디 + 삼각파 베이스 + 하이햇), 피버 시 1.2배속 */
const midi = m => 440 * Math.pow(2, (m - 69) / 12);
const BGM = {
  bpm: 138, step: 0, nextTime: 0, on: false,
  // 64개 8분음표(8마디): 경쾌한 A단조 아르페지오
  mel: [
    69, 72, 76, 72, 74, 72, 69, 64,  67, 71, 74, 71, 72, 71, 67, 64,
    69, 72, 76, 79, 76, 72, 69, 72,  74, 76, 79, 76, 74, 72, 71, 67,
    72, 76, 79, 76, 74, 72, 69, 67,  65, 69, 72, 69, 67, 65, 64, 62,
    64, 67, 72, 76, 74, 72, 71, 69,  68, 71, 74, 71, 69, 72, 76, 0
  ],
  bass: [
    45, 45, 52, 45, 43, 43, 50, 43,  41, 41, 48, 41, 40, 40, 47, 40,
    45, 45, 52, 45, 43, 43, 50, 43,  41, 41, 48, 41, 40, 40, 47, 43
  ]
};
function bgmStart() {
  const c = ensureAudio(); if (!c) return;
  BGM.on = true; BGM.nextTime = c.currentTime + 0.06;
}
function bgmStop() { BGM.on = false; }
function bgmTick() {
  if (!BGM.on || muted || !audio || audio.state !== 'running') return;
  const rate = feverActive() ? 1.2 : 1;
  const stepDur = (60 / BGM.bpm / 2) / rate;
  if (BGM.nextTime < audio.currentTime - 0.4) BGM.nextTime = audio.currentTime + 0.02;
  let guard = 0;
  while (BGM.nextTime < audio.currentTime + 0.18 && guard < 8) {
    const s = BGM.step % 64;
    const d = Math.max(0, BGM.nextTime - audio.currentTime);
    const m = BGM.mel[s];
    if (m) tone(midi(m), d, stepDur * 0.85, 'square', 0.03);
    if (s % 2 === 0) { const b = BGM.bass[(s / 2) % 32]; if (b) tone(midi(b), d, stepDur * 1.7, 'triangle', 0.055); }
    if (s % 4 === 2) noise(d, 0.025, 0.022, 6000, 3200, 'highpass');
    BGM.step++; BGM.nextTime += stepDur; guard++;
  }
}

/* ── 4. 에셋 로딩 (78장) ────────────────────────────────────── */
const ASSET_NAMES = [
  'badge_s', 'badge_a', 'badge_b', 'badge_c',
  'bld_apt', 'bld_chicken', 'bld_office', 'bld_school', 'bld_shop', 'bld_villa',
  'cust_family', 'cust_gamer', 'cust_grandma', 'cust_student', 'cust_vip', 'cust_worker',
  'dash_obs_barrier', 'dash_obs_bus', 'dash_obs_car', 'dash_obs_cone', 'dash_obs_pothole', 'dash_obs_truck',
  'dash_player', 'dash_road_dry', 'dash_road_snow', 'dash_road_wet',
  'dash_side_campus', 'dash_side_downtown', 'dash_side_market', 'dash_side_residential', 'dash_side_riverside',
  'elev_cab', 'elev_digits', 'elev_door', 'elev_lobby', 'elev_panel', 'elev_player',
  'fry_bg', 'fry_chicken', 'fry_gauge', 'fry_pot',
  'fx_combo', 'fx_crash', 'fx_deliver', 'fx_fever', 'fx_nearmiss', 'fx_pickup', 'fx_rival',
  'map_player', 'map_rival_block', 'map_rival_easy', 'map_rival_rush',
  'obs_car', 'obs_cat', 'obs_cone', 'obs_kickboard', 'obs_pothole', 'obs_puddle',
  'tile_campus', 'tile_downtown', 'tile_market', 'tile_residential', 'tile_riverside',
  'ui_btn_danger', 'ui_btn_primary', 'ui_frame', 'ui_gauge_bag', 'ui_gauge_boost', 'ui_gauge_heat',
  'town_map', 'pixel_shop_bg', 'pixel_door_bg', 'pixel_apt_bg',
  'owner_hold', 'owner_throw', 'rider_catch', 'rider_shock', 'customer_hand'
];
const IMG = {};
ASSET_NAMES.forEach(name => {
  const i = new Image();
  i.onload = () => { if (state === 'ready') draw(performance.now()); };
  i.src = `img/${name}.webp`;
  IMG[name] = i;
});
const ready = im => im && im.complete && im.naturalWidth > 0;

/* 스프라이트 시트 메타 (프레임 수·fps) */
const SPR_META = {
  bld_apt: { frames: 2, fps: 2 }, bld_villa: { frames: 2, fps: 2 }, bld_shop: { frames: 2, fps: 2 },
  bld_office: { frames: 2, fps: 2 }, bld_school: { frames: 2, fps: 2 }, bld_chicken: { frames: 4, fps: 6 },
  cust_student: { frames: 6 }, cust_worker: { frames: 6 }, cust_grandma: { frames: 6 }, cust_gamer: { frames: 6 }, cust_family: { frames: 6 }, cust_vip: { frames: 6 },
  map_player: { frames: 16, fps: 10 }, map_rival_easy: { frames: 16, fps: 10 }, map_rival_rush: { frames: 16, fps: 10 }, map_rival_block: { frames: 16, fps: 10 },
  obs_car: { frames: 4, fps: 8 }, obs_cat: { frames: 4, fps: 8 }, obs_kickboard: { frames: 4, fps: 8 },
  fx_pickup: { frames: 8, fps: 20 }, fx_deliver: { frames: 10, fps: 20 }, fx_crash: { frames: 8, fps: 24 },
  fx_combo: { frames: 8, fps: 20 }, fx_fever: { frames: 8, fps: 16 }, fx_nearmiss: { frames: 5, fps: 20 },
  fx_rival: { frames: 6, fps: 12 },
  dash_player: { frames: 12, fps: 12 }, dash_obs_car: { frames: 2, fps: 8 }, dash_obs_truck: { frames: 2, fps: 8 }, dash_obs_bus: { frames: 2, fps: 8 },
  fry_pot: { frames: 6, fps: 12 }, elev_door: { frames: 6 }, elev_player: { frames: 10, fps: 10 }
};

/* ── 5. 공통 헬퍼 ───────────────────────────────────────────── */
function drawSpr(c, name, x, y, frame = 0, scale = 1, flip = false) {
  const im = IMG[name];
  if (!ready(im)) return;
  const meta = SPR_META[name];
  const fw = meta ? im.naturalWidth / meta.frames : im.naturalWidth;
  const fh = im.naturalHeight;
  const fr = meta ? ((frame % meta.frames) + meta.frames) % meta.frames : 0;
  const w = fw * scale, h = fh * scale;
  if (flip) {
    c.save(); c.translate(Math.round(x) + w, Math.round(y)); c.scale(-1, 1);
    c.drawImage(im, fr * fw, 0, fw, fh, 0, 0, w, h);
    c.restore();
  } else {
    c.drawImage(im, fr * fw, 0, fw, fh, Math.round(x), Math.round(y), w, h);
  }
}
function drawFull(c, name, x, y, w, h) {
  const im = IMG[name];
  if (!ready(im)) return false;
  c.drawImage(im, x, y, w, h);
  return true;
}
function cleanCanvas(s) {
  let out = '';
  for (const ch of String(s)) {
    const cp = ch.codePointAt(0);
    const keep = cp === 0x2605 || cp === 0x2606 || cp === 0x2665 || cp === 0x2661 || cp === 0x2713 || (cp >= 0x2190 && cp <= 0x2193) || cp === 0x00D7;
    if (keep) { out += ch; continue; }
    if (cp >= 0x1F000 || (cp >= 0x2600 && cp <= 0x27BF) || cp === 0xFE0F || cp === 0x200D || cp === 0x2B00 || cp === 0x2B50 || cp === 0x2B55) continue;
    out += ch;
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}
function pixText(c, str, x, y, color = '#fff', size = 12, align = 'center', outline = '#0a0c1a') {
  const txt = cleanCanvas(str);
  if (!txt) return;
  c.font = `bold ${size}px "Apple SD Gothic Neo", "Malgun Gothic", "Courier New", sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle';
  if (outline) { c.lineWidth = Math.max(2, size / 5); c.strokeStyle = outline; c.strokeText(txt, x, y); }
  c.fillStyle = color; c.fillText(txt, x, y);
}
function rrect(c, x, y, w, h, r, fill, stroke, lw = 2) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}
function spawnFloater(x, y, str, color = '#ffd166', big = false) {
  floaters.push({ x, y, str, color, big, life: 1.2 });
}
function spawnBurst(x, y, color, count = 12, emojis = null) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.8;
    particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6, life: 1, decay: 0.03 + Math.random() * 0.02,
      color, emoji: emojis ? emojis[i % emojis.length] : null, size: 2 + Math.random() * 2
    });
  }
}
/* fx 스프라이트 시트 재생 (맵 좌표 기준) */
function spawnFx(name, x, y, scale = 1, follow = null, dur = null) {
  const meta = SPR_META[name] || { frames: 1, fps: 12 };
  const d = dur || (meta.frames / meta.fps) * 1000;
  fxSprites.push({ name, x, y, scale, start: performance.now(), dur, frames: meta.frames, fps: meta.fps, follow });
  if (fxSprites.length > 40) fxSprites.shift();
}
function triggerShake(amp = 8, ms = 180) { shakeAmp = Math.max(shakeAmp, amp); shakeUntil = Math.max(shakeUntil, performance.now() + ms); }
function slowmo(scale, ms) { timeScaleVal = scale; timeScaleUntil = performance.now() + ms; }
const curTimeScale = now => (now < timeScaleUntil ? timeScaleVal : 1);

/* 격자 거리(맨해튼) */
const distU = (i, j) => Math.abs(map.p[i].x - map.p[j].x) + Math.abs(map.p[i].y - map.p[j].y);

/* ── 6. 스테이지 준비 ───────────────────────────────────────── */
function gridObstacles(idx, nn) {
  const used = new Set(map.p.map(p => p.x + ',' + p.y));
  const kinds = ['obs_car', 'obs_cat', 'obs_kickboard', 'obs_cone', 'obs_pothole', 'obs_puddle'];
  const out = [];
  const want = Math.min(9, 5 + Math.floor(nn / 3));
  let k = 0;
  while (out.length < want && k < 400) {
    const x = (idx * 7 + k * 3 + 1) % 10, y = (idx * 5 + k * 7 + 2) % 10;
    const key = x + ',' + y; k++;
    if (used.has(key)) continue;
    if (x === 0 && y === 0) continue;
    used.add(key);
    // 상점 주변 1칸 이내는 제외해 시작 직후 충돌 방지
    if (Math.abs(x - map.p[0].x) + Math.abs(y - map.p[0].y) <= 1) continue;
    const kind = kinds[(idx + out.length * 2 + (x + y)) % kinds.length];
    out.push({ id: out.length, kind, x, y, cool: 0, near: 0, gone: false, phase: (k * 1.7) % 3 });
  }
  return out;
}
function pickApartments(idx, nn) {
  const cnt = nn <= 5 ? 1 : nn <= 9 ? 2 : nn <= 10 ? 2 : 3;
  const set = new Set(), dong = {};
  let k = 0, d = 0;
  while (set.size < Math.min(cnt, nn) && k < 80) {
    const id = 1 + ((idx * 5 + k * 7 + 3) % nn);
    if (!set.has(id)) { set.add(id); dong[id] = APT_NAMES[d % APT_NAMES.length]; d++; }
    k++;
  }
  return { set, dong };
}
function customerOf(idx, node) { return CUSTOMERS[(idx * 7 + node * 5 + 3) % CUSTOMERS.length]; }

function setupStage(idx) {
  cur = idx; map = MAPS[idx]; n = map.n;
  baseCap = n <= 5 ? 3 : 4;
  cap = baseCap + (hasCard('bigbag') ? 1 : 0);
  timeLimit = n <= 5 ? 45 : n <= 9 ? 60 : n <= 10 ? 75 : 90;
  bonusSec = n <= 9 ? 3 : 2;
  tier = rivalTier(idx);
  // 챕터(3스테이지)가 바뀌면 강화 카드 초기화
  const ch = Math.floor(idx / 3);
  if (ch !== cardsChapter) { cardsChapter = ch; cards = []; }
  obstacles = gridObstacles(idx, n);
  const ap = pickApartments(idx, n);
  aptIds = ap.set; aptDong = ap.dong;
  custOf = new Array(n + 1).fill('student');
  for (let i = 1; i <= n; i++) custOf[i] = customerOf(idx, i);

  orders = new Array(n + 1).fill(null);
  const expCount = n <= 5 ? 1 : n <= 10 ? 2 : 3;
  expressIds = [];
  for (let k = 0; k < expCount; k++) expressIds.push(1 + ((idx * 3 + k) % n));
  expressIds = [...new Set(expressIds)].sort((a, b) => distU(0, a) - distU(0, b));
  for (let i = 1; i <= n; i++) orders[i] = { express: false, expState: 'none', deadline: 0, vip: false };
  expressIds.forEach((id, k) => {
    const d = distU(0, id);
    orders[id].express = true; orders[id].expState = 'live';
    orders[id].deadline = 2.9 + (d / PLAYER_SPEED) * 1.9 + k * 3.2;
  });
  dashRoadKind = ['dry', 'wet', 'snow'][idx % 3];
  dashSideKind = THEMES[idx % 5];

  resetRound();
  state = 'ready';
  cut = null; afterCut = null; $('cutscene').hidden = true;
  $('result').hidden = true;
  $('cardModal').hidden = true;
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
  score = 0; rivalScore = 0; combo = 0; maxCombo = 0; bankedCombo = 0;
  myDeliveries = 0; rivalDeliveries = 0; sessionTip = 0;
  boostUntil = 0; turboUntil = 0; hitstopUntil = 0; flash = 0; boostingUntil = 0; boostGauge = 0;
  feverUntil = 0; heat = 100; heatWarned = false; overpack = false; overpacks = 0;
  helmetReady = hasCard('helmet');
  timeScaleUntil = 0; timeScaleVal = 1;
  lastLeader = null; lastResult = null; rivalWarn = {}; warnShown = {};
  fxSprites = []; particles = []; floaters = []; bubbles = {}; trail = []; enemyShots = []; coins = [];
  toast = { text: '', until: 0 };
  danger = false; heartPulse = 0; nextHeartbeat = 0; nextTick = 0; nextLast5 = 0;
  refillsDone = 0; warnLog = []; cutLog = []; miniLog = [];
  miniCount = { dash: 0, fry: 0, elev: 0 };
  mini = null; miniCooldownUntil = 0;
  rush = null; ghost = null;
  hideMiniDom();
  cut = null; afterCut = null; $('cutscene').hidden = true;
  for (let i = 1; i <= n; i++) { orders[i].expState = orders[i].express ? 'live' : 'none'; orders[i].vip = false; }
  const shop = map.p[0];
  player = { x: shop.x, y: shop.y, waypoints: [], target: null, dir: 'down', traveled: 0, load: cap, slowUntil: 0, animT: 0, nearStreak: 0 };
  const T = RIVALS[tier];
  rival = { x: shop.x, y: shop.y, waypoints: [], target: null, dir: 'down', traveled: 0, load: cap, speed: T.speed, pause: T.pause, style: T.style, thinkUntil: Infinity, warnUntil: 0, dashUntil: 0, dashTarget: null, lostUntil: 0, coinAt: 0, oilAt: 0, oilWarnUntil: 0, slowUntil: 0 };
  pathLog = [{ x: shop.x, y: shop.y }];
  // 점장 고스트: 클리어한 스테이지 재도전 시에만
  const rec = records[cur];
  if (ghostOn && rec && rec.won) initGhost();
  wrap.classList.remove('fever');
}

/* ── 7. 최적 경로 솔버 (Held-Karp TSP + CVRP DP) ────────────── */
let optCache = { key: '', data: null };
function solveOptimal(ids, Q = cap) {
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
    if (pc[mask] > Q) continue;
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
      if (pc[sub] <= Q - 1) {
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
function getOptimal(idsOverride = null, Q = cap) {
  const ids = idsOverride || Array.from({ length: n }, (_, i) => i + 1);
  const key = cur + '|' + Q + '|' + ids.join(',');
  if (!idsOverride && optCache.key === key && optCache.data) return optCache.data;
  const data = solveOptimal(ids, Q);
  if (!idsOverride) optCache = { key, data };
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
function dirOf(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}
function advance(m, distAmt) {
  let rem = distAmt;
  while (rem > 1e-12 && m.waypoints.length) {
    const wp = m.waypoints[0];
    const dx = wp.x - m.x, dy = wp.y - m.y;
    const d = Math.abs(dx) + Math.abs(dy);
    if (d < 1e-9) { m.waypoints.shift(); continue; }
    if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) m.dir = dirOf(dx, dy);
    if (d <= rem) {
      m.x = wp.x; m.y = wp.y; rem -= d; m.traveled += d; m.waypoints.shift();
    } else {
      m.x += (dx / d) * rem; m.y += (dy / d) * rem; m.traveled += rem; rem = 0;
    }
  }
  return m.waypoints.length === 0;
}
function feverActive() { return gameTime < feverUntil; }
function playerMult() {
  let m = 1;
  if (gameTime < turboUntil) m *= turboMult;
  else if (gameTime < boostingUntil) m *= 1.6;
  if (overpack) m *= 0.88;
  if (gameTime < player.slowUntil) m *= 0.5;
  if (feverActive()) m *= 1.15;
  return m;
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
  nextHeartbeat = gameTime; nextTick = gameTime; nextLast5 = gameTime;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  ensureAudio();
  bgmStart();
  sfxGo();
  spawnFloater(gx(map.p[0].x), gx(map.p[0].y) - 54, '출발!! 🛵💨', '#ffd36b', true);
  if (boostActive()) {
    timeLeft += BOOST_SEC;
    spawnFloater(SIZE / 2, 180, `🚀 시작 부스트 +${BOOST_SEC}초!`, '#7dd3fc', true);
  }
  $('status').textContent = '⏱ 시작! 집을 누르면 즉시 출발! 뜨거울 때(온도 70%↑) 배달하면 팁 ×2!';
  updateHUD();
}

function fxToast(str) { toast = { text: str, until: performance.now() + 1400 }; }

function tapNode(i) {
  if (state !== 'playing' || cut || mini) return;
  if (i === 0) {
    const qi = queue.indexOf(0);
    if (qi >= 0) { queue.splice(qi, 1); sfxUndo(); syncPlayerTarget(); updateHUD(); return; }
    const pendingHouses = queue.filter(v => v > 0 && !deliveredBy[v]).length;
    if (player.load - pendingHouses >= cap) { fxToast('보온통이 가득! 🍗 E로 욕심 적재!'); sfxUndo(); return; }
    if (queue.length >= MAXQ) { fxToast('경로 예약은 최대 6개!'); sfxUndo(); return; }
    queue.push(0); sfxSelect(queue.length); syncPlayerTarget(); updateHUD();
    return;
  }
  if (i < 1 || i > n) return;
  const isVipTarget = rush && rush.active && rush.node === i;
  if (deliveredBy[i] && !isVipTarget) { fxToast('이미 배달된 집!'); sfxUndo(); return; }
  const qi = queue.indexOf(i);
  if (qi >= 0) { queue.splice(qi, 1); sfxUndo(); syncPlayerTarget(); updateHUD(); return; }
  if (queue.length >= MAXQ) { fxToast('경로 예약은 최대 6개!'); sfxUndo(); return; }
  queue.push(i); sfxSelect(queue.length); syncPlayerTarget(); updateHUD();
}

/* 욕심 적재: 가득 찬 보온통에 +1개 더 (치킨집 근처에서 E / 버튼) */
function tryOverpack() {
  if (state !== 'playing' || cut || mini) return false;
  if (overpack) { fxToast('이미 욕심 적재 중! 🍗'); sfxUndo(); return false; }
  if (player.load !== cap) { fxToast('보온통이 가득 찰 때만 +1! 🍗'); sfxUndo(); return false; }
  if (!nearShop()) { fxToast('치킨집에서만 욕심 적재! 🏪'); sfxUndo(); return false; }
  overpack = true; player.load = cap + 1; overpacks++; heat = 100; heatWarned = false;
  queue = queue.filter(v => v !== 0);
  sfxPickup(); spawnFx('fx_pickup', gx(player.x), gx(player.y) - 8, 1);
  spawnFloater(gx(player.x), gx(player.y) - 46, '🍗+1 욕심 적재! 무겁다…', '#ffb703', true);
  spawnBurst(gx(player.x), gx(player.y) - 8, '#ffd166', 12, ['🍗', '💪']);
  $('status').textContent = '🍗 욕심 적재! 보온통 +1 — 이동이 살짝 느려지고, 충돌하면 하나 쏟아요!';
  updateHUD();
  return true;
}

/* 부스트 게이지 발동 (게이지 100% → Shift / ⚡ 버튼) */
function tryBoost() {
  if (state !== 'playing' || cut || mini) return false;
  if (gameTime < boostingUntil || gameTime < turboUntil) return false;
  if (boostGauge < 100) { fxToast('부스트 게이지가 아직 부족! ⚡'); sfxUndo(); return false; }
  boostGauge = 0;
  boostingUntil = gameTime + 3.0 * (hasCard('turbo') ? 1.3 : 1);
  sfxBoost(); triggerShake(3, 120);
  spawnFloater(gx(player.x), gx(player.y) - 40, '⚡ 부스트!!', '#7dd3fc', true);
  spawnBurst(gx(player.x), gx(player.y), '#7dd3fc', 14, ['⚡', '💨']);
  updateHUD();
  return true;
}

function nearShop() {
  const s = map.p[0];
  return Math.abs(player.x - s.x) + Math.abs(player.y - s.y) < 0.34;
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
  maybeStartDash(t, performance.now());
}

/* ── 10. 플레이어 주행/장애물/니어미스 ──────────────────────── */
const nearDist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

function updatePlayer(dt, now) {
  if (player.waypoints.length) {
    advance(player, PLAYER_SPEED * playerMult() * dt);
    const lp = pathLog[pathLog.length - 1];
    if (!lp || Math.abs(lp.x - player.x) + Math.abs(lp.y - player.y) >= 0.22) pathLog.push({ x: player.x, y: player.y });
    checkObstacles(now);
    checkRivalNear(now);
    if (player.load < cap && nearShop() && !cut && !mini) { refillPlayer(now); if (cut || mini) return; }
    if (player.waypoints.length === 0 && player.target !== null) {
      const node = player.target; player.target = null;
      onPlayerArriveNode(node, now);
    }
  }
  // 열기: 배달통에 치킨이 있으면 서서히 식음 (보온 가방 카드 −25%)
  if (player.load > 0 && state === 'playing') {
    const rate = (100 / 16) * (hasCard('thermal') ? 0.75 : 1);
    heat = Math.max(0, heat - rate * dt);
    if (heat < 40 && !heatWarned) {
      heatWarned = true; sfxHeatWarn();
      spawnFloater(gx(player.x), gx(player.y) - 44, '🌡 식었다! 팁 감소…', '#ff8fa3', true);
      $('status').textContent = '🌡 치킨이 식었어요! 지금 배달하면 팁이 절반 — 서둘러요!';
    }
  }
  // 물웅덩이(기름) 미끌 체크
  for (let i = oilSpills.length - 1; i >= 0; i--) {
    const sp = oilSpills[i];
    if (gameTime > sp.until) { oilSpills.splice(i, 1); continue; }
    if (gameTime > sp.cool && Math.hypot(player.x - sp.x, player.y - sp.y) < 0.36) {
      sp.cool = gameTime + 2.0;
      player.slowUntil = Math.max(player.slowUntil, gameTime + 1.4);
      sfxSpill(); triggerShake(4, 120);
      spawnFloater(gx(sp.x), gx(sp.y) - 26, '🛢 기름 미끌! 감속!', '#ffb703', true);
      if (sp.owner === 'rival') loseCombo(0.25);
    }
  }
  // 라이벌 기름통 투척 발사체
  for (let i = 0; i < enemyShots.length; i++) {
    const sh = enemyShots[i];
    if (!sh.landed && now >= sh.landAt) {
      sh.landed = true;
      oilSpills.push({ x: sh.tx, y: sh.ty, until: gameTime + 5.0, cool: 0, owner: 'rival' });
      sfxSpill(); spawnBurst(gx(sh.tx), gx(sh.ty), '#5b4636', 10);
    }
  }
  enemyShots = enemyShots.filter(s => !s.landed);
  // 라이벌이 흘린 코인 줍기
  for (let i = coins.length - 1; i >= 0; i--) {
    const c = coins[i];
    if (now > c.until) { coins.splice(i, 1); continue; }
    if (Math.hypot(player.x - c.x, player.y - c.y) < 0.45) {
      coins.splice(i, 1); score += 50; sfxCoin();
      spawnFloater(gx(c.x), gx(c.y) - 18, '🪙 +50', '#ffd166');
    }
  }
}

function checkObstacles(now) {
  for (const o of obstacles) {
    if (o.gone) continue;
    const d = Math.hypot(player.x - o.x, player.y - o.y);
    if (d < 0.30 && gameTime > o.cool) {
      o.cool = gameTime + 2.2;
      if (o.kind === 'obs_puddle') {
        player.slowUntil = Math.max(player.slowUntil, gameTime + 1.2);
        sfxSpill(); spawnFloater(gx(o.x), gx(o.y) - 20, '💧 웅덩이 미끌!', '#7dd3fc');
      } else {
        onCrash(o.x, o.y, 'obstacle');
      }
    } else if (d < 0.66 && d >= 0.30 && gameTime > o.near) {
      o.near = gameTime + 1.4;
      onNearMiss(o.x, o.y, 'obstacle');
    }
  }
}
function checkRivalNear(now) {
  if (mode !== 'battle' || rush && rush.active) return;
  const d = Math.hypot(player.x - rival.x, player.y - rival.y);
  if (d < 0.66 && d >= 0.28 && gameTime > (rival.nearCool || 0)) {
    rival.nearCool = gameTime + 1.6;
    onNearMiss(rival.x, rival.y, 'rival');
  }
}
function onNearMiss(x, y, who) {
  slowmo(0.5, 250);
  sfxNearMiss();
  spawnFx('fx_nearmiss', gx(x), gx(y) - 10, 1, null, 250);
  const gain = 25 * (hasCard('nerves') ? 2 : 1);
  boostGauge = Math.min(100, boostGauge + gain);
  player.nearStreak = Math.min(5, (player.nearStreak || 0) + 1);
  const pts = 50 * player.nearStreak;
  score += pts;
  spawnFloater(gx(x), gx(y) - 26, `아슬! 니어미스 +${pts}`, '#7dd3fc', true);
  spawnBurst(gx(x), gx(y), '#7dd3fc', 10, ['⚡', '💨']);
  if (who === 'rival') $('status').textContent = '⚡ 라이벌을 아슬하게 스쳤다! 부스트 게이지 충전 + 콤보 보너스!';
  updateHUD();
}
function loseCombo(rate) {
  if (combo <= 0) return 0;
  const lose = Math.max(1, Math.ceil(combo * rate));
  combo = Math.max(0, combo - lose);
  sfxComboBreak();
  spawnFloater(gx(player.x), gx(player.y) - 46, `콤보 -${lose}!`, '#ff8fa3', true);
  return lose;
}
function onCrash(x, y, src) {
  const now = performance.now();
  spawnFx('fx_crash', gx(x), gx(y), 0.75);
  if (helmetReady) {
    helmetReady = false; sfxCrash(); triggerShake(4, 120); hitstopUntil = now + 80;
    spawnFloater(gx(x), gx(y) - 34, '🪖 헬멧 방어!', '#7dd3fc', true);
    return;
  }
  hitstopUntil = now + 120; triggerShake(8, 220); sfxCrash(); flash = 0.25; flashColor = '255,60,90';
  if (overpack) {
    overpack = false; player.load = Math.max(0, player.load - 1); sfxSpill();
    spawnFloater(gx(x), gx(y) - 52, '🍗 하나 쏟았다!', '#ff8fa3', true);
  }
  loseCombo(hasCard('insurance') ? 0.25 : 0.5);
  player.slowUntil = Math.max(player.slowUntil, gameTime + 0.9);
  spawnFloater(gx(x), gx(y) - 20, '끼이익! 💥', '#ff6b81');
  updateHUD();
}

function onPlayerArriveNode(node, now) {
  if (queue[0] === node) queue.shift();
  if (rush && rush.active && node === rush.node && !rush.done) {
    if (player.load > 0) { deliverVip(node, now); return; }
    sfxUndo(); triggerShake(4, 120);
    spawnFloater(gx(map.p[node].x), gx(map.p[node].y) - 40, '빈 보온통! 치킨집으로 🍗', '#ff8fa3', true);
    const rest = queue.filter(v => v !== 0);
    queue = [0, node, ...rest];
    syncPlayerTarget(); return;
  }
  if (node === 0) {
    if (player.load < cap) refillPlayer(now);
    else { fxToast('보온통이 이미 가득! E로 욕심 적재!'); syncPlayerTarget(); }
    return;
  }
  if (deliveredBy[node]) {
    spawnFloater(gx(map.p[node].x), gx(map.p[node].y) - 34, '이미 배달된 집!', '#cbd5e1');
    syncPlayerTarget();
    return;
  }
  if (player.load <= 0) {
    sfxCrash(); triggerShake(4, 120);
    const hx = gx(map.p[node].x), hy = gx(map.p[node].y);
    spawnFloater(hx, hy - 40, '빈 보온통! 치킨집으로 🍗', '#ff8fa3', true);
    spawnBurst(hx, hy, '#ff6b81', 8, ['💢']);
    $('status').textContent = '🍗 보온통이 비었어요! 자동으로 치킨집으로 복귀합니다 — Space로 재수령!';
    const rest = queue.filter(v => v !== 0);
    queue = [0, node, ...rest];
    syncPlayerTarget();
    return;
  }
  if (aptIds.has(node) && canStartMini('elev')) { startElev(node, now); return; }
  deliverByPlayer(node, now);
}

function refillPlayer(now) {
  if (cut || mini || state !== 'playing' || player.load >= cap) return;
  if (canStartMini('fry')) { startFry(now, true); return; }
  runPickupCut(now);
}

function runPickupCut(now) {
  if (cut || state !== 'playing' || player.load >= cap) return;
  const kind = refillsDone === 0 ? 'get' : 'refill';
  const stamp = kind === 'refill' ? `REFILL! x${cap}` : `GET! x${cap}`;
  const caption = kind === 'refill' ? `🍗 재수령 완료! 보온통 ×${cap} 가득!` : `🍗 치킨 수령! 보온통 ×${cap} 가득!`;
  const special = refillsDone === 0;
  const miniBanner = combo >= 5 && !special;
  startCut('pickup', now, { kind, count: cap, stamp, caption, fast: combo >= 2, special, miniBanner });
  afterCut = () => {
    player.load = cap; overpack = false; heat = 100; heatWarned = false; refillsDone++;
    const sx = gx(player.x), sy = gx(player.y);
    spawnFx('fx_pickup', sx, sy - 10, 1);
    hitstopUntil = performance.now() + 40;
    sfxPickup();
    // 콤보 저금: 치킨집 복귀 시 미저금 콤보를 안전하게 확정
    if (combo > 0) {
      const c = combo; bankedCombo += c; score += c * 50; combo = 0;
      spawnFloater(sx, sy - 52, `🏦 콤보 x${c} 저금! +${c * 50}점`, '#7cffb2', true);
      sfxAchieve();
    }
    spawnFloater(sx, sy - 30, `🍗×${cap} 수령!`, '#ffd36b', true);
    spawnBurst(sx, sy - 8, '#ffd36b', 10, ['🍗']);
    $('status').textContent = `🍗 치킨 ${cap}개 수령 완료! 온도 100% — 뜨거울 때 배달하면 팁 ×2!`;
    updateHUD();
    syncPlayerTarget();
  };
}

function deliverByPlayer(node, now) {
  const o = orders[node], hp = map.p[node];
  player.load--;
  myDeliveries++;
  combo++;
  maxCombo = Math.max(maxCombo, combo);

  // 쟁탈전 & 간발의 차
  let contested = false, closeCall = false, rivalEta = 999;
  if (mode === 'battle' && rival.target === node && rival.waypoints.length) {
    contested = true;
    const dR = Math.abs(hp.x - rival.x) + Math.abs(hp.y - rival.y);
    const mult = (gameTime < rival.slowUntil ? 0.5 : 1) * (gameTime < rival.dashUntil ? HUNTER_DASH_MULT : 1);
    rivalEta = dR / Math.max(0.5, rival.speed * mult);
    if (rivalEta <= 1.2) closeCall = true;
  }
  // 급행 성공?
  let expOk = false;
  if (o.express && o.expState === 'live') { expOk = true; o.expState = 'done'; }

  // 치킨 온도 팁 배율 (별 판정과 무관!)
  const hot = heat >= 70, cold = heat < 40;
  const heatMult = hot ? 2 : cold ? 0.5 : 1;

  let pts = 100, tip = 100;
  if (expOk) { pts += 300; tip += 500; boostUntil = gameTime + 3.0; boostMult = 1.55; }
  let contestPts = 0;
  if (contested) contestPts = closeCall ? 300 : 200;
  pts += contestPts;
  if (closeCall) tip += 300;
  tip = Math.round(tip * heatMult);
  if (hasCard('regular')) tip = Math.round(tip * 1.2);
  if (feverActive()) pts *= 3;
  score += pts; sessionTip += tip;
  deliveredBy[node] = 'me'; deliveredCount++;

  const msg = closeCall ? '라이벌보다 빨랐다!' : ORDER_MSGS[(cur * 3 + node + myDeliveries) % ORDER_MSGS.length];
  const fast = combo >= 2;
  const special = myDeliveries === 1 || expOk || closeCall || contested;
  const miniBanner = combo >= 6 && !special;
  let stamp, stampColor, caption;
  if (expOk) { stamp = 'CLUTCH! +500'; stampColor = '#ffe56b'; caption = '⚡ 급행 성공! +500원 · 부스터 3초!'; }
  else if (closeCall) { stamp = 'STEAL! +300'; stampColor = '#ff6b81'; caption = `😤 간발의 차! ${rivalEta.toFixed(1)}초 차로 뺏었다!! +300`; }
  else if (contested) { stamp = 'STEAL! +200'; stampColor = '#ffb703'; caption = '💥 뺏었다! +200'; }
  else if (hot) { stamp = 'HOT x2!'; stampColor = '#ff9f43'; caption = `🔔 딩동~ ${letter(node)}집 — “${msg}” 🌡 뜨거워서 팁 ×2!`; }
  else { stamp = 'DELIVERED!'; stampColor = '#7CFFB2'; caption = `🔔 딩동~ ${letter(node)}집 배달 완료 — “${msg}”${cold ? ' (🌡 식어서 팁 절반)' : ''}`; }

  startCut('deliver', now, {
    node, expOk, closeCall, contested, rivalEta, msg, stamp, stampColor, caption, fast, special, miniBanner,
    pts, tip, heatMult, hot, cold, apt: aptIds.has(node) ? aptDong[node] : 0, cust: custOf[node]
  });
  updateHUD();

  afterCut = () => {
    const t2 = performance.now();
    const hx = gx(hp.x), hy = gx(hp.y);
    hitstopUntil = Math.max(hitstopUntil, t2 + 60);
    triggerShake(3, 140);
    spawnFx('fx_deliver', hx, hy - 6, 0.8);
    spawnBurst(hx, hy - 6, '#ffd36b', 15, ['❤️', '⭐', '✨', '🍗', '💛']);
    sfxDeliver(combo);
    bubbles[node] = { text: msg, until: t2 + 1700 };
    spawnFloater(hx, hy - 30, `+${pts}점 · +${tip}원${heatMult === 2 ? ' 🌡×2' : heatMult < 1 ? ' 🌡×0.5' : ''}`, '#ffd36b', true);
    if (expOk) {
      spawnFloater(hx, hy - 52, '⚡ 급행 성공! 부스터 3초!', '#ffe56b', true);
      spawnBurst(hx, hy - 10, '#fb7185', 22, ['⚡', '💰', '🍗']);
      flash = 0.22; flashColor = '255,215,90';
    }
    if (closeCall) {
      spawnFloater(hx, hy - 68, `😤 간발의 차! ${rivalEta.toFixed(1)}초 차 +300`, '#ff6b81', true);
      spawnBurst(hx, hy - 10, '#ff6b81', 20, ['💥', '⚡']);
      hitstopUntil = Math.max(hitstopUntil, t2 + 120);
      flash = 0.4; flashColor = '255,255,255';
    }
    timeLeft += bonusSec;
    spawnFloater(hx + 38, hy - 16, `+${bonusSec}s`, '#4ade80');
    if (combo >= 5 && !feverActive()) startFever(hx, hy);
    else if (combo === 5) { /* 이미 피버 중 */ }
    // 배너류 이펙트 (fx_combo 5콤보 달성 시)
    if (combo === 5) spawnFx('fx_combo', gx(player.x), gx(player.y) - 24, 0.8, player);
    checkLeadChange(t2);
    $('status').textContent = `🔔 딩동! ${letter(node)}집 배달 완료 — “${msg}”`;
    if (deliveredCount >= n) { startVipRush(t2); return; }
    syncPlayerTarget();
  };
}

function startFever(x, y) {
  const now = performance.now();
  feverUntil = gameTime + 8 + (hasCard('fever3') ? 3 : 0);
  sfxFever(); hitstopUntil = Math.max(hitstopUntil, now + 150); slowmo(0.3, 350);
  flash = 0.35; flashColor = '255,225,120'; triggerShake(5, 200);
  spawnFloater(SIZE / 2, 190, `🔥 피버 타임! ${8 + (hasCard('fever3') ? 3 : 0)}초! 점수 ×3 · 장애물 날리기!`, '#ffe56b', true);
  spawnFx('fx_combo', gx(x), gx(y) - 26, 1.0);
  spawnFx('fx_fever', gx(player.x), gx(player.y) - 20, 1, player, 999999);
  wrap.classList.add('fever');
  // 장애물 날려버리기 (반경 2.6칸 + 코인/기름 정리)
  let blown = 0;
  for (const o of obstacles) {
    if (o.gone) continue;
    if (Math.hypot(player.x - o.x, player.y - o.y) <= 2.6) {
      o.gone = true; blown++; score += 50;
      spawnFx('fx_crash', gx(o.x), gx(o.y), 0.4);
      spawnFloater(gx(o.x), gx(o.y) - 20, '+50 💥', '#ffd166');
    }
  }
  oilSpills = [];
  if (blown) $('status').textContent = `🔥 피버! 장애물 ${blown}개를 날려버렸다! 8초간 점수 ×3!`;
  updateHUD();
}

/* ── 11. 막판 20초 VIP 러시 ─────────────────────────────────── */
function startVipRush(now) {
  if (rush && rush.active) return;
  // 점장 고스트 승부 (필수 주문 완료 시점)
  if (ghost) {
    save();
    if (!ghost.done) {
      ghostWin[cur] = true; sfxAchieve();
      spawnFloater(SIZE / 2, 130, '👻 점장 고스트를 이겼다! 배지 획득!', '#b58cff', true);
      spawnBurst(SIZE / 2, 150, '#b58cff', 26, ['👻', '🏅', '✨']);
    } else {
      spawnFloater(SIZE / 2, 130, '👻 고스트가 먼저 완주했어요!', '#cbd5e1', true);
    }
    ghost.done = ghost.done || true;
  }
  if (mode === 'battle' && myDeliveries === 0) { endRound('cleared'); return; }
  // VIP 집 고르기: 내가 배달했거나 남은 것 중 상점에서 가장 먼 집 (아파트 우선)
  let best = -1, bestD = -1;
  for (let i = 1; i <= n; i++) {
    if (deliveredBy[i] !== 'me') continue;
    let d = distU(0, i) * 10 + (aptIds.has(i) ? 5 : 0);
    if (d > bestD) { bestD = d; best = i; }
  }
  if (best < 0) { for (let i = 1; i <= n; i++) { const d = distU(0, i); if (d > bestD) { bestD = d; best = i; } } }
  const dur = 20 + (hasCard('nav') ? 5 : 0);
  orders[best].vip = true;
  rush = { node: best, end: gameTime + dur, dur, done: false, active: true, startedAt: gameTime };
  sfxRush();
  spawnFloater(SIZE / 2, 158, `👑 VIP 러시! ${dur}초 안에 VIP 배달! 성공 시 점수 ×2!`, '#ffd166', true);
  spawnBurst(gx(map.p[best].x), gx(map.p[best].y), '#ffd166', 20, ['👑', '🍗', '✨']);
  $('status').textContent = `👑 막판 VIP 러시! ${letter(best)}집 VIP — ${dur}초 안에 배달하면 VIP 점수 ×2! 실패해도 별은 그대로!`;
  updateHUD();
}
function deliverVip(node, now) {
  const hp = map.p[node];
  player.load--; myDeliveries++; combo++; maxCombo = Math.max(maxCombo, combo);
  rush.done = true; rush.active = false;
  const pts = 2000, tip = Math.round(1000 * (hasCard('regular') ? 1.2 : 1));
  score += pts; sessionTip += tip;
  startCut('deliver', now, {
    node, vip: true, expOk: false, closeCall: false, contested: false, rivalEta: 9, stamp: 'VIP x2!', stampColor: '#ffd166',
    caption: `👑 VIP 러시 성공! VIP 점수 ×2 (+${pts}점 · +${tip}원)`, fast: false, special: true, miniBanner: false,
    pts, tip, heatMult: 1, hot: false, cold: false, apt: aptIds.has(node) ? aptDong[node] : 0, cust: 'vip'
  });
  updateHUD();
  afterCut = () => {
    const t2 = performance.now();
    const hx = gx(hp.x), hy = gx(hp.y);
    spawnFx('fx_deliver', hx, hy - 6, 0.9); sfxRush(); sfxDeliver(6);
    spawnBurst(hx, hy, '#ffd166', 30, ['👑', '💰', '🍗', '✨']);
    spawnFloater(hx, hy - 40, `👑 VIP ×2! +${pts}점 +${tip}원`, '#ffd166', true);
    flash = 0.35; flashColor = '255,215,90';
    checkLeadChange(t2);
    endRound('cleared');
  };
}

/* ── 12. 라이벌 AI (특수 패턴 3종) ─────────────────────────── */
function rivalPersonMult() {
  if (!rival) return 1;
  let m = 1;
  if (rival.style === 'hunter' && rival.target > 0 && orders[rival.target].express && orders[rival.target].expState === 'live') m *= HUNTER_EXP_MULT;
  if (rival.style === 'block' && (myDeliveries - rivalDeliveries) >= KING_AHEAD) m *= BLOCK_CHASE_MULT;
  if (gameTime < rival.dashUntil) m *= HUNTER_DASH_MULT;
  if (gameTime < rival.slowUntil) m *= 0.5;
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
    const liveExp = cands.filter(i => orders[i].express && orders[i].expState === 'live');
    if (liveExp.length) liveExp.sort((a, b) => orders[a].deadline - orders[b].deadline);
    pick = liveExp.length ? liveExp[0] : cands.slice().sort((a, b) => d(a) - d(b))[0];
    if (orders[pick].express && orders[pick].expState === 'live') {
      // 1초 경고선 후 돌진!
      rival.warnUntil = gameTime + 1.0; rival.dashPending = true; rival.dashTarget = pick;
      sfxRivalWarn(); spawnFx('fx_rival', gx(rival.x), gx(rival.y) - 26, 1, rival, 1000);
      $('status').textContent = '⚡ 급행 사냥꾼이 경고선을 그었다! 1초 뒤 돌진!';
    }
  } else if (rival.style === 'block') {
    // 🐣 견제왕: 내 목표·예약 집을 우선 노림
    const mine = new Set(queue.filter(v => v > 0));
    if (player.target !== null && player.target > 0) mine.add(player.target);
    const myCands = cands.filter(i => mine.has(i));
    const pool = myCands.length ? myCands : cands;
    pick = pool.slice().sort((a, b) => (d(a) - d(b)) || ((orders[b].express ? 1 : 0) - (orders[a].express ? 1 : 0)))[0];
  } else {
    // 🐣 순둥이: 가까운 집부터, 가끔 길을 잃음
    if (Math.random() < 0.28 && cands.length > 1) {
      pick = cands[Math.floor(Math.random() * cands.length)];
      rival.lost = true;
    } else {
      pick = cands.slice().sort((a, b) => d(a) - d(b))[0];
      rival.lost = false;
    }
  }
  planPath(rival, pick);
}
function updateRival(dt, now) {
  if (mode !== 'battle') return;
  if (rush && rush.active) return;
  if (rival.target === null) {
    if (gameTime >= rival.thinkUntil) rivalChooseTarget(now);
  }
  // ⚡ 경고선(1초) 동안 정지 → 그 뒤 돌진
  if (rival.warnUntil > gameTime) return;
  if (rival.dashPending && rival.warnUntil > 0 && gameTime >= rival.warnUntil) {
    rival.dashPending = false; rival.dashUntil = gameTime + 1.6;
    spawnBurst(gx(rival.x), gx(rival.y), '#c084fc', 12, ['⚡', '💨']);
  }
  if (rival.target !== null && rival.waypoints.length) {
    advance(rival, rival.speed * rivalPersonMult() * dt);
    if (rival.waypoints.length === 0) {
      const node = rival.target; rival.target = null;
      if (node === 0) {
        rival.load = cap; rival.thinkUntil = gameTime + rival.pause * 0.5;
      } else if (deliveredBy[node]) {
        spawnFloater(gx(map.p[node].x), gx(map.p[node].y) - 34, rival.lost ? '길 잃음! 😵' : '라이벌 헛걸음! 😆', '#7dd3fc');
        rival.lost = false;
        rival.thinkUntil = gameTime + rival.pause * (rival.lost ? 1.6 : 1);
      } else {
        rivalDeliver(node, now);
        rival.thinkUntil = gameTime + rival.pause;
      }
    } else if (rival.style === 'soft' && gameTime >= rival.coinAt) {
      // 🐣 순둥이: 지나가며 코인을 흘림
      rival.coinAt = gameTime + 1.4;
      coins.push({ x: rival.x, y: rival.y, until: now + 6000 });
      if (coins.length > 8) coins.shift();
    }
  }
  // 👑 견제왕: 주기적으로 기름통 투척
  if (rival.style === 'block' && gameTime >= rival.oilAt && state === 'playing' && !cut && !mini) {
    rival.oilAt = gameTime + 5.0;
    rival.oilWarnUntil = gameTime + 0.45;
    const tx = player.x, ty = player.y;
    enemyShots.push({ x: rival.x, y: rival.y, sx: rival.x, sy: rival.y, tx, ty, startAt: now, landAt: now + 700, landed: false });
    spawnFx('fx_rival', gx(rival.x), gx(rival.y) - 26, 1, rival, 700);
    sfxOilThrow();
    $('status').textContent = '🛢 견제왕이 기름통을 던진다! 바닥 기름을 피하세요!';
  }
}
function rivalDeliver(node, now) {
  const o = orders[node], hp = map.p[node];
  rival.load--; rivalDeliveries++;
  let pts = 100;
  if (o.express && o.expState === 'live') { o.expState = 'done'; pts += 200; }
  rivalScore += pts;
  deliveredBy[node] = 'rival'; deliveredCount++;
  const hx = gx(hp.x), hy = gx(hp.y);
  spawnBurst(hx, hy, '#9db4e0', 10, ['💨']);
  sfxDeliver(1);
  const wasMine = queue.includes(node) || player.target === node;
  let myEta = 999;
  if (wasMine) {
    const d = Math.abs(hp.x - player.x) + Math.abs(hp.y - player.y);
    myEta = d / Math.max(0.5, PLAYER_SPEED * playerMult());
    queue = queue.filter(v => v !== node);
    if (myEta <= 1.2) {
      spawnFloater(hx, hy - 46, `${myEta.toFixed(1)}초 차로 뺏김...`, '#ff6b81', true);
      spawnBurst(hx, hy, '#ff6b81', 16, ['💢', '💔']);
      flash = 0.32; flashColor = '255,40,70'; triggerShake(6, 200);
      $('status').textContent = `😱 ${myEta.toFixed(1)}초 차로 라이벌에게 뺏겼다…!`;
    } else {
      spawnFloater(hx, hy - 46, '앗, 뺏겼다!', '#ffffff', true);
      $('status').textContent = `😤 라이벌이 ${letter(node)}집을 먼저 배달했다!`;
    }
  } else {
    spawnFloater(hx, hy - 34, '라이벌 선점!', '#9db4e0');
  }
  bubbles[node] = { text: '라이벌 선점!', until: now + 1500, gray: true };
  checkLeadChange(now);
  updateHUD();
  if (deliveredCount >= n) { startVipRush(now); return; }
  if (wasMine && state === 'playing' && !cut) syncPlayerTarget();
}

/* ── 13. 공정 경고·긴장감 연출 ─────────────────────────────── */
const WARN_SHOW_MS = 3400;
function updateRivalWarning(now) {
  for (const k in rivalWarn) { if (now > rivalWarn[k].until || deliveredBy[k]) delete rivalWarn[k]; }
  if (mode !== 'battle' || state !== 'playing' || (rush && rush.active)) { rivalWarn = {}; return; }
  const tgt = rival.target;
  if (tgt === null || tgt <= 0 || deliveredBy[tgt] || warnShown[tgt]) return;
  const mine = new Set(queue.filter(v => v > 0));
  if (player.target !== null && player.target > 0) mine.add(player.target);
  if (!mine.has(tgt)) return;
  const hp = map.p[tgt];
  const dR = Math.abs(hp.x - rival.x) + Math.abs(hp.y - rival.y);
  const rSpd = Math.max(0.5, rival.speed * rivalPersonMult());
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
    sfxAlert(); triggerShake(4, 150);
    spawnFloater(gx(hp.x), gx(hp.y) - 56, '⚠️⚠️ 내가 더 늦어요! 지금 출발!', '#ff6b81', true);
  } else {
    sfxAlert();
    spawnFloater(gx(hp.x), gx(hp.y) - 56, '⚠️ 라이벌 접근!', '#ffd166', true);
  }
  $('status').textContent = level === 2
    ? `⚠️⚠️ 라이벌이 ${letter(tgt)}집에 더 빨리 도착해요! 지금 바로 뺏어오세요!`
    : `⚠️ 라이벌이 ${letter(tgt)}집을 노려요! (${RIVALS[tier].icon} ${RIVALS[tier].name})`;
}
function beatPulse(since, at) {
  const d = since - at;
  if (d < 0 || d > 0.3) return 0;
  const k = 1 - d / 0.3; return k * k;
}
function updateDanger(dt, now) {
  if (timeLeft <= 10) {
    danger = true;
    const cyc = Math.max(0.5, 0.4 + timeLeft * 0.048);
    if (gameTime >= nextHeartbeat) { nextHeartbeat = gameTime + cyc; sfxHeart(); }
    if (timeLeft <= 5 && gameTime >= nextLast5) { nextLast5 = gameTime + 1.0; sfxLast5(); }
    const since = Math.max(0, cyc - (nextHeartbeat - gameTime));
    heartPulse = Math.min(1, Math.max(beatPulse(since, 0), beatPulse(since, 0.24) * 0.75));
  } else { danger = false; heartPulse = 0; nextHeartbeat = gameTime; nextTick = gameTime; nextLast5 = gameTime; }
}
function checkLeadChange(now) {
  if (mode !== 'battle') return;
  const curLeader = score > rivalScore ? 'me' : score < rivalScore ? 'rival' : null;
  if (curLeader && lastLeader && curLeader !== lastLeader) {
    if (curLeader === 'me') {
      spawnFloater(SIZE / 2, 210, '역전!! 🔥', '#ffe56b', true);
      spawnBurst(SIZE / 2, 240, '#ffe56b', 20, ['⚡', '🔥', '⭐']);
      flash = 0.3; flashColor = '255,225,120'; sfxReverseWin();
    } else {
      spawnFloater(SIZE / 2, 210, '역전당했다! ⚠️', '#ff6b81', true);
      flash = 0.25; flashColor = '255,50,90'; triggerShake(5, 180); sfxReverseLose();
    }
  }
  if (curLeader) lastLeader = curLeader;
}

/* ── 14. AI 점장 고스트 ─────────────────────────────────────── */
function ghostNodes() {
  const opt = getOptimal();
  const seq = [];
  opt.trips.forEach(trip => { trip.forEach(id => seq.push(id)); seq.push(0); });
  return seq;
}
function initGhost() {
  const seq = ghostNodes();
  ghost = { seq, idx: 0, x: map.p[0].x, y: map.p[0].y, waypoints: [], pauseUntil: performance.now() + 600, done: false, delivered: 0, target: null };
}
function updateGhost(dt, now) {
  if (!ghost || ghost.done) return;
  if (ghost.waypoints.length === 0) {
    if (now < ghost.pauseUntil) return;
    if (ghost.idx >= ghost.seq.length) {
      ghost.done = true;
      ghostRoutes[cur] = { nodes: ghost.seq.slice(), savedAt: Date.now() };
      save();
      return;
    }
    const node = ghost.seq[ghost.idx++];
    const t = map.p[node];
    const pts = [];
    pushWp(pts, { x: t.x, y: ghost.y });
    pushWp(pts, { x: t.x, y: t.y });
    while (pts.length && Math.abs(pts[0].x - ghost.x) < 1e-9 && Math.abs(pts[0].y - ghost.y) < 1e-9) pts.shift();
    ghost.waypoints = pts; ghost.target = node;
    return;
  }
  advance(ghost, PLAYER_SPEED * dt);
  if (ghost.waypoints.length === 0) {
    if (ghost.target > 0) ghost.delivered++;
    ghost.pauseUntil = now + (ghost.target > 0 ? 1000 : 300);
  }
}

/* ── 15. 강화 카드 3지선다 ──────────────────────────────────── */
let cardOffer = [];
function offerCards() {
  const pool = CARDS.filter(c => !hasCard(c.id));
  if (!pool.length) return false;
  // 3장 랜덤
  const shuffled = pool.slice();
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  cardOffer = shuffled.slice(0, Math.min(3, shuffled.length));
  const box = $('cardChoices'); box.innerHTML = '';
  cardOffer.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'card-choice'; b.dataset.card = c.id;
    b.innerHTML = `<span class="ci">${c.icon}</span><span class="cn">${c.name}</span><span class="cd">${c.desc}</span>`;
    b.addEventListener('click', () => chooseCard(c.id));
    box.appendChild(b);
  });
  $('cardModalSub').textContent = `스테이지 ${cur + 1} 클리어! 이번 챕터(${cardsChapter + 1}장) 동안 적용돼요.`;
  $('cardModal').hidden = false;
  sfxCard();
  return true;
}
function chooseCard(id) {
  if (!cardOffer.some(c => c.id === id)) return false;
  cards.push(id);
  $('cardModal').hidden = true;
  cardOffer = [];
  sfxCard();
  if (id === 'bigbag') { cap = baseCap + 1; }
  save();
  renderCardsInfo();
  updateStageUI();
  fxToast(`🃏 ${CARDS.find(c => c.id === id).name} 획득!`);
  return true;
}

/* ── 16. 컷신 (수령·배달·탈취) ──────────────────────────────── */
const CUT_W = 480, CUT_H = 216;
function startCut(type, now, data) {
  let mode, dur;
  if (data.miniBanner) { mode = 'mini'; dur = 280; }
  else if (data.special) { mode = 'full'; dur = type === 'deliver' ? 720 : 620; }
  else if (data.fast) { mode = 'short'; dur = type === 'deliver' ? 460 : 420; }
  else { mode = 'full'; dur = type === 'deliver' ? 720 : 620; }
  cut = { type, start: now, end: now + dur, dur, mode, data };
  cutLog.push({ type, dur, mode, special: !!data.special, fast: !!data.fast, miniBanner: !!data.miniBanner, apt: data.apt || 0, vip: !!data.vip, at: +gameTime.toFixed(2) });
  $('cutCaption').textContent = data.miniBanner ? '' : (data.caption || '');
  const el = $('cutscene');
  el.classList.toggle('short', mode === 'short');
  el.classList.toggle('mini', mode === 'mini');
  el.hidden = false;
  sfxBtn();
  drawCut(now);
}
function finishCut(now) {
  if (!cut) return;
  cut = null;
  $('cutscene').hidden = true;
  const fn = afterCut; afterCut = null;
  if (fn) fn(now);
}
function finishCutEarly() { if (cut) finishCut(performance.now()); }
function drawCut(now) {
  if (!cut) return;
  const p = cut.freezeP != null ? cut.freezeP : Math.max(0, Math.min(1, (now - cut.start) / (cut.end - cut.start)));
  const c = cctx; c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, CUT_W, CUT_H);
  if (cut.type === 'pickup') drawCutPickup(c, p, now);
  else if (cut.type === 'steal') drawCutSteal(c, p, now);
  else drawCutDeliver(c, p, now);
  const d = cut.data;
  if (cut.mode === 'mini') {
    c.fillStyle = 'rgba(6,8,22,0.35)'; c.fillRect(0, 0, CUT_W, CUT_H);
    pixText(c, d.stamp, CUT_W / 2, CUT_H / 2, d.stampColor || '#7cffb2', 46, 'center', '#0a0c1a');
  } else if (p >= 0.72) {
    // 스탬프
    const sc = Math.min(30, Math.round(340 / Math.max(6, d.stamp.length) * 1.1));
    c.save(); c.translate(CUT_W / 2, 30); c.rotate(-0.05);
    pixText(c, d.stamp, 0, 0, d.stampColor || '#7cffb2', sc, 'center', '#0a0c1a');
    c.restore();
  }
}
function drawCutPickup(c, p, now) {
  if (!drawFull(c, 'pixel_shop_bg', 0, 0, CUT_W, CUT_H)) { c.fillStyle = '#1a1740'; c.fillRect(0, 0, CUT_W, CUT_H); }
  c.fillStyle = 'rgba(8,6,24,0.16)'; c.fillRect(0, 168, CUT_W, 48);
  const lift = p < 0.22 ? Math.round(Math.sin(p / 0.22 * Math.PI) * 4) : 0;
  const throwing = p >= 0.30 && p < 0.62;
  // 사장님 (25×48 → ×3)
  if (throwing) drawSpr(c, 'owner_throw', 128, 196 - 144 - lift - (p < 0.46 ? Math.round(Math.sin((p - 0.30) / 0.16 * Math.PI) * 4) : 0), 0, 3);
  else drawSpr(c, 'owner_hold', 132, 196 - 144 - lift, 0, 3);
  // 라이더 (56×59 → ×3)
  const bob = p > 0.56 && p < 0.88 ? Math.floor(now / 110) % 2 : 0;
  drawSpr(c, 'rider_catch', 284, 196 - 177 - bob, 0, 3);
  // 치킨 박스 포물선
  let bx = null, by = null;
  if (p < 0.30) { bx = 168; by = 116 - lift; }
  else if (p < 0.60) { const q = (p - 0.30) / 0.30; bx = 176 + (306 - 176) * q; by = 104 + (92 - 104) * q - Math.sin(q * Math.PI) * 54; }
  else if (p < 0.88) { bx = 306; by = 90 - bob; }
  if (bx !== null) {
    c.fillStyle = '#f4a261'; c.fillRect(Math.round(bx), Math.round(by), 28, 22);
    c.fillStyle = '#fff3b0'; c.fillRect(Math.round(bx) + 3, Math.round(by) + 3, 22, 8);
    c.fillStyle = '#9d1f2c'; c.fillRect(Math.round(bx) + 12, Math.round(by), 4, 22);
  }
  if (p >= 0.60) {
    const spin = Math.floor(now / 60);
    for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#ffd166' : '#fff3b0'; c.fillRect(330 + ((spin * 7 + k * 13) % 86), 60 + ((spin * 5 + k * 17) % 70), 3, 3); }
    pixText(c, `x${cut.data.count}`, 404, 100, '#ffd166', 30, 'center', '#0a0c1a');
  }
  if (p >= 0.55) spawnFxFrameOnly(c, 'fx_pickup', p, 240, 96);
}
function spawnFxFrameOnly(c, name, p, cx, cy) {
  const im = IMG[name], meta = SPR_META[name];
  if (!ready(im) || !meta) return;
  const fw = im.naturalWidth / meta.frames, fh = im.naturalHeight;
  const fr = Math.min(meta.frames - 1, Math.floor(p * meta.frames));
  c.drawImage(im, fr * fw, 0, fw, fh, Math.round(cx - fw), Math.round(cy - fh), fw * 2, fh * 2);
}
function drawCutDeliver(c, p, now) {
  const d = cut.data;
  const isApt = !!d.apt;
  if (!drawFull(c, isApt ? 'pixel_apt_bg' : 'pixel_door_bg', 0, 0, CUT_W, CUT_H)) { c.fillStyle = '#141233'; c.fillRect(0, 0, CUT_W, CUT_H); }
  if (isApt) {
    c.fillStyle = 'rgba(6,10,26,0.15)'; c.fillRect(0, 0, CUT_W, CUT_H);
    pixText(c, 'APT ' + d.apt, 46, 22, '#7cffb2', 16, 'left', '#0a0c1a');
  }
  // 손님 6종 — 프레임 0-2 보통 표정 / 3-5 환한 웃음 (32×48 → ×4)
  const custName = 'cust_' + (d.cust || 'student');
  const happy = p >= 0.50;
  const cf = (happy ? 3 : 0) + (Math.floor(now / 166) % 3);
  const rise = happy ? 0 : Math.round((1 - Math.min(1, p / 0.35)) * 8);
  c.fillStyle = 'rgba(8,6,24,0.25)'; c.fillRect(70, 196, 140, 10);
  drawSpr(c, custName, 76, 196 - 192 + rise, cf, 4);
  // 라이더 (56×59 → ×2.5→ ×3)
  const rx = p < 0.2 ? Math.round((1 - Math.pow(1 - p / 0.2, 3)) * 160 + 284) : 284;
  const bounce = p >= 0.2 ? Math.floor((now / 110) % 2) : 0;
  drawSpr(c, 'rider_catch', Math.min(rx, 290), 196 - 177 - bounce, 0, 3);
  if (p < 0.26) pixText(c, 'SKRR!', 360, 56, '#fff', 20, 'center', '#0a0c1a');
  // 초인종 링
  if (p >= 0.18 && p < 0.52) {
    const q = (p - 0.18) / 0.34;
    for (let k = 0; k < 3; k++) {
      const rr = 6 + ((q * 30 + k * 10) % 32);
      c.strokeStyle = k % 2 ? '#ffd166' : '#fff3b0'; c.lineWidth = 2;
      c.beginPath(); c.arc(232, 72, rr, -0.9, 0.9); c.stroke();
    }
    if (Math.floor(now / 90) % 2 === 0) pixText(c, 'DING DONG', 252, 34, '#ffe8b0', 13, 'center', '#0a0c1a');
  }
  // 박스 포물선
  if (p >= 0.30 && p < 0.58) {
    const q = Math.min(1, (p - 0.30) / 0.28);
    const bx = 300 + (150 - 300) * q, by = 108 + (128 - 108) * q - Math.sin(q * Math.PI) * 48;
    c.fillStyle = '#f4a261'; c.fillRect(Math.round(bx), Math.round(by), 26, 20);
    c.fillStyle = '#fff3b0'; c.fillRect(Math.round(bx) + 3, Math.round(by) + 3, 20, 7);
  }
  if (p >= 0.50) spawnFxFrameOnly(c, 'fx_deliver', p, 220, 112);
  // 하트
  if (p >= 0.58 && p < 0.95) {
    const q = (p - 0.58) / 0.37, t0 = Math.floor(now / 70);
    for (let k = 0; k < 3; k++) pixText(c, k % 2 ? '♥' : '★', 120 + k * 70 + ((t0 * 5 + k * 11) % 30) - 15, Math.round(120 - q * 50 - k * 8), k % 2 ? '#ff6b81' : '#ffd166', 20, 'center', '#0a0c1a');
  }
}
function drawCutSteal(c, p, now) {
  if (!drawFull(c, 'pixel_shop_bg', 0, 0, CUT_W, CUT_H)) { c.fillStyle = '#0d1030'; c.fillRect(0, 0, CUT_W, CUT_H); }
  c.fillStyle = 'rgba(8,6,24,0.42)'; c.fillRect(0, 0, CUT_W, CUT_H);
  const sc = Math.max(0, Math.min(1, (p - 0.06) / 0.58));
  const rx = 110 + sc * 300;
  drawSpr(c, 'map_rival_' + (['easy', 'rush', 'block'][tier] || 'easy'), rx, 120, Math.floor(now / 90) % 4 + 8, 5);
  const shakeX = p < 0.65 ? Math.round(Math.sin(now / 28) * 3) : 0;
  drawSpr(c, 'rider_shock', 30 + shakeX, 196 - 144, 0, 3);
  if (p < 0.75 && Math.floor(now / 90) % 2 === 0) pixText(c, '!!', 120, 70, '#ff6b81', 40, 'center', '#0a0c1a');
  if (p >= 0.55) spawnFxFrameOnly(c, 'fx_rival', p, 240, 92);
}

/* ── 17. 미니게임 공통 ──────────────────────────────────────── */
function hideMiniDom() {
  $('dashGame').hidden = true; $('fryGame').hidden = true; $('elevGame').hidden = true;
}
function canStartMini(kind) {
  if (!miniOn || state !== 'playing' || cut || mini) return false;
  if (miniCount[kind] >= 1) return false;
  if (n <= 5 && kind !== 'dash' && (miniCount.fry + miniCount.elev) >= 1) return false;
  return true;
}
function stepMini(dt, now) {
  if (!mini) return;
  if (mini.kind === 'dash') stepDash(dt, now);
  else if (mini.kind === 'fry') stepFry(dt, now);
  else if (mini.kind === 'elev') stepElev(dt, now);
}
function drawMini(now) {
  if (!mini) return;
  if (mini.kind === 'dash') drawDash(now);
  else if (mini.kind === 'fry') drawFry(now);
  else if (mini.kind === 'elev') drawElev(now);
}

/* ── 17-1. 질주 30초 (4차선 · dash_*) ───────────────────────── */
const DASH_LANEX = [156.5, 201.5, 246.5, 291.5];
const DASH_PY = 344;
const DASH_DUR = 30;
function maybeStartDash(targetNode, now) {
  if (!canStartMini('dash')) return false;
  if (now < miniCooldownUntil) return false;
  const hp = map.p[targetNode];
  const d = Math.abs(hp.x - player.x) + Math.abs(hp.y - player.y);
  const o = targetNode > 0 ? orders[targetNode] : null;
  const isExp = !!(o && o.express && o.expState === 'live');
  if (!(isExp || (d >= 4 && myDeliveries >= 1))) return false;
  startDash(targetNode, now);
  return true;
}
function startDash(targetNode, now) {
  mini = {
    kind: 'dash', start: now, end: now + DASH_DUR * 1000, t: 0, lane: 1, laneF: 1, scroll: 0,
    obs: [], coins: [], nextRow: 150, hits: 0, invuln: 0, nearStreak: 0, nearCd: 0,
    dscore: 0, coinN: 0, nearN: 0, boostUntil: 0, boostReady: 0, hitAt: -1e9, fx: [], targetNode
  };
  $('dashGame').hidden = false;
  updateDashHud();
  sfxBoost();
  drawDash(now);
}
function updateDashHud() {
  if (!mini || mini.kind !== 'dash') return;
  $('dashHud').textContent = `💥${mini.hits} · 🪙${mini.coinN} · 🎯${mini.nearN}`;
  const left = Math.max(0, (mini.end - performance.now()) / (mini.end - mini.start));
  $('dashBar').style.width = (left * 100).toFixed(1) + '%';
}
function dashMove(dir) {
  if (!mini || mini.kind !== 'dash') return;
  const nl = Math.max(0, Math.min(3, mini.lane + dir));
  if (nl !== mini.lane) { mini.lane = nl; sfxSelect(nl + 1); }
}
function dashBoost() {
  if (!mini || mini.kind !== 'dash') return false;
  const now = performance.now();
  if (now < mini.boostReady || now < mini.boostUntil) return false;
  mini.boostUntil = now + 1200; mini.boostReady = now + 3000;
  sfxBoost();
  mini.fx.push({ text: '부스트!!', color: '#7dd3fc', born: now });
  return true;
}
function spawnDashRow() {
  const lanes = [0, 1, 2, 3];
  for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
  const blocks = Math.random() < 0.55 ? 2 : 1;
  const blocked = lanes.slice(0, blocks), free = lanes.slice(blocks);
  const bigKinds = ['car', 'truck', 'bus'], smallKinds = ['cone', 'barrier', 'pothole'];
  for (const l of blocked) {
    const big = Math.random() < 0.5;
    const kind = big ? bigKinds[Math.floor(Math.random() * bigKinds.length)] : smallKinds[Math.floor(Math.random() * smallKinds.length)];
    mini.obs.push({ lane: l, kind, big, y: big ? -44 : -18, near: false });
  }
  for (const l of free) {
    if (Math.random() < 0.34) mini.coins.push({ lane: l, y: -10, taken: false, drift: 0 });
  }
}
function stepDash(dt, now) {
  if (now >= mini.end) { finishDash(true, now); return; }
  mini.t = (now - mini.start) / 1000;
  let spd = 160 + 120 * Math.min(1, mini.t / DASH_DUR);
  if (now < mini.boostUntil) spd *= 1.35;
  mini.spd = spd;
  mini.scroll += spd * dt;
  // 차선 이동 80ms
  const k = Math.min(1, dt / 0.08);
  mini.laneF += (mini.lane - mini.laneF) * Math.min(1, k * 1.6);
  if (Math.abs(mini.lane - mini.laneF) < 0.02) mini.laneF = mini.lane;
  while (mini.scroll >= mini.nextRow && mini.t < DASH_DUR - 1.2) {
    spawnDashRow();
    mini.nextRow += 118 + Math.random() * 70;
  }
  // 충돌·니어미스 판정은 논리 차선(80ms 이동 완료 기준)으로 — 차선 변경 중 억울한 충돌 방지
  const myX = DASH_LANEX[mini.lane];
  const boosting = now < mini.boostUntil;
  for (let i = mini.obs.length - 1; i >= 0; i--) {
    const o = mini.obs[i];
    o.y += spd * dt;
    if (o.y > 480) { mini.obs.splice(i, 1); continue; }
    const ox = DASH_LANEX[o.lane];
    const ow = o.big ? 18 : 16, oh = o.big ? 30 : 10;
    // 부스트 중 앞 장애물 박살
    if (boosting && Math.abs(ox - myX) < 28 && o.y < DASH_PY && o.y > DASH_PY - 120) {
      mini.dscore += 50; mini.fx.push({ text: '+50 💥', color: '#ffd166', born: now });
      sfxCrash();
      mini.obs.splice(i, 1); continue;
    }
    const dx = Math.abs(ox - myX), dy = Math.abs(o.y - DASH_PY);
    if (dx < ow + 12 && dy < oh + 13) {
      if (now > mini.invuln) {
        mini.hits++; mini.invuln = now + 900; mini.hitAt = now;
        mini.dscore -= 100;
        mini.fx.push({ text: '끼이익! 💥 -100', color: '#ff6b81', born: now });
        sfxCrash();
        const fr = $('dashFrame'); fr.classList.remove('shake'); void fr.offsetWidth; fr.classList.add('shake');
      }
    } else if (!o.near && !o.big && dy < 26 && dx < ow + 12 + 44 && dx >= ow + 12 && now > mini.nearCd) {
      o.near = true; mini.nearCd = now + 650; mini.nearStreak = Math.min(5, mini.nearStreak + 1); mini.nearN++;
      const gain = 50 * mini.nearStreak;
      mini.dscore += gain;
      mini.fx.push({ text: `아슬! +${gain}`, color: '#7dd3fc', born: now });
      sfxNearMiss();
    } else if (!o.near && o.big && dy < 30 && dx < ow + 12 + 44 && dx >= ow + 12 && now > mini.nearCd) {
      o.near = true; mini.nearCd = now + 650; mini.nearStreak = Math.min(5, mini.nearStreak + 1); mini.nearN++;
      const gain = 50 * mini.nearStreak;
      mini.dscore += gain;
      mini.fx.push({ text: `아슬! +${gain}`, color: '#7dd3fc', born: now });
      sfxNearMiss();
    }
  }
  for (let i = mini.coins.length - 1; i >= 0; i--) {
    const c = mini.coins[i];
    c.y += spd * dt;
    if (c.y > 470) { mini.coins.splice(i, 1); continue; }
    const cx = DASH_LANEX[c.lane];
    if (hasCard('magnet') && Math.abs(c.y - DASH_PY) < 110) {
      // 코인 자석: 플레이어 차선으로 끌려옴
      c.x = cx + (myX - cx) * Math.min(1, (110 - Math.abs(c.y - DASH_PY)) / 110);
    }
    const ccx = c.x != null ? c.x : cx;
    if (Math.abs(c.y - DASH_PY) < 26 && Math.abs(ccx - myX) < 26) {
      mini.coinN++; mini.dscore += 20;
      mini.fx.push({ text: '🪙 +20', color: '#ffd166', born: now });
      sfxCoin();
      mini.coins.splice(i, 1);
    }
  }
  if (mini.hits >= 3) { finishDash(false, now); return; }
  mini.fx = mini.fx.filter(f => now - f.born < 900);
  updateDashHud();
}
function finishDash(timeUp, now) {
  const d = mini; mini = null; $('dashGame').hidden = true;
  miniCount.dash++; miniCooldownUntil = now + 5000;
  const success = timeUp && d.hits <= 2;
  const total = d.dscore + (success ? 500 : 0);
  score += total;
  if (success) { sessionTip += 300; turboUntil = gameTime + 2.5; turboMult = 2.0; }
  miniLog.push({ kind: 'dash', hits: d.hits, coins: d.coinN, nearmiss: d.nearN, score: total, success });
  spawnFloater(SIZE / 2, 180, success ? `⚡ 질주 완주! +${total}점 · 팁 +300원 · 터보!` : `💥 질주 종료! +${total}점`, success ? '#ffe56b' : '#ff8fa3', true);
  if (success) { sfxTurbo(); flash = 0.25; flashColor = '255,215,90'; }
  else sfxLose();
  $('status').textContent = success ? `⚡ 질주 성공! 충돌 ${d.hits}회 · 니어미스 ${d.nearN} · 코인 ${d.coinN} — 터보 2.5초!` : `😵 질주 실패… 충돌 ${d.hits}회! 점수 +${total}`;
  updateHUD();
}
function drawDash(now) {
  const c = dctx, W = 448, H = 448;
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#141a3a'; c.fillRect(0, 0, W, H);
  const scroll = mini.scroll;
  // 도로 (192×128 세로 타일링) 가운데 x=128..320
  const road = 'dash_road_' + dashRoadKind;
  const ro = scroll % 128;
  for (let y = -128 + ro; y < H; y += 128) {
    if (!drawFull(c, road, 128, Math.round(y), 192, 128)) { c.fillStyle = '#23253c'; c.fillRect(128, Math.round(y), 192, 128); }
  }
  // 길가 스트립 128×256, 좌측(도로가 오른쪽) / 우측은 가로 반전
  const side = 'dash_side_' + dashSideKind;
  const so = scroll % 256;
  for (let y = -256 + so; y < H; y += 256) {
    const yy = Math.round(y);
    if (!drawFull(c, side, 0, yy, 128, 256)) { c.fillStyle = '#1b2244'; c.fillRect(0, yy, 128, 256); }
    const im = IMG[side];
    if (ready(im)) {
      c.save(); c.translate(W, yy); c.scale(-1, 1); c.drawImage(im, 0, 0, 128, 256); c.restore();
    } else c.fillStyle = '#1b2244', c.fillRect(320, yy, 128, 256);
  }
  // 도로 가장자리 경계
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(128, 0, 3, H); c.fillRect(317, 0, 3, H);
  // 장애물
  for (const o of mini.obs) {
    const x = DASH_LANEX[o.lane] - 24;
    if (o.big) {
      const fr = now < mini.invuln + 0 ? Math.floor(now / 125) % 2 : Math.floor(now / 125) % 2;
      drawSpr(c, 'dash_obs_' + o.kind, x, Math.round(o.y - 40), fr, 1);
    } else {
      drawSpr(c, 'dash_obs_' + o.kind, x, Math.round(o.y - 16), 0, 1);
    }
  }
  // 코인
  for (const co of mini.coins) {
    const cx = Math.round((co.x != null ? co.x : DASH_LANEX[co.lane]));
    const cy = Math.round(co.y);
    c.fillStyle = '#ffd166'; c.fillRect(cx - 6, cy - 6, 12, 12);
    c.fillStyle = '#fff3b0'; c.fillRect(cx - 3, cy - 4, 4, 8);
    c.fillStyle = '#b8860b'; c.fillRect(cx + 3, cy - 6, 3, 12); c.fillRect(cx - 6, cy + 3, 12, 3);
  }
  // 플레이어
  const myX = DASH_LANEX[mini.laneF] != null ? DASH_LANEX[mini.laneF] : DASH_LANEX[mini.lane];
  let fr;
  const boosting = now < mini.boostUntil;
  if (boosting) fr = 8 + (Math.floor(now / 66) % 2);
  else if (now - mini.hitAt < 420) fr = 10 + (Math.floor((now - mini.hitAt) / 120) % 2);
  else if (mini.laneF < mini.lane - 0.05) fr = 4 + (Math.floor(now / 80) % 2);
  else if (mini.laneF > mini.lane + 0.05) fr = 6 + (Math.floor(now / 80) % 2);
  else fr = Math.floor(now / 90) % 4;
  // 차선 이동 보간
  const px2 = ((mini.laneF % 1) === 0) ? myX : (DASH_LANEX[Math.floor(mini.laneF)] + (DASH_LANEX[Math.min(3, Math.floor(mini.laneF) + 1)] - DASH_LANEX[Math.floor(mini.laneF)]) * (mini.laneF % 1));
  const blink = now < mini.invuln && Math.floor(now / 70) % 2 === 0;
  if (!blink) drawSpr(c, 'dash_player', Math.round(px2 - 24), DASH_PY - 42, fr, 1);
  if (boosting) {
    c.fillStyle = 'rgba(125,211,252,0.55)';
    for (let k = 0; k < 6; k++) c.fillRect(140 + k * 30, 50 + ((now / 3 + k * 57) % 380), 3, 40);
  }
  // fx 텍스트
  for (const f of mini.fx) {
    const a = 1 - Math.min(1, (now - f.born) / 900);
    c.globalAlpha = a;
    pixText(c, f.text, 224, 280 - (now - f.born) * 0.04, f.color, 18, 'center', '#0a0c1a');
    c.globalAlpha = 1;
  }
  // 속도계
  pixText(c, `${Math.round(mini.spd)} km/h`, 224, 424, '#cfe0ff', 14, 'center', '#0a0c1a');
}

/* ── 17-2. 치킨 튀기기 (fry_*) ──────────────────────────────── */
function startFry(now, fromRefill = false) {
  mini = {
    kind: 'fry', start: now, end: now + 25000, idx: 0, holding: false, fill: 0, refill: !!fromRefill,
    states: [null, null, null], phase: 'cook', burnt: 0, golden: 0, under: 0, rawN: 0,
    packAt: 0, loopAt: 0, msg: '', msgAt: 0, score: 0
  };
  $('fryGame').hidden = false;
  $('fryHud').textContent = '조각 1/3';
  $('fryBar').style.width = '100%';
  sfxSelect(1);
  drawFry(now);
}
function fryEval(fill) {
  const gLo = hasCard('golden') ? 70 : 75, gHi = hasCard('golden') ? 92 : 90;
  if (fill > gHi) return 3;             // 탐
  if (fill >= gLo) return 2;            // 황금
  if (fill >= 60) return 1;             // 덜익음
  return 0;                             // 생
}
function fryDown(now) {
  if (!mini || mini.kind !== 'fry' || mini.phase !== 'cook' || mini.holding || mini.idx >= 3) return;
  mini.holding = true; mini.loopAt = 0; sfxFryLoop();
}
function fryUp(now) {
  if (!mini || mini.kind !== 'fry' || !mini.holding) return;
  mini.holding = false;
  const st = fryEval(mini.fill);
  mini.states[mini.idx] = st;
  if (st === 3) { mini.burnt++; sfxBurnt(); mini.msg = '탄 냄새… 😵'; }
  else if (st === 2) { mini.golden++; sfxGolden(); mini.msg = '황금! 완벽! ✨'; }
  else if (st === 1) { mini.under++; sfxFryUnder(); mini.msg = '덜 익음… 그럭저럭!'; }
  else { mini.rawN++; sfxElevWrong(); mini.msg = '생고기… 🐔'; }
  mini.msgAt = now; mini.fill = 0; mini.idx++;
  $('fryHud').textContent = mini.idx >= 3 ? '포장!' : `조각 ${mini.idx + 1}/3`;
  if (mini.burnt >= 2) { finishFry(false, now); return; }
  if (mini.idx >= 3) { mini.phase = 'pack'; mini.packAt = now + 500; sfxPack(); }
}
function stepFry(dt, now) {
  if (now >= mini.end && mini.phase !== 'pack') { finishFry(false, now); return; }
  if (mini.phase === 'cook' && mini.holding) {
    mini.fill = Math.min(100, mini.fill + dt * (100 / 3));   // 3초에 100
    if (now >= mini.loopAt) { mini.loopAt = now + 130; sfxFryLoop(); }
    if (mini.fill >= 100) { mini.fill = 100; mini.holding = false; fryUp(now); }
  }
  if (mini && mini.kind === 'fry' && mini.phase === 'pack' && now >= mini.packAt) finishFry(true, now);
  if (!mini || mini.kind !== 'fry') return;
  const left = Math.max(0, 1 - (now - mini.start) / (mini.end - mini.start));
  $('fryBar').style.width = (left * 100).toFixed(1) + '%';
}
function finishFry(packed, now) {
  const d = mini; mini = null; $('fryGame').hidden = true;
  miniCount.fry++; miniCooldownUntil = now + 5000;
  const success = packed && d.burnt <= 1;
  const total = d.golden * 300 + d.under * 150 + (success ? 200 : 0);
  score += total;
  if (success) { sessionTip += 300; turboUntil = gameTime + 2.5; turboMult = 2.0; }
  miniLog.push({ kind: 'fry', states: d.states.slice(), golden: d.golden, burnt: d.burnt, score: total, success });
  spawnFloater(SIZE / 2, 180, success ? `🍗 황금 치킨 완성! +${total}점 · 팁 +300원 · 터보!` : `😵 튀김 실패… +${total}점`, success ? '#ffe56b' : '#ff8fa3', true);
  if (success) { sfxTurbo(); flash = 0.22; flashColor = '255,215,90'; } else sfxLose();
  $('status').textContent = success ? `🍗 튀김 성공! 황금 ${d.golden}조각 · +${total}점 · 터보 2.5초!` : `😵 튀김 실패! 탄 조각 ${d.burnt}개… +${total}점`;
  updateHUD();
  // 치킨집 재수령 중 발동한 미니게임이면, 끝난 뒤 실제 치킨 수령 컷신으로 이어감
  if (d.refill && state === 'playing' && !cut) runPickupCut(performance.now());
}
function drawFry(now) {
  const c = fctx;
  c.imageSmoothingEnabled = false;
  if (!drawFull(c, 'fry_bg', 0, 0, 448, 448)) { c.fillStyle = '#2a1c14'; c.fillRect(0, 0, 448, 448); }
  // 기름솥: 슬롯 (160,214) 128×96, 6프레임@12fps
  drawSpr(c, 'fry_pot', 160, 214, Math.floor(now / 1000 * 12) % 6, 1);
  const gLo = hasCard('golden') ? 70 : 75, gHi = hasCard('golden') ? 92 : 90;
  // 닭다리 3조각 — 배경 선반을 가리는 어두운 패널
  c.fillStyle = 'rgba(10,8,20,0.78)'; c.fillRect(52, 92, 344, 86);
  c.strokeStyle = '#ffd166'; c.lineWidth = 2; c.strokeRect(52, 92, 344, 86);
  const slots = [[96, 112], [200, 112], [304, 112]];
  for (let i = 0; i < 3; i++) {
    let st;
    if (mini.phase === 'pack') st = mini.states[i] != null ? mini.states[i] : 0;
    else if (i < mini.idx) st = mini.states[i] != null ? mini.states[i] : 0;
    else if (i === mini.idx) st = mini.holding ? fryEval(mini.fill) : 0;
    else st = 0;
    const [sx, sy] = slots[i];
    if (i === mini.idx && mini.phase === 'cook') {
      const wob = mini.holding ? Math.round(Math.sin(now / 40) * 1.5) : 0;
      c.strokeStyle = '#ffd166'; c.lineWidth = 3; c.strokeRect(sx - 26, sy - 6 + wob, 52, 60);
    }
    drawSpr(c, 'fry_chicken', sx, sy + (i === mini.idx && mini.holding ? Math.round(Math.sin(now / 40) * 2) : 0), st, 1);
    if (i < mini.idx || mini.phase === 'pack') {
      pixText(c, st === 2 ? '★황금' : st === 3 ? '탐' : st === 1 ? '덜' : '생', sx, sy + 56, st === 2 ? '#ffd166' : st === 3 ? '#8b5a3c' : '#cbd5e1', 12, 'center', '#0a0c1a');
    }
  }
  // 게이지 160×24: 황금 구간 + 바늘
  const bx = 144, by = 388;
  c.fillStyle = 'rgba(10,8,20,0.72)'; c.fillRect(132, 380, 184, 40);
  const inGold = mini.holding && mini.fill >= gLo && mini.fill <= gHi;
  drawSpr(c, 'fry_gauge', bx, by, inGold ? 1 : 0, 1);
  // 트랙 x8..x151 (상대 0..143)
  const gx0 = bx + 8, gw = 143;
  c.fillStyle = 'rgba(255,209,102,0.35)'; c.fillRect(Math.round(gx0 + gw * gLo / 100), by + 5, Math.round(gw * (gHi - gLo) / 100), 14);
  c.strokeStyle = '#fff3b0'; c.lineWidth = 1; c.strokeRect(Math.round(gx0 + gw * gLo / 100), by + 5, Math.round(gw * (gHi - gLo) / 100), 14);
  if (mini.phase === 'cook') {
    const mx = Math.round(gx0 + gw * mini.fill / 100);
    c.fillStyle = mini.fill > gHi ? '#ff5d5d' : mini.fill >= gLo ? '#fff' : '#7dd3fc';
    c.fillRect(mx - 2, by + 1, 4, 22);
  }
  // 안내 문구
  if (mini.phase === 'cook') {
    if (!mini.holding && now - mini.msgAt > 900) pixText(c, `조각 ${mini.idx + 1}/3 — 꾹 눌러 튀기고 황금 구간( ${gLo}~${gHi}% )에서 떼기!`, 224, 356, '#ffe8b0', 13, 'center', '#0a0c1a');
    else if (mini.holding) pixText(c, `${Math.round(mini.fill)}%`, 224, 356, inGold ? '#ffd166' : '#7dd3fc', 20, 'center', '#0a0c1a');
    if (now - mini.msgAt <= 900) pixText(c, mini.msg, 224, 130, '#fff', 20, 'center', '#0a0c1a');
  } else {
    pixText(c, '포장 완료! 🍗📦', 224, 300, '#ffd166', 26, 'center', '#0a0c1a');
  }
}

/* ── 17-3. 아파트 엘리베이터 (elev_*) ───────────────────────── */
const ELEV_FLOORS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
function startElev(node, now) {
  const target = 8 + ((cur * 5 + 3 + node * 2) % 12);
  const stops = [];
  const s1 = Math.max(2, Math.round(target * 0.4)), s2 = Math.round(target * 0.72);
  if (s1 < target) stops.push(s1);
  if (s2 < target && s2 !== s1) stops.push(s2);
  mini = {
    kind: 'elev', start: now, end: now + 20000, phase: 'lobby', phaseAt: now, floor: 1, floorFloat: 1,
    target, stops, stopsDone: 0, wrong: 0, lockUntil: 0, stop: null, taps: 0, side: 0, need: 0,
    msg: '문이 열려요…', msgAt: 0, node, after: null, doorOpen: 0
  };
  mini.after = () => { deliverByPlayer(node, performance.now()); };
  buildElevPanel();
  $('elevGame').hidden = false;
  $('elevHud').textContent = `목표 ${target}층`;
  $('elevBar').style.width = '100%';
  sfxDoorClose();
  drawElev(now);
}
function buildElevPanel() {
  const box = $('elevPanel'); box.innerHTML = '';
  ELEV_FLOORS.forEach((fl, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = fl; b.dataset.floor = fl;
    b.addEventListener('click', () => elevPress(i));
    box.appendChild(b);
  });
}
function elevPress(i) {
  if (!mini || mini.kind !== 'elev') return;
  const now = performance.now();
  if (mini.phase !== 'cab' || now < mini.lockUntil) return;
  const fl = ELEV_FLOORS[i];
  if (fl === mini.target) {
    mini.phase = 'riding'; mini.phaseAt = now; mini.floorFloat = 1; mini.stopsDone = 0; mini.doorOpen = 0;
    mini.msg = '상승 중! 정차 중 문 닫기를 탭!'; mini.msgAt = now;
    sfxElevPress(); sfxDoorClose();
  } else {
    mini.wrong++; mini.lockUntil = now + 500;
    sfxElevWrong();
    mini.msg = `틀린 층! 목표는 ${mini.target}층`; mini.msgAt = now;
  }
}
function elevClose() {
  if (!mini || mini.kind !== 'elev') return;
  const now = performance.now();
  if (mini.phase === 'stop') {
    if (now <= mini.stop.cancelUntil) {
      mini.phase = 'riding'; mini.stopsDone++;
      const fl = mini.stop.floor; mini.stop = null;
      sfxDoorClose();
      mini.msg = '문 닫힘! 정차 취소! 🎯'; mini.msgAt = now;
    }
  } else if (mini.phase === 'cab') {
    sfxUndo(); mini.msg = '먼저 목표 층을 누르세요!'; mini.msgAt = now;
  } else if (mini.phase === 'stop') {
    sfxUndo();
  }
}
function elevStairs() {
  if (!mini || mini.kind !== 'elev') return;
  if (mini.phase !== 'cab' && mini.phase !== 'lobby') return;
  const now = performance.now();
  mini.phase = 'stairs'; mini.phaseAt = now; mini.stairs = true;
  mini.need = (mini.target - 1) * (hasCard('legs') ? 3 : 4);
  mini.taps = 0; mini.side = 0;
  mini.msg = '← → 번갈아 연타! 계단 완주 보너스 +200!'; mini.msgAt = now;
  sfxSelect(1);
}
function elevTapSide(s) {
  if (!mini || mini.kind !== 'elev' || mini.phase !== 'stairs') return;
  if (s !== mini.side) { sfxUndo(); return; }
  mini.taps++; mini.side = 1 - mini.side;
  sfxStairs(s);
  if (mini.taps >= mini.need) finishElev(true, performance.now(), true);
}
function stepElev(dt, now) {
  if (now >= mini.end) { finishElev(false, now); return; }
  const t = (now - mini.start) / 1000;
  if (mini.phase === 'lobby') {
    mini.doorOpen = Math.min(1, (now - mini.phaseAt) / 800);
    if (now - mini.phaseAt >= 900) {
      mini.phase = 'cab'; mini.phaseAt = now; mini.doorOpen = 1;
      mini.msg = '목표 층 버튼을 누르세요!'; mini.msgAt = now;
    }
  } else if (mini.phase === 'cab') {
    mini.doorOpen = Math.max(0, 1 - (now - mini.phaseAt - 900) / 300);
  } else if (mini.phase === 'riding') {
    mini.doorOpen = 0;
    const rideDur = 5.5;   // 초
    mini.floorFloat += dt * (mini.target - 1) / rideDur;
    const nf = Math.floor(mini.floorFloat);
    if (nf !== mini.floor) { mini.floor = nf; sfxFloorPass(); }
    if (mini.stopsDone < mini.stops.length && mini.floorFloat >= mini.stops[mini.stopsDone]) {
      mini.phase = 'stop'; mini.phaseAt = now;
      mini.stop = { until: now + 1500, cancelUntil: now + 500, floor: mini.stops[mini.stopsDone] };
      mini.floor = mini.stop.floor; mini.floorFloat = mini.stop.floor;
      mini.msg = '정차! 문 닫기를 0.5초 안에 탭!'; mini.msgAt = now;
      sfxElevArrive();
    } else if (mini.floorFloat >= mini.target) {
      mini.floorFloat = mini.target; mini.floor = mini.target;
      mini.phase = 'arrive'; mini.phaseAt = now;
      mini.msg = '도착!'; mini.msgAt = now;
      sfxElevArrive();
    }
  } else if (mini.phase === 'stop') {
    if (now >= mini.stop.until) {
      mini.phase = 'riding'; mini.stopsDone++; mini.stop = null;
      mini.msg = '출발!'; mini.msgAt = now; sfxDoorClose();
    }
  } else if (mini.phase === 'arrive') {
    mini.doorOpen = Math.min(1, (now - mini.phaseAt) / 500);
    if (now - mini.phaseAt >= 600) { finishElev(true, now); return; }
  }
  if (!mini || mini.kind !== 'elev') return;
  const left = Math.max(0, 1 - (now - mini.start) / (mini.end - mini.start));
  $('elevBar').style.width = (left * 100).toFixed(1) + '%';
  $('elevHud').textContent = mini.stairs ? `계단 ${Math.min(mini.need, mini.taps)}/${mini.need}` : `목표 ${mini.target}층 · 현재 ${mini.floor}층`;
  [...$('elevPanel').children].forEach((b, i) => b.classList.toggle('on', ELEV_FLOORS[i] === mini.target && mini.phase !== 'cab'));
}
function finishElev(ok, now, stairs) {
  const d = mini; mini = null; $('elevGame').hidden = true;
  miniCount.elev++; miniCooldownUntil = now + 5000;
  const remain = Math.max(0, (d.end - now) / 1000);
  const bonus = ok ? Math.floor(remain * 50) + (stairs ? 200 : 0) : 0;
  score += bonus;
  if (ok) { sessionTip += 300; timeLeft += 2; turboUntil = gameTime + 1.5; }
  miniLog.push({ kind: 'elev', ok, stairs: !!stairs, wrong: d.wrong, bonus, target: d.target });
  if (ok) {
    sfxElevArrive();
    spawnFloater(SIZE / 2, 180, `🛗 ${d.target}층 도착! +${bonus}점 · 팁 +300원 · +2초`, '#ffe56b', true);
    $('status').textContent = `🛗 엘리베이터 성공! ${d.target}층 도착 — 남은 시간 보너스 +${bonus}점${stairs ? ' (계단 완주 +200)' : ''}`;
  } else {
    sfxLose();
    spawnFloater(SIZE / 2, 180, '🛗 시간 초과…', '#ff8fa3', true);
    $('status').textContent = '🛗 엘리베이터 시간 초과! 다음엔 빠르게!';
  }
  updateHUD();
  if (d.after) d.after();
}
function elevDoorFrame(openFrac) {
  // 6프레임: 열림 0%,18%,40%,62%,82%,100% → 인덱스 0(닫힘)..5(활짝)
  return Math.max(0, Math.min(5, Math.round(openFrac * 5)));
}
function drawDigits(c, num, x, y, scale) {
  const im = IMG.elev_digits;
  if (!ready(im)) return;
  const s = String(Math.max(0, Math.min(99, Math.round(num)))).padStart(2, '0');
  for (let i = 0; i < 2; i++) {
    const d = +s[i];
    c.drawImage(im, d * 16, 0, 16, 24, x + i * 18 * scale, y, 16 * scale, 24 * scale);
  }
}
function drawElev(now) {
  const c = ectx;
  c.imageSmoothingEnabled = false;
  const ph = mini.phase;
  const isCab = ph === 'cab' || ph === 'riding' || ph === 'stop' || ph === 'arrive';
  if (isCab) {
    if (!drawFull(c, 'elev_cab', 0, 0, 448, 448)) { c.fillStyle = '#3a4256'; c.fillRect(0, 0, 448, 448); }
  } else {
    if (!drawFull(c, 'elev_lobby', 0, 0, 448, 448)) { c.fillStyle = '#4a4256'; c.fillRect(0, 0, 448, 448); }
  }
  // 문: 슬롯 (144,100) 160×240
  let df = 0;
  if (ph === 'lobby' || ph === 'cab') df = elevDoorFrame(mini.doorOpen != null ? mini.doorOpen : 1);
  else if (ph === 'arrive') df = elevDoorFrame(mini.doorOpen || 0);
  else df = 0;
  drawSpr(c, 'elev_door', 144, 100, df, 1);
  // 층 버튼 판 (96×192) 우측
  drawSpr(c, 'elev_panel', 336, 128, ph === 'riding' ? 1 : 0, 1);
  // 층 LED 숫자 (176×24 → ×2)
  const shownFloor = mini.stairs ? Math.min(mini.target, 1 + Math.floor(mini.taps / Math.max(1, (mini.need / Math.max(1, mini.target - 1))))) : mini.floor;
  c.fillStyle = '#0a0c1a'; c.fillRect(128, 22, 200, 62);
  drawDigits(c, shownFloor, 162, 28, 2.2);
  pixText(c, ph === 'stairs' ? `→ 계단 ${mini.target}층` : `목표 ${mini.target}층`, 224, 96, '#ffd166', 14, 'center', '#0a0c1a');
  // 플레이어 (48×64 → ×1.5) — 대기 0-1, 걷기 2-5, 뛰기 6-9
  if (!isCab) {
    if (ph === 'lobby') {
      const q = Math.min(1, (now - mini.phaseAt) / 800);
      const py = 228 + (1 - q) * 84;
      drawSpr(c, 'elev_player', 188, Math.round(py), 2 + (Math.floor(now / 110) % 4), 1.5);
    } else {
      // stairs
      drawSpr(c, 'elev_player', 188, 286 - Math.abs(Math.sin(mini.taps * 1.1)) * 10, 6 + (Math.floor(now / 90) % 4), 1.5);
    }
  } else {
    drawSpr(c, 'elev_player', 188, 254, Math.floor(now / 400) % 2, 1.5);
  }
  // 안내 문구
  if (mini.msg && ph !== 'stop' && (ph !== 'cab' || now - mini.msgAt < 2200)) pixText(c, mini.msg, 224, 372, '#ffe8b0', 14, 'center', '#0a0c1a');
  if (ph === 'stop') {
    const left = Math.max(0, (mini.stop.until - now) / 1000);
    const canCancel = now <= mini.stop.cancelUntil;
    pixText(c, canCancel ? '문 닫기를 탭!!' : `정차 중… ${left.toFixed(1)}초`, 224, 416, canCancel ? '#7cffb2' : '#ff8fa3', 18, 'center', '#0a0c1a');
  }
  if (ph === 'stairs') {
    const barW = 260, x0 = 94;
    c.fillStyle = '#0a0c1a'; c.fillRect(x0 - 2, 420, barW + 4, 16);
    c.fillStyle = '#7cffb2'; c.fillRect(x0, 422, Math.round(barW * mini.taps / mini.need), 12);
    const nextSide = mini.side === 0 ? '◀ 왼쪽!' : '오른쪽! ▶';
    pixText(c, nextSide, 224, 408, mini.side === 0 ? '#7dd3fc' : '#ffd166', 16, 'center', '#0a0c1a');
  }
  if (mini.lockUntil > now) pixText(c, '잠깐!', 224, 126, '#ff6b81', 20, 'center', '#0a0c1a');
}

/* ── 18. FX 업데이트 ────────────────────────────────────────── */
function updateFX(dt, now) {
  for (let i = fxSprites.length - 1; i >= 0; i--) if (now > fxSprites[i].start + fxSprites[i].dur) fxSprites.splice(i, 1);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.y -= f.big ? 0.55 : 0.8; f.life -= dt * 0.9;
    if (f.life <= 0) floaters.splice(i, 1);
  }
  for (const k in bubbles) { if (now > bubbles[k].until) delete bubbles[k]; }
  if (toast.until && now > toast.until) toast = { text: '', until: 0 };
  flash = Math.max(0, flash - dt * 2.2);
}

/* ── 19. 라운드 종료 & 결과 ─────────────────────────────────── */
function makeHint(eff) {
  if (eff <= 105) return '👑 거의 최단 경로! 동선 설계가 완벽에 가까워요.';
  if (eff <= 115) return '👍 아주 효율적! 같은 방향 집끼리 묶어 다녔네요.';
  if (eff <= 130) return '🙂 좋아요! 다음엔 보온통 재수령 지점과 순서를 더 신중히 골라 보세요.';
  return '🧭 아직 여유! 최적 경로(점선)를 보며 한 바퀴 도는 동선을 다시 짜 보세요.';
}
function greedyDistance(ids, Q = cap) {
  const rest = ids.slice();
  let ux = map.p[0].x, uy = map.p[0].y, load = Q, dist = 0;
  while (rest.length) {
    if (load <= 0) {
      dist += Math.abs(ux - map.p[0].x) + Math.abs(uy - map.p[0].y);
      ux = map.p[0].x; uy = map.p[0].y; load = Q;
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
  if (mini) { mini = null; hideMiniDom(); }
  player.target = null; player.waypoints = [];
  rival.target = null; rival.waypoints = [];
  queue = [];
  wrap.classList.remove('fever');
  const myIds = [];
  for (let i = 1; i <= n; i++) if (deliveredBy[i] === 'me') myIds.push(i);
  const opt = solveOptimal(myIds, cap);
  const optPlus = solveOptimal(myIds, cap + 1);
  const optAll = getOptimal(null, cap);
  const greedyDistU = greedyDistance(myIds, cap);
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
  const won = verdict === 'WIN' || verdict === '무승부';
  // ⭐ 별 판정: 경로 거리 비율 (아케이드 점수와 분리!)
  const ratio = opt.dist > 0 ? myDistU / opt.dist : 1;
  let stars = 0;
  if (won) stars = ratio <= 1.10 ? 3 : ratio <= 1.25 ? 2 : 1;
  const prev = records[cur];
  records[cur] = {
    best: Math.max(score, prev ? prev.best || 0 : 0),
    won: won || !!(prev && prev.won),
    stars: Math.max(stars, (prev && prev.stars) || 0),
    ghostWin: !!(ghostWin[cur] || (prev && prev.ghostWin)),
    tip: (prev ? prev.tip || 0 : 0) + sessionTip,
    plays: (prev ? prev.plays || 0 : 0) + 1
  };
  totalTips += sessionTip;
  save();
  lastResult = { opt, optPlus, optAll, greedyDistU, myDistU, reason, verdict, won, stars, ratio, optDistU: opt.dist, optPlusDistU: optPlus.dist };
  if (window.__cd && window.__cd.onRoundEnd) window.__cd.onRoundEnd(lastResult);

  const vEl = $('verdict');
  vEl.textContent = verdict === 'WIN' ? '🏆 WIN!' : verdict === 'LOSE' ? '😵 LOSE…' : '🤝 무승부';
  vEl.className = 'verdict ' + (verdict === 'WIN' ? 'win' : verdict === 'LOSE' ? 'lose' : 'draw');
  $('verdictSub').textContent = sub;
  for (let k = 1; k <= 3; k++) $('star' + k).classList.toggle('on', k <= stars);
  const badgeName = stars >= 3 ? 'badge_s' : stars === 2 ? 'badge_a' : stars === 1 ? 'badge_b' : 'badge_c';
  const badgeImg = $('rBadge');
  badgeImg.src = `img/${badgeName}.webp`; badgeImg.hidden = false; badgeImg.alt = badgeName;
  $('rStarLine').textContent = myIds.length
    ? `⭐ 별 판정(경로 비율): 내 거리 ${Math.round(myDistU * CELL_M).toLocaleString()}m ÷ 최적 ${Math.round(opt.dist * CELL_M).toLocaleString()}m = ${(ratio * 100).toFixed(0)}% → ${stars}★ (≤110% 3★ · ≤125% 2★ · 클리어 1★) · 아케이드 점수는 별과 분리!`
    : '배달한 집이 없어 별 판정 없음';
  $('rMyScore').textContent = score + '점';
  $('rRivalScore').textContent = mode === 'battle' ? rivalScore + '점' : '혼자';
  $('rMyDeliver').textContent = `${myDeliveries}집`;
  $('rRivalDeliver').textContent = mode === 'battle' ? `${rivalDeliveries}집` : '—';
  $('rCombo').textContent = 'x' + maxCombo;
  $('rBank').textContent = 'x' + bankedCombo;
  $('rTip').textContent = sessionTip.toLocaleString() + '원';
  $('rTime').textContent = Math.max(0, timeLeft).toFixed(1) + '초';
  $('rDist').textContent = Math.round(myDistU * CELL_M).toLocaleString() + 'm';
  $('rOpt').textContent = myIds.length ? Math.round(opt.dist * CELL_M).toLocaleString() + 'm' : '—';
  const eff = opt.dist > 0 ? Math.round(ratio * 100) : 100;
  $('rEff').textContent = myIds.length ? eff + '%' : '—';
  $('rGhost').textContent = ghost ? (ghostWin[cur] ? '🏅 승리' : '도전') : '—';
  // 🧠 탐욕법 비교 카드
  const gCard = $('greedCard');
  if (myIds.length) {
    const optM = Math.round(opt.dist * CELL_M), greedyM = Math.round(greedyDistU * CELL_M), diffM = greedyM - optM;
    gCard.hidden = false;
    if (diffM > 0) $('greedLine').textContent = `가까운 집부터 갔다면 ${diffM.toLocaleString()}m 더 걸렸어요!`;
    else if (diffM === 0) $('greedLine').textContent = '탐욕법과 같은 효율이었어요!';
    else $('greedLine').textContent = `가까운 집부터가 ${Math.abs(diffM).toLocaleString()}m 더 짧았어요!`;
    $('greedSub').textContent = `탐욕법(가까운 집 우선) ${greedyM.toLocaleString()}m vs 최적 ${optM.toLocaleString()}m · 내가 맡은 ${myIds.length}집 · 보온통 ${cap}개 기준`;
  } else gCard.hidden = true;
  // 🍗 욕심 적재 Q+1 비교 카드
  const oCard = $('overCard');
  if (myIds.length) {
    const qM = Math.round(opt.dist * CELL_M), q1M = Math.round(optPlus.dist * CELL_M), d = qM - q1M;
    oCard.hidden = false;
    $('overLine').textContent = d > 0
      ? `욕심 적재(+1개, Q+1) 최적은 ${d.toLocaleString()}m 더 짧아요!`
      : `욕심 적재(+1개, Q+1) 최적은 Q 최적과 같아요 (${q1M.toLocaleString()}m)`;
    $('overSub').textContent = `Q(${cap}개) 최적 ${qM.toLocaleString()}m vs Q+1(${cap + 1}개) 최적 ${q1M.toLocaleString()}m · 이번 판 욕심 적재 ${overpacks}회 (대신 느려지고 충돌 시 쏟음)`;
  } else oCard.hidden = true;
  $('rHint').textContent = (myIds.length ? makeHint(eff) : '이번 라운드엔 내가 배달한 집이 없어요.') + (reason === 'time' && deliveredCount < n ? ` (시간 초과로 ${n - deliveredCount}집 미배달)` : '') + (mode === 'battle' && myIds.length && myIds.length < n ? ` 내가 맡은 ${myIds.length}집 기준 최적 거리예요.` : '');
  $('result').classList.toggle('solo-mode', mode === 'solo');
  $('result').hidden = false;
  renderGrowth();
  if (!$('shopModal').hidden) renderShop();
  $('nextStage').textContent = cur + 1 < MAPS.length ? '다음 스테이지 ▶' : '처음부터 다시 ▶';
  $('status').textContent = '🏁 라운드 종료! 결과를 확인하고 다시 도전하거나 다음 스테이지로 가세요.';
  updateStageUI(); renderStageStrip(); updateHUD();
  if (won) { sfxWin(); spawnBurst(SIZE / 2, 280, '#ffd36b', 30, ['🎉', '⭐', '🍗', '✨']); }
  else sfxLose();
  // 스테이지 클리어 & 별 1개 이상 → 3지선다 강화 카드
  if (won && stars >= 1) setTimeout(() => { if (state === 'over' && $('result').hidden === false) offerCards(); }, 350);
  if (window.matchMedia('(max-width: 880px)').matches) {
    setTimeout(() => { const r = $('result'); if (r && !r.hidden) r.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
  }
}

/* ── 20. 메인 캔버스 드로잉 ─────────────────────────────────── */
function buildingName(i) {
  if (i === 0) return 'bld_chicken';
  if (aptIds.has(i)) return 'bld_apt';
  const order = ['bld_villa', 'bld_shop', 'bld_office', 'bld_school'];
  return order[(cur + i * 3) % order.length];
}
function drawOptPath(c, trips, color, dash, lw) {
  if (!trips) return;
  c.save(); c.strokeStyle = color; c.lineWidth = lw; c.setLineDash(dash || []);
  c.globalAlpha = 0.85;
  trips.forEach(trip => {
    c.beginPath();
    const s = map.p[0]; c.moveTo(gx(s.x), gx(s.y));
    trip.forEach(id => { const p = map.p[id]; c.lineTo(gx(p.x), gx(p.y)); });
    c.lineTo(gx(s.x), gx(s.y));
    c.stroke();
  });
  c.restore();
}
function drawBubble(c, x, y, text, bg = '#fff', fg = '#101a3a', border = '#0a0c1a') {
  const txt = cleanCanvas(text);
  c.font = 'bold 10px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const w = Math.max(24, Math.round(c.measureText(txt).width) + 10), h = 15;
  const bx = Math.round(x - w / 2), by = Math.round(y - h);
  rrect(c, bx, by, w, h, 4, bg, border, 2);
  c.fillStyle = bg; c.beginPath(); c.moveTo(x - 4, by + h - 1); c.lineTo(x + 4, by + h - 1); c.lineTo(x, by + h + 4); c.closePath(); c.fill();
  c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x, by + h / 2 + 1);
}
function drawTitle(now) {
  const c = ctx;
  if (!drawFull(c, 'town_map', 0, 0, SIZE, SIZE)) { c.fillStyle = '#1c2a5e'; c.fillRect(0, 0, SIZE, SIZE); }
  c.fillStyle = 'rgba(6,8,22,0.5)'; c.fillRect(0, 0, SIZE, SIZE);
  const T = RIVALS[tier];
  pixText(c, `스테이지 ${cur + 1}`, SIZE / 2, 62, '#ffe8b0', 15, 'center', '#0a0c1a');
  pixText(c, map.name, SIZE / 2, 98, '#ffffff', 30, 'center', '#0a0c1a');
  pixText(c, `${T.icon} ${T.name} · ${n}집 · ${timeLimit}초`, SIZE / 2, 132, T.color, 14, 'center', '#0a0c1a');
  const rec = records[cur];
  // v7 유지 손님 스프라이트 — 타이틀 좌우에 대기 손님으로 배치
  const bobT = Math.floor(now / 400) % 2;
  drawSpr(c, 'customer_hand', 20, 300 + bobT, 0, 2);
  drawSpr(c, 'customer_hand', SIZE - 20 - 54, 300 + (1 - bobT), 0, 2, true);
  pixText(c, '손님', 47, 408, '#ffe8b0', 11, 'center', '#0a0c1a');
  pixText(c, '손님', SIZE - 47, 408, '#ffe8b0', 11, 'center', '#0a0c1a');
  drawSpr(c, 'bld_chicken', SIZE / 2 - 24, 250, Math.floor(now / 1000 * 6) % 4, 1.5);
  const st = rec ? rec.stars || 0 : 0;
  for (let k = 0; k < 3; k++) pixText(c, '★', SIZE / 2 - 36 + k * 36, 240, k < st ? '#ffd166' : '#33406e', 30, 'center', '#0a0c1a');
  if (rec) {
    pixText(c, `최고 ${rec.best}점`, SIZE / 2, 320, '#ffd166', 14, 'center', '#0a0c1a');
    drawSpr(c, st >= 3 ? 'badge_s' : st === 2 ? 'badge_a' : st === 1 ? 'badge_b' : 'badge_c', SIZE - 70, 12, 0, 0.9);
  }
  if (ghost) pixText(c, '👻 점장 고스트 재도전!', SIZE / 2, 350, '#b58cff', 14, 'center', '#0a0c1a');
}
function draw(now) {
  const c = ctx;
  c.imageSmoothingEnabled = false;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, SIZE, SIZE);
  if (state === 'ready' && !player) { c.fillStyle = '#0a0c1a'; c.fillRect(0, 0, SIZE, SIZE); return; }
  if (state === 'ready') { drawTitle(now); return; }
  // 화면 흔들림
  let sx = 0, sy = 0;
  if (now < shakeUntil) {
    const k = shakeAmp * (0.4 + 0.6 * ((shakeUntil - now) / 220));
    sx = Math.round(Math.sin(now * 0.09) * k); sy = Math.round(Math.cos(now * 0.13) * k);
  }
  c.save(); c.translate(sx, sy);
  // 1) 타일 지면
  const theme = THEMES[cur % 5];
  if (!drawFull(c, 'tile_' + theme, 0, 0, SIZE, SIZE)) { c.fillStyle = '#2a3a2a'; c.fillRect(-8, -8, SIZE + 16, SIZE + 16); }
  // 도로 격자 띠 (격자 선을 따라 골목길)
  c.fillStyle = 'rgba(16,20,40,0.20)';
  for (let k = 0; k < 10; k++) { const p0 = gx(k) - 9; c.fillRect(0, p0, SIZE, 18); c.fillRect(p0, 0, 18, SIZE); }
  c.fillStyle = 'rgba(255,255,255,0.10)';
  for (let k = 0; k < 10; k++) { const p0 = gx(k) - 1; for (let t = 0; t < SIZE; t += 18) { c.fillRect(t + (k % 2) * 7, p0, 9, 2); c.fillRect(p0, t + (k % 2) * 7, 2, 9); } }
  // 2) 결과 화면 최적 경로 오버레이
  if (state === 'over' && lastResult) {
    if ($('showOptAll') && $('showOptAll').checked) drawOptPath(c, lastResult.optAll.trips, '#b58cff', [5, 5], 3);
    if ($('showOpt') && $('showOpt').checked) drawOptPath(c, lastResult.opt.trips, '#36e0d0', [6, 4], 3);
    // 내 실제 주행
    if (pathLog.length > 1) {
      c.save(); c.strokeStyle = '#7cffb2'; c.lineWidth = 2; c.globalAlpha = 0.85; c.beginPath();
      pathLog.forEach((p, i) => { const X = gx(p.x), Y = gx(p.y); if (i === 0) c.moveTo(X, Y); else c.lineTo(X, Y); });
      c.stroke(); c.restore();
    }
  }
  // 3) 지도 장애물
  for (const o of obstacles) {
    if (o.gone) continue;
    const X = gx(o.x), Y = gx(o.y);
    const kind = o.kind;
    let fr = 0;
    if (kind === 'obs_car' || kind === 'obs_cat') fr = Math.floor(now / 1000 * 8 + o.phase) % 4;
    else if (kind === 'obs_kickboard') fr = Math.floor(now / 1000 * 8 + o.phase) % 4;
    drawSpr(c, kind, X - 12, (kind === 'obs_cone' ? Y - 16 : Y - 12), fr, 1);
  }
  // 물웅덩이/기름 흔적
  for (const sp of oilSpills) {
    const X = gx(sp.x), Y = gx(sp.y);
    c.fillStyle = 'rgba(20,16,12,0.72)'; c.beginPath(); c.ellipse(X, Y + 3, 13, 8, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(120,180,120,0.35)'; c.fillRect(X - 6, Y, 5, 2);
  }
  // 라이벌 코인
  for (const co of coins) {
    const X = gx(co.x), Y = gx(co.y);
    c.fillStyle = '#ffd166'; c.fillRect(X - 5, Y - 5, 10, 10);
    c.fillStyle = '#fff3b0'; c.fillRect(X - 2, Y - 3, 3, 6);
  }
  // 4) 건물 (y 순 정렬)
  const nodes = [];
  for (let i = 0; i <= n; i++) nodes.push(i);
  nodes.sort((a, b) => map.p[a].y - map.p[b].y);
  for (const i of nodes) {
    const p = map.p[i], X = gx(p.x), Y = gx(p.y);
    const bname = buildingName(i);
    const isShop = i === 0;
    const BS = 1.5;
    const fw = (isShop ? 48 : 32) * BS, fh = 48 * BS;
    const bx = Math.round(X - fw / 2), by = Math.round(Y + (isShop ? 24 : 14) - fh);
    // 그림자
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(X, by + fh - 4, fw / 2 - 4, 6, 0, 0, Math.PI * 2); c.fill();
    const frame = isShop ? Math.floor(now / 1000 * 6) % 4 : Math.floor(now / 500 + i) % 2;
    drawSpr(c, bname, bx, by, frame, BS);
    if (isShop) {
      pixText(c, '치킨집', X, by - 8, '#ffd166', 10, 'center', '#0a0c1a');
      continue;
    }
    const d = deliveredBy[i];
    // 집 글자 배지
    c.fillStyle = 'rgba(10,12,26,0.82)'; c.fillRect(X - 9, by + fh - 13, 18, 14);
    pixText(c, letter(i), X, by + fh - 6, d === 'me' ? '#7cffb2' : d === 'rival' ? '#8b95b8' : '#ffffff', 11, 'center', null);
    const o = orders[i];
    if (d) {
      if (d === 'me') pixText(c, '✓', X + 12, by + 4, '#7cffb2', 13, 'center', '#0a0c1a');
      const bb = bubbles[i];
      if (bb) drawBubble(c, X, by - 16, bb.text.slice(0, 9), bb.gray ? '#3a4366' : '#ffffff', bb.gray ? '#cbd5e1' : '#101a3a');
    } else if (o && o.vip) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 120);
      c.strokeStyle = `rgba(255,209,102,${0.5 + pulse * 0.5})`; c.lineWidth = 3;
      c.strokeRect(bx - 3, by - 3, fw + 6, fh + 6);
      drawBubble(c, X, by - 16, 'VIP!', '#ffd166', '#3a2400');
    } else if (o && o.express && o.expState === 'live') {
      const pulse = Math.floor(now / 180) % 2;
      if (pulse) { c.strokeStyle = '#ff5d73'; c.lineWidth = 3; c.strokeRect(bx - 3, by - 3, fw + 6, fh + 6); }
      const rem = Math.max(0, o.deadline - gameTime);
      drawBubble(c, X, by - 16, `급행 ${rem.toFixed(0)}`, '#ffe56b', '#3a2400', '#b45309');
    } else if (o && o.express && o.expState === 'miss') {
      drawBubble(c, X, by - 16, '식음', '#4a5568', '#cbd5e1');
    } else {
      drawBubble(c, X, by - 16, '주문', '#ffffff', '#101a3a');
    }
  }
  // 5) 기름통 발사체
  for (const sh of enemyShots) {
    const q = Math.min(1, (performance.now() - sh.startAt) / (sh.landAt - sh.startAt));
    const X = gx(sh.sx + (sh.tx - sh.sx) * q), Y = gx(sh.sy + (sh.ty - sh.sy) * q) - Math.sin(q * Math.PI) * 34;
    c.fillStyle = '#3a2c1c'; c.fillRect(X - 6, Y - 8, 12, 14);
    c.fillStyle = '#ffb703'; c.fillRect(X - 6, Y - 2, 12, 3);
  }
  // 6) 점장 고스트 (반투명)
  if (ghost) {
    const dirIdx = { down: 0, left: 4, right: 8, up: 12 }[ghost.dir || 'right'];
    const frame = dirIdx + (ghost.waypoints.length ? Math.floor(now / 100) % 4 : 0);
    c.globalAlpha = 0.45;
    drawSpr(c, 'map_player', gx(ghost.x) - 12, gx(ghost.y) - 12, frame, 1);
    c.globalAlpha = 1;
    pixText(c, '👻', gx(ghost.x) + 10, gx(ghost.y) - 16, '#b58cff', 12, 'center', '#0a0c1a');
  }
  // 7) 라이벌
  if (mode === 'battle' && rival) {
    const R = rival;
    const dirIdx = { down: 0, left: 4, right: 8, up: 12 }[R.dir || 'down'];
    const frame = dirIdx + (R.waypoints.length ? Math.floor(now / 100) % 4 : 0);
    const spr = 'map_rival_' + (tier === 0 ? 'easy' : tier === 1 ? 'rush' : 'block');
    // ⚡ 경고선 (1초) — 라이벌 → 목표 집
    if (R.warnUntil > gameTime && R.target !== null && R.target > 0) {
      const tp = map.p[R.target];
      const pulse = Math.floor(now / 90) % 2;
      c.save(); c.strokeStyle = pulse ? '#ff5d73' : '#ffe56b'; c.lineWidth = 4; c.setLineDash([8, 6]);
      c.beginPath(); c.moveTo(gx(R.x), gx(R.y)); c.lineTo(gx(tp.x), gx(tp.y)); c.stroke(); c.restore();
    }
    if (gameTime < R.dashUntil) {
      c.fillStyle = 'rgba(192,132,252,0.6)';
      for (let k = 0; k < 4; k++) c.fillRect(gx(R.x) - 16 - k * 7, gx(R.y) - 10 + k * 7, 10, 2);
    }
    drawSpr(c, spr, gx(R.x) - 12, gx(R.y) - 12, frame, 1);
    if (R.warnUntil > gameTime) drawSpr(c, 'fx_rival', gx(R.x) - 12, gx(R.y) - 30, Math.floor(now / 83) % 6, 0.5);
  }
  // 8) 플레이어
  if (player) {
    const dirIdx = { down: 0, left: 4, right: 8, up: 12 }[player.dir || 'down'];
    const moving = player.waypoints.length > 0;
    const frame = dirIdx + (moving ? Math.floor(now / 100) % 4 : 0);
    // 부스트/피버 잔상
    if (gameTime < boostingUntil || gameTime < turboUntil || feverActive()) {
      c.fillStyle = feverActive() ? 'rgba(255,160,60,0.45)' : 'rgba(125,211,252,0.45)';
      c.fillRect(gx(player.x) - 12, gx(player.y) - 10, 24, 22);
    }
    // 욕심 적재 링
    if (overpack) { c.strokeStyle = '#ffb703'; c.lineWidth = 2; c.strokeRect(gx(player.x) - 13, gx(player.y) - 13, 26, 26); }
    drawSpr(c, 'map_player', gx(player.x) - 12, gx(player.y) - 12, frame, 1);
    pixText(c, '🍗', gx(player.x) - 12, gx(player.y) - 18, '#ffd166', 11, 'center', '#0a0c1a');
    if (helmetReady) pixText(c, '🪖', gx(player.x) + 12, gx(player.y) - 18, '#7dd3fc', 11, 'center', '#0a0c1a');
  }
  // 9) fx 스프라이트 시트
  for (const f of fxSprites) {
    const el = now - f.start;
    const fr = Math.min(f.frames - 1, Math.floor(el / (1000 / f.fps)));
    const X = f.follow ? gx(f.follow.x) - 16 * f.scale : f.x - 16 * f.scale;
    const Y = f.follow ? gx(f.follow.y) - 26 * f.scale : f.y - 16 * f.scale;
    drawSpr(c, f.name, X, Y, fr, f.scale);
  }
  // 10) 파티클/플로터
  for (const p of particles) {
    c.globalAlpha = Math.max(0, Math.min(1, p.life));
    if (p.emoji) pixText(c, p.emoji, p.x, p.y, '#fff', 14, 'center', null);
    else { c.fillStyle = p.color; c.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size)); }
  }
  c.globalAlpha = 1;
  for (const f of floaters) {
    c.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
    pixText(c, f.str, f.x, f.y, f.color, f.big ? 15 : 11, 'center', '#0a0c1a');
  }
  c.globalAlpha = 1;
  // 11) 피버 테두리
  if (feverActive()) {
    const k = 0.5 + 0.5 * Math.sin(now / 70);
    c.strokeStyle = `rgba(255,170,60,${0.55 + k * 0.4})`; c.lineWidth = 8; c.strokeRect(4, 4, SIZE - 8, SIZE - 8);
    pixText(c, `🔥 FEVER x3  ${Math.max(0, feverUntil - gameTime).toFixed(1)}s`, SIZE / 2, 22, '#ffe56b', 16, 'center', '#0a0c1a');
  }
  // 12) 막판 10초 비네트 / VIP 러시
  if (danger && state === 'playing') {
    c.strokeStyle = `rgba(255,60,90,${0.3 + heartPulse * 0.55})`; c.lineWidth = 10; c.strokeRect(5, 5, SIZE - 10, SIZE - 10);
  }
  if (rush && rush.active) {
    const left = Math.max(0, rush.end - gameTime);
    c.fillStyle = 'rgba(42,29,0,0.75)'; c.fillRect(SIZE / 2 - 120, 34, 240, 26);
    c.strokeStyle = '#ffd166'; c.lineWidth = 2; c.strokeRect(SIZE / 2 - 120, 34, 240, 26);
    pixText(c, `👑 VIP 러시 ${left.toFixed(1)}s — ${letter(rush.node)}집!`, SIZE / 2, 47, '#ffd166', 14, 'center', null);
  }
  if (toast.text && now < toast.until) {
    pixText(c, toast.text, SIZE / 2, SIZE - 24, '#ffe8b0', 14, 'center', '#0a0c1a');
  }
  c.restore();
  // 플래시
  if (flash > 0) { c.fillStyle = `rgba(${flashColor},${flash * 0.6})`; c.fillRect(0, 0, SIZE, SIZE); }
}

/* ── 21. HUD & UI 갱신 ──────────────────────────────────────── */
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function drawGauge(cv, name, frac, warnFrame) {
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, 128, 16);
  const im = IMG[name];
  if (!ready(im)) return;
  const f = warnFrame ? 1 : 0;
  const w = Math.max(0, Math.min(128, Math.round(frac * 128)));
  c.fillStyle = 'rgba(10,12,26,0.9)'; c.fillRect(0, 0, 128, 16);
  if (w > 0) c.drawImage(im, f * 128, 0, 128, 16, 0, 0, w, 16);
  c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 1; c.strokeRect(0.5, 0.5, 127, 15);
}
function updateHUD() {
  if (!player) return;
  setText('timeVal', Math.max(0, timeLeft).toFixed(1));
  const tp = $('timerPill');
  tp.classList.toggle('danger', state === 'playing' && timeLeft <= 10);
  tp.classList.toggle('critical', state === 'playing' && timeLeft <= 5);
  setText('myScore', String(score));
  setText('rivalScore', mode === 'battle' ? String(rivalScore) : '—');
  setText('bagVal', `${player.load}/${cap}${overpack ? '+1' : ''}`);
  $('bagPill').classList.toggle('warn', state === 'playing' && player.load === 0);
  setText('comboVal', combo >= 5 ? `피버 x${combo}` : `${combo}/5`);
  $('comboPill').classList.toggle('fever', combo >= 5 || feverActive());
  $('cbarFill').style.width = Math.min(100, (combo / 5) * 100) + '%';
  // 급행 임박
  let showExp = false, expTxt = '';
  if (state === 'playing') {
    let minRem = Infinity;
    for (const id of expressIds) {
      const o = orders[id];
      if (o.expState === 'live') { const rem = o.deadline - gameTime; if (rem > 0) { showExp = true; minRem = Math.min(minRem, rem); } }
    }
    if (showExp) expTxt = `${minRem.toFixed(1)}초`;
  } else if (state === 'ready' && expressIds.length) { showExp = true; expTxt = `${expressIds.length}건`; }
  $('expPill').hidden = !showExp;
  if (showExp) setText('expVal', expTxt);
  // VIP 러시
  const vipOn = !!(rush && rush.active);
  $('vipPill').hidden = !vipOn;
  if (vipOn) setText('vipVal', Math.max(0, rush.end - gameTime).toFixed(1) + '초');
  // 공정 경고
  let wTxt = '', wLv = 0;
  if (state === 'playing' && mode === 'battle') {
    const nowMs = performance.now();
    for (const k in rivalWarn) { const w = rivalWarn[k]; if (w.until > nowMs) { wTxt = `${w.level === 2 ? '⚠️⚠️' : '⚠️'} ${letter(+k)}집`; wLv = Math.max(wLv, w.level); } }
  }
  const wp = $('warnPill');
  wp.hidden = !wTxt;
  if (wTxt) { setText('warnVal', wTxt); wp.classList.toggle('lv2', wLv === 2); }
  // 게이지 3종 (ui_gauge_heat / boost / bag)
  drawGauge(gHeat, 'ui_gauge_heat', heat / 100, heat < 40);
  drawGauge(gBoost, 'ui_gauge_boost', boostGauge / 100, gameTime < boostingUntil);
  drawGauge(gBag, 'ui_gauge_bag', player.load / Math.max(1, cap + 1), overpack);
  setText('heatTxt', Math.round(heat) + '%' + (heat >= 70 ? ' 🔥' : heat < 40 ? ' ❄' : ''));
  setText('boostTxt', Math.round(boostGauge) + '%');
  setText('bagGaugeTxt', `${player.load}/${cap}${overpack ? '+1' : ''}`);
  // 버튼
  const busy = !!cut || !!mini;
  $('reloadBtn').disabled = state !== 'playing' || busy;
  $('overpackBtn').disabled = !(state === 'playing' && !busy && !overpack && player.load === cap && nearShop());
  const canBoost = state === 'playing' && !busy && boostGauge >= 100 && gameTime >= boostingUntil && gameTime >= turboUntil;
  $('boostBtn').disabled = !canBoost;
  $('boostBtn').classList.toggle('ready', canBoost);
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
    const rec = records[i], t = rivalTier(i);
    b.classList.toggle('cur', i === cur);
    b.classList.toggle('won', !!(rec && rec.won));
    b.classList.toggle('t0', t === 0); b.classList.toggle('t1', t === 1); b.classList.toggle('t2', t === 2);
    b.title = `${i + 1}. ${MAPS[i].name} · ${MAPS[i].n}집 · ${RIVALS[t].icon} ${RIVALS[t].name}${rec && rec.won ? ` · 👑 클리어 ${'★'.repeat(rec.stars || 0)}` : ''}`;
  });
}
function renderCardsInfo() {
  const box = $('cardList');
  if (!box) return;
  box.innerHTML = '';
  CARDS.forEach(c => {
    const s = document.createElement('span');
    s.className = 'card-chip' + (hasCard(c.id) ? ' got' : '');
    s.innerHTML = `${c.icon} ${c.name}`;
    s.title = c.desc;
    box.appendChild(s);
  });
}
function updateStageUI() {
  $('stageNo').textContent = `스테이지 ${cur + 1}`;
  $('stageName').textContent = map.name;
  const T = RIVALS[tier];
  const boostTxt = boostActive() ? `+${BOOST_SEC}` : '';
  $('stageMeta').textContent = mode === 'battle'
    ? `${T.icon} ${T.name}(${T.desc}) · 주문 ${n}집 · ⏱ ${timeLimit}초${boostTxt} · 🍗 보온통 ${cap}개 · ⚡ 급행 ${expressIds.length}건 · 🏢 아파트 ${aptIds.size}동`
    : `🧘 혼자 연습 · 주문 ${n}집 · ⏱ ${timeLimit}초${boostTxt} · 🍗 보온통 ${cap}개 · 🏢 아파트 ${aptIds.size}동`;
  const rec = records[cur];
  $('stageBest').textContent = rec
    ? `최고 ${rec.best}점 · ${'★'.repeat(rec.stars || 0) || '☆'} · ${rec.won ? '👑 클리어' : '미클리어'} · 누적 팁 ${(rec.tip || 0).toLocaleString()}원`
    : '최고 기록: 아직 없음';
  $('total').textContent = `누적 팁 ${totalTips.toLocaleString()}원 · 👑 ${MAPS.filter((_, i) => records[i] && records[i].won).length}/${MAPS.length}`;
  $('cardsOwned').textContent = `🃏 챕터 ${cardsChapter + 1} 강화 카드: ` + (cards.length ? cards.map(id => { const c = CARDS.find(k => k.id === id); return `${c.icon}${c.name}`; }).join(' · ') : '없음');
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
  $('ghostOn').checked = ghostOn;
  showMute();
  renderGrowth();
  renderCardsInfo();
}
function showMute() {
  $('mute').textContent = muted ? '🔇 음소거' : '🔊 소리 켬';
  $('mute').setAttribute('aria-pressed', muted);
  if (master) master.gain.value = muted ? 0 : 0.55;
}
function setMode(m) {
  if (mode === m) return;
  mode = m; save(); setupStage(cur); sfxSelect(1);
}

/* ── 21-b. 성장 UI (스킨·칭호·시작 부스트) & 상점 모달 ─────── */
function skinOf(id) { return SKINS.find(k => k.id === id) || SKINS[0]; }
function skinUnlocked(id) { return totalTips >= skinOf(id).need; }
function titleOf(tips) { let curT = TITLES[0]; for (const t of TITLES) if (tips >= t.need) curT = t; return curT; }
function boostUnlocked() { return totalTips >= BOOST_NEED; }
function boostActive() { return boostEquip && boostUnlocked(); }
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
    const sw = document.createElement('div'); sw.style.width = '44px'; sw.style.height = '44px'; sw.style.borderRadius = '50%'; sw.style.background = k.color; card.appendChild(sw);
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

/* ── 22. 메인 스텝 & 루프 ───────────────────────────────────── */
function step(dt, now) {
  timeLeft -= dt;
  if (timeLeft <= 0) {
    timeLeft = 0;
    if (rush && rush.active) { rush.active = false; spawnFloater(SIZE / 2, 170, '👑 VIP 시간 초과… 별은 그대로!', '#cbd5e1', true); }
    endRound('time'); return;
  }
  gameTime += dt;
  // 급행 마감
  for (const id of expressIds) {
    const o = orders[id];
    if (o.expState === 'live' && gameTime >= o.deadline) {
      o.expState = 'miss';
      spawnFloater(gx(map.p[id].x), gx(map.p[id].y) - 34, '급행 시간 초과… 식음 😭', '#ff6b81', true);
      if (combo > 0) { combo = 0; spawnFloater(SIZE / 2, 240, '콤보 리셋!', '#ff8fa3'); sfxComboBreak(); }
      $('status').textContent = `⚡ ${letter(id)}집 급행 주문이 식어버렸어요… (콤보 리셋)`;
    }
  }
  updateDanger(dt, now);
  updatePlayer(dt, now);
  if (cut || mini || state !== 'playing') return;
  // VIP 러시 시간 초과
  if (rush && rush.active && gameTime >= rush.end) {
    rush.active = false;
    spawnFloater(SIZE / 2, 170, '👑 VIP 시간 초과… 별은 그대로!', '#cbd5e1', true);
    sfxLose();
    endRound('cleared');
    return;
  }
  if (!(rush && rush.active)) updateRival(dt, now);
  updateRivalWarning(now);
  updateGhost(dt, now);
  flash = Math.max(0, flash - dt * 2.2);
  wrap.classList.toggle('fever', feverActive());
}
function frame(now) {
  const dtRaw = lastFrame ? (now - lastFrame) / 1000 : 0;
  lastFrame = now;
  const dt = Math.min(0.05, Math.max(0, dtRaw));
  if (state === 'playing') {
    if (cut) {
      if (now >= cut.end) finishCut(now);
    } else if (mini) {
      stepMini(dt, now);
    } else if (now >= hitstopUntil) {
      step(dt * curTimeScale(now), now);
    }
  }
  const frozen = !!cut || !!mini || (state === 'playing' && now < hitstopUntil);
  if (!frozen) updateFX(dt, now);
  updateHUD();
  bgmTick();
  draw(now);
  if (cut) drawCut(now);
  if (mini) drawMini(now);
  requestAnimationFrame(frame);
}
let lastFrame = 0;

/* ── 23. 입력 이벤트 ────────────────────────────────────────── */
canvas.addEventListener('click', e => {
  if (cut) { finishCutEarly(); return; }
  if (state !== 'playing' || mini) return;
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * SIZE / rect.width, y = (e.clientY - rect.top) * SIZE / rect.height;
  let nearN = -1, min = 26;
  for (let i = 0; i <= n; i++) {
    const dx = x - gx(map.p[i].x), dy = y - gx(map.p[i].y) - (i === 0 ? 6 : -2);
    const d = Math.hypot(x - gx(map.p[i].x), y - gx(map.p[i].y) + 6);
    if (d < min) { min = d; nearN = i; }
  }
  if (nearN >= 0) tapNode(nearN);
});
$('cutscene').addEventListener('click', () => finishCutEarly());

// 질주: 캔버스 좌·우 탭 + 좌우 스와이프 + 위로 부스트
let dashPtr = null;
dashCv.addEventListener('pointerdown', e => {
  if (!mini || mini.kind !== 'dash') return;
  dashPtr = { x: e.clientX, y: e.clientY, t: performance.now() };
});
dashCv.addEventListener('pointerup', e => {
  if (!mini || mini.kind !== 'dash' || !dashPtr) return;
  const dx = e.clientX - dashPtr.x, dy = e.clientY - dashPtr.y;
  dashPtr = null;
  if (Math.abs(dy) > Math.abs(dx) && dy < -18) { dashBoost(); return; }
  if (Math.abs(dx) > 16) dashMove(dx < 0 ? -1 : 1);
});
$('dashLeft').addEventListener('click', e => { e.preventDefault(); dashMove(-1); });
$('dashRight').addEventListener('click', e => { e.preventDefault(); dashMove(1); });
$('dashBoost').addEventListener('click', e => { e.preventDefault(); dashBoost(); });

// 튀기기: 누르고 있으면 튀김, 떼면 판정
const fryPressEv = e => { e.preventDefault(); if (mini && mini.kind === 'fry') fryDown(performance.now()); };
const fryUpEv = e => { if (mini && mini.kind === 'fry') fryUp(performance.now()); };
$('fryBtn').addEventListener('pointerdown', fryPressEv);
$('fryBtn').addEventListener('pointerup', fryUpEv);
$('fryBtn').addEventListener('pointerleave', fryUpEv);
$('fryBtn').addEventListener('pointercancel', fryUpEv);
fryCv.addEventListener('pointerdown', fryPressEv);
fryCv.addEventListener('pointerup', fryUpEv);
fryCv.addEventListener('pointerleave', fryUpEv);

// 엘리베이터
$('elevClose').addEventListener('click', e => { e.preventDefault(); elevClose(); });
$('elevStairs').addEventListener('click', e => { e.preventDefault(); elevStairs(); });

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && !$('shopModal').hidden) { closeShop(); return; }
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (mini) {
    if (mini.kind === 'dash') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); if (!e.repeat) dashMove(-1); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); if (!e.repeat) dashMove(1); }
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); if (!e.repeat) dashBoost(); }
    } else if (mini.kind === 'fry') {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) fryDown(performance.now()); }
    } else if (mini.kind === 'elev') {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) elevClose(); }
      else if (mini.phase === 'stairs') {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); if (!e.repeat) elevTapSide(0); }
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); if (!e.repeat) elevTapSide(1); }
      }
    }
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
  if (e.code === 'KeyE' && state === 'playing') { e.preventDefault(); if (!e.repeat) tryOverpack(); return; }
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && state === 'playing') { e.preventDefault(); if (!e.repeat) tryBoost(); return; }
  if (/^Key[A-L]$/.test(e.code) && state === 'playing') tapNode(e.code.charCodeAt(3) - 64);
});
document.addEventListener('keyup', e => {
  if (e.code === 'Space' && mini && mini.kind === 'fry') fryUp(performance.now());
});

$('startBtn').onclick = startGame;
$('reloadBtn').onclick = () => tapNode(0);
$('overpackBtn').onclick = () => tryOverpack();
$('boostBtn').onclick = () => tryBoost();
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
$('miniOn').onchange = e => { miniOn = e.target.checked; save(); fxToast(miniOn ? '🕹 미니게임 켬!' : '미니게임 끔'); };
$('ghostOn').onchange = e => { ghostOn = e.target.checked; save(); setupStage(cur); fxToast(ghostOn ? '👻 점장 고스트 켬!' : '👻 점장 고스트 끔'); };
$('mute').onclick = () => { muted = !muted; save(); showMute(); if (!muted) { ensureAudio(); BGM.nextTime = (audio ? audio.currentTime : 0) + 0.05; } sfxSelect(1); };
window.addEventListener('resize', () => draw(performance.now()));

/* ── 24. 테스트/검수용 디버그 훅 ────────────────────────────── */
window.__cd = {
  get state() { return state; },
  get cut() { return cut ? { type: cut.type, dur: cut.end - cut.start, mode: cut.mode } : null; },
  get mini() { return this.snapshot().mini; },
  snapshot() {
    return {
      state, mode, cur, n, cap, baseCap, timeLimit, timeLeft: +timeLeft.toFixed(2), gameTime: +gameTime.toFixed(2),
      score, rivalScore, combo, maxCombo, bankedCombo, load: player.load, overpack, overpacks, heat: +heat.toFixed(1), mult: +playerMult().toFixed(3),
      boostGauge: +boostGauge.toFixed(1), boosting: gameTime < boostingUntil, fever: feverActive(), feverLeft: +Math.max(0, feverUntil - gameTime).toFixed(2),
      helmet: helmetReady, cards: cards.slice(), cardsChapter,
      queue: queue.slice(), target: player.target, px: +player.x.toFixed(3), py: +player.y.toFixed(3),
      rx: +rival.x.toFixed(3), ry: +rival.y.toFixed(3), rtarget: rival.target, rivalStyle: rival.style, rivalName: RIVALS[tier].name,
      rivalSpeedMult: +rivalPersonMult().toFixed(3), rivalWarnUntil: +rival.warnUntil.toFixed(2), rivalDashUntil: +rival.dashUntil.toFixed(2),
      tier: RIVALS[tier].id, theme: THEMES[cur % 5],
      aptIds: [...aptIds], aptDong: { ...aptDong }, deliveredBy: deliveredBy.slice(),
      express: expressIds.map(id => ({ id, state: orders[id].expState, deadline: +orders[id].deadline.toFixed(2) })),
      obs: obstacles.map(o => ({ id: o.id, kind: o.kind, x: o.x, y: o.y, gone: o.gone })),
      coins: coins.length, oilSpills: oilSpills.length, shots: enemyShots.length,
      cut: cut ? { type: cut.type, dur: cut.end - cut.start, mode: cut.mode, vip: !!cut.data.vip } : null,
      mini: mini ? {
        kind: mini.kind,
        t: mini.kind === 'dash' ? +mini.t.toFixed(2) : undefined,
        lane: mini.kind === 'dash' ? mini.lane : undefined, hits: mini.kind === 'dash' ? mini.hits : undefined,
        coins: mini.kind === 'dash' ? mini.coinN : undefined, nearmiss: mini.kind === 'dash' ? mini.nearN : undefined,
        dscore: mini.kind === 'dash' ? mini.dscore : undefined,
        dashObs: mini.kind === 'dash' ? mini.obs.map(o => ({ lane: o.lane, y: Math.round(o.y), kind: o.kind, big: o.big })) : undefined,
        dashCoins: mini.kind === 'dash' ? mini.coins.map(c => ({ lane: c.lane, y: Math.round(c.y) })) : undefined,
        phase: mini.kind !== 'dash' ? mini.phase : undefined,
        idx: mini.kind === 'fry' ? mini.idx : undefined,
        fill: mini.kind === 'fry' ? +mini.fill.toFixed(1) : undefined,
        holding: mini.kind === 'fry' ? mini.holding : undefined,
        states: mini.kind === 'fry' ? mini.states.slice() : undefined,
        target: mini.kind === 'elev' ? mini.target : undefined,
        floor: mini.kind === 'elev' ? mini.floor : undefined,
        stopsDone: mini.kind === 'elev' ? mini.stopsDone : undefined,
        stop: mini.kind === 'elev' ? (mini.stop ? { until: +(mini.stop.until - performance.now()).toFixed(0), cancelUntil: +(mini.stop.cancelUntil - performance.now()).toFixed(0) } : null) : undefined,
        taps: mini.kind === 'elev' ? mini.taps : undefined, need: mini.kind === 'elev' ? mini.need : undefined,
        side: mini.kind === 'elev' ? mini.side : undefined, stairs: mini.kind === 'elev' ? !!mini.stairs : undefined
      } : null,
      result: lastResult ? {
        verdict: lastResult.verdict, won: lastResult.won, stars: lastResult.stars, ratio: +lastResult.ratio.toFixed(3),
        my: score, rv: rivalScore, opt: lastResult.optDistU, optPlus: lastResult.optPlusDistU, myDist: lastResult.myDistU,
        greedyDist: lastResult.greedyDistU, optAll: lastResult.optAll ? lastResult.optAll.dist : null
      } : null,
      myDeliveries, rivalDeliveries, sessionTip, totalTips,
      miniCount: { ...miniCount }, miniLog: miniLog.map(m => ({ ...m })),
      cutLog: cutLog.map(c => ({ ...c })), warnLog: warnLog.map(w => ({ ...w })),
      danger, rush: rush ? { node: rush.node, active: rush.active, done: rush.done, end: +rush.end.toFixed(2), dur: rush.dur } : null,
      ghost: ghost ? { x: +ghost.x.toFixed(2), y: +ghost.y.toFixed(2), delivered: ghost.delivered, done: ghost.done, idx: ghost.idx, total: ghost.seq.length } : null,
      ghostWin: !!ghostWin[cur], cardOffer: cardOffer.map(c => c.id),
      cardModalOpen: !$('cardModal').hidden,
      boost: gameTime < boostUntil, turbo: gameTime < turboUntil, overpackAvail: state === 'playing' && player.load === cap && !overpack && nearShop(),
      miniOn, skin: skinId, boostEquip: boostActive(), muted,
      optDist: getOptimal().dist, optTrips: getOptimal().trips,
      records: records[cur] ? { ...records[cur] } : null
    };
  },
  tap(i) { tapNode(i); },
  start() { startGame(); },
  setup(i) { setupStage(i); },
  setMode(m) { setMode(m); },
  opt() { return getOptimal(); },
  optFor(ids, Q) { return solveOptimal(ids || Array.from({ length: n }, (_, i) => i + 1), Q || cap); },
  greedy(ids, Q) { return greedyDistance(ids || Array.from({ length: n }, (_, i) => i + 1), Q || cap); },
  skipCut() { finishCutEarly(); },
  forceTime(t) { timeLeft = t; },
  setHeat(v) { heat = v; },
  setCombo(v) { combo = v; },
  setBank(v) { bankedCombo = v; },
  setBoostGauge(v) { boostGauge = v; },
  movePlayer(x, y) { player.x = x; player.y = y; },
  setObstacle(i, x, y) { const o = obstacles[i]; if (o) { o.x = x; o.y = y; o.gone = false; o.cool = 0; o.near = 0; } },
  ghostOn(v) { ghostOn = !!v; if (!ghostOn) ghost = null; else if (state === 'ready' && records[cur] && records[cur].won) initGhost(); },
  overpack() { return tryOverpack(); },
  boost() { return tryBoost(); },
  chooseCard(id) { return chooseCard(id); },
  offerCards() { return offerCards(); },
  closeCardModal() { $('cardModal').hidden = true; cardOffer = []; },
  debugCut(type, opts, freezeP) {
    if (type === 'pickup') startCut('pickup', performance.now(), Object.assign({ kind: 'get', count: cap, stamp: `GET! x${cap}`, caption: '🍗 치킨 수령! 보온통 ×3 가득!', fast: false }, opts || {}));
    else if (type === 'steal') startCut('steal', performance.now(), Object.assign({ node: 1, myEta: 0.8, close: true, stamp: 'TAKEN!', stampColor: '#ff6b81', caption: '😱 0.8초 차로 라이벌에게 뺏겼다…!', special: true }, opts || {}));
    else startCut('deliver', performance.now(), Object.assign({ node: 1, cust: custOf[1] || 'student', expOk: false, closeCall: false, contested: false, rivalEta: 3, msg: '식기 전에 딱 왔어요!', stamp: 'DELIVERED!', stampColor: '#7CFFB2', caption: '🔔 딩동~ A집 배달 완료!', fast: false }, opts || {}));
    afterCut = null;
    if (freezeP != null) { cut.freezeP = freezeP; cut.end = performance.now() + 1e6; }
    drawCut(performance.now());
  },
  debugDash() { if (state === 'playing' && !cut && !mini) startDash(queue[0] || 1, performance.now()); },
  debugFry() { if (state === 'playing' && !cut && !mini) startFry(performance.now()); },
  debugElev() { if (state === 'playing' && !cut && !mini) startElev(queue[0] > 0 ? queue[0] : 1, performance.now()); },
  dashMove(d) { dashMove(d); },
  dashBoost() { return dashBoost(); },
  fryDown() { fryDown(performance.now()); },
  fryUp() { fryUp(performance.now()); },
  elevPress(i) { elevPress(i); },
  elevPressFloor(fl) { const i = ELEV_FLOORS.indexOf(fl); if (i >= 0) elevPress(i); },
  elevClose() { elevClose(); },
  elevStairs() { elevStairs(); },
  elevTap(side) { elevTapSide(side); },
  skipMini() {
    if (!mini) return;
    if (mini.kind === 'dash') finishDash(true, performance.now());
    else if (mini.kind === 'fry') finishFry(true, performance.now());
    else finishElev(true, performance.now(), !!mini.stairs);
  },
  finishCut() { finishCutEarly(); },
  forceDeliverAll() { for (let i = 1; i <= n; i++) { /* noop: 검증용 아님 */ } },
  openShop, closeShop, equipSkin, toggleBoost,
  setTips(v) { totalTips = v; save(); renderGrowth(); updateStageUI(); if (!$('shopModal').hidden) renderShop(); },
  assets() { const o = {}; ASSET_NAMES.forEach(k => { const im = IMG[k]; o[k] = im.complete ? im.naturalWidth + 'x' + im.naturalHeight : 0; }); return o; },
  fxState() { return { fx: fxSprites.length, particles: particles.length, floaters: floaters.length, bubbles: Object.keys(bubbles).length }; }
};

/* ── 25. 초기화 ─────────────────────────────────────────────── */
setupStage(cur);
requestAnimationFrame(frame);
