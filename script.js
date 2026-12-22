'use strict';

/* ============================================================
   Snakes & Ladders — game logic + SVG board rendering
   ============================================================ */

// Classic board layout (boustrophedon, cell 1 = bottom-left).
const LADDERS = [
  { from: 1, to: 38 },
  { from: 4, to: 14 },
  { from: 9, to: 31 },
  { from: 21, to: 42 },
  { from: 28, to: 84 },
  { from: 36, to: 44 },
  { from: 51, to: 67 },
  { from: 71, to: 91 },
  { from: 80, to: 100 },
];

const SNAKES = [
  { from: 16, to: 6 },
  { from: 47, to: 26 },
  { from: 49, to: 11 },
  { from: 56, to: 53 },
  { from: 62, to: 19 },
  { from: 64, to: 60 },
  { from: 87, to: 24 },
  { from: 93, to: 73 },
  { from: 95, to: 75 },
  { from: 98, to: 78 },
];

const SNAKE_COLORS = [
  '#16a34a', '#f97316', '#8b5cf6', '#0d9488', '#dc2626',
  '#eab308', '#ec4899', '#0ea5e9', '#84cc16', '#a855f7',
];

const ROW_COLORS = [
  '#fecaca', '#fed7aa', '#fde68a', '#bef264', '#a7f3d0',
  '#99f6e4', '#bae6fd', '#c7d2fe', '#e9d5ff', '#fbcfe8',
];

const PLAYER_PRESETS = [
  { color: '#ef4444', light: '#fca5a5', dark: '#dc2626' },
  { color: '#3b82f6', light: '#93c5fd', dark: '#2563eb' },
  { color: '#10b981', light: '#6ee7b7', dark: '#059669' },
  { color: '#f59e0b', light: '#fcd34d', dark: '#d97706' },
];

const NS = 'http://www.w3.org/2000/svg';
const BOARD_INNER = 14;
const BOARD_SIZE = 972;
const CELL = BOARD_SIZE / 10;

let players = [];
let current = 0;
let rolling = false;
let muted = false;
let audioCtx = null;
let selectedCount = 2;
let gameActive = false;

const tokenEls = [];
let playerCards = [];
let playerOptionBtns = [];

const svg = () => document.getElementById('board');

/* ---------- geometry helpers ---------- */
function cellCenter(n) {
  const idx = n - 1;
  const row = Math.floor(idx / 10);
  const pos = idx % 10;
  const col = row % 2 === 0 ? pos : 9 - pos;
  return {
    x: BOARD_INNER + col * CELL + CELL / 2,
    y: BOARD_INNER + (9 - row) * CELL + CELL / 2,
  };
}

function el(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
}

function wait(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

/* ---------- SVG drawing helpers ---------- */
function radialGrad(id, light, dark) {
  const g = el('radialGradient', { id, cx: '35%', cy: '30%', r: '75%' });
  g.appendChild(el('stop', { offset: '0%', 'stop-color': light }));
  g.appendChild(el('stop', { offset: '55%', 'stop-color': dark }));
  g.appendChild(el('stop', { offset: '100%', 'stop-color': dark }));
  return g;
}

function starEl(cx, cy, outer, inner, fill) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`);
  }
  return el('polygon', {
    points: pts.join(' '),
    fill,
    stroke: '#ffffff',
    'stroke-width': 2,
    'stroke-linejoin': 'round',
  });
}

function outlinedLine(x1, y1, x2, y2, color, width) {
  return [
    el('line', { x1, y1, x2, y2, stroke: '#ffffff', 'stroke-width': width + 6, 'stroke-linecap': 'round' }),
    el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width, 'stroke-linecap': 'round' }),
  ];
}

function drawLadder(from, to) {
  const b = cellCenter(from);
  const t = cellCenter(to);
  const dx = t.x - b.x;
  const dy = t.y - b.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const half = 16;
  const railColor = '#b45309';
  const rungColor = '#f59e0b';

  const rails = [
    [{ x: b.x + nx * half, y: b.y + ny * half }, { x: t.x + nx * half, y: t.y + ny * half }],
    [{ x: b.x - nx * half, y: b.y - ny * half }, { x: t.x - nx * half, y: t.y - ny * half }],
  ];
  for (const [a, z] of rails) {
    outlinedLine(a.x, a.y, z.x, z.y, railColor, 7).forEach((l) => svg().appendChild(l));
  }

  const rungs = 9;
  for (let i = 1; i < rungs; i++) {
    const f = i / rungs;
    const rx = b.x + dx * f;
    const ry = b.y + dy * f;
    outlinedLine(rx + nx * half, ry + ny * half, rx - nx * half, ry - ny * half, rungColor, 5)
      .forEach((l) => svg().appendChild(l));
  }
}

function snakePath(headN, tailN) {
  const h = cellCenter(headN);
  const t = cellCenter(tailN);
  const dx = h.x - t.x;
  const dy = h.y - t.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const off = 55 + len * 0.18;
  const cx1 = t.x + dx * 0.28 + nx * off;
  const cy1 = t.y + dy * 0.28 + ny * off;
  const cx2 = t.x + dx * 0.72 - nx * off;
  const cy2 = t.y + dy * 0.72 - ny * off;
  return {
    d: `M ${t.x} ${t.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${h.x} ${h.y}`,
    h, t,
    dir: { x: dx / len, y: dy / len },
  };
}

function drawSnake(headN, tailN, color) {
  const { d, h, dir } = snakePath(headN, tailN);

  svg().appendChild(el('path', { d, fill: 'none', stroke: '#ffffff', 'stroke-width': 27, 'stroke-linecap': 'round' }));
  svg().appendChild(el('path', { d, fill: 'none', stroke: color, 'stroke-width': 19, 'stroke-linecap': 'round' }));

  svg().appendChild(el('circle', { cx: h.x, cy: h.y, r: 17, fill: color, stroke: '#ffffff', 'stroke-width': 4 }));

  const px = dir.x;
  const py = dir.y;
  const ex = -py;
  const ey = px;
  for (const s of [1, -1]) {
    const ox = h.x + px * 4 + ex * 7 * s;
    const oy = h.y + py * 4 + ey * 7 * s;
    svg().appendChild(el('circle', { cx: ox, cy: oy, r: 4.5, fill: '#ffffff' }));
    svg().appendChild(el('circle', { cx: ox + px * 1.5, cy: oy + py * 1.5, r: 2, fill: '#111827' }));
  }

  const bx = h.x + px * 14;
  const by = h.y + py * 14;
  const tx = h.x + px * 27;
  const ty = h.y + py * 27;
  svg().appendChild(el('line', { x1: bx, y1: by, x2: tx, y2: ty, stroke: '#dc2626', 'stroke-width': 2.5, 'stroke-linecap': 'round' }));
  for (const s of [1, -1]) {
    svg().appendChild(el('line', {
      x1: tx, y1: ty,
      x2: tx + px * 7 + ex * 5 * s, y2: ty + py * 7 + ey * 5 * s,
      stroke: '#dc2626', 'stroke-width': 2.5, 'stroke-linecap': 'round',
    }));
  }
}

/* ---------- build the board ---------- */
function buildBoard() {
  const s = svg();

  const defs = el('defs', {});
  const frameGrad = el('linearGradient', { id: 'frameGrad', x1: '0', y1: '0', x2: '1', y2: '1' });
  frameGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#7c3aed' }));
  frameGrad.appendChild(el('stop', { offset: '50%', 'stop-color': '#ec4899' }));
  frameGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#f59e0b' }));
  defs.appendChild(frameGrad);
  PLAYER_PRESETS.forEach((p, i) => {
    defs.appendChild(radialGrad(`tok${i}`, p.light, p.dark));
  });
  s.appendChild(defs);

  // frame
  s.appendChild(el('rect', { x: 0, y: 0, width: 1000, height: 1000, rx: 30, fill: 'url(#frameGrad)' }));
  s.appendChild(el('rect', { x: BOARD_INNER, y: BOARD_INNER, width: BOARD_SIZE, height: BOARD_SIZE, rx: 18, fill: '#ffffff' }));

  // cells
  for (let n = 1; n <= 100; n++) {
    const c = cellCenter(n);
    const row = Math.floor((n - 1) / 10);
    s.appendChild(el('rect', {
      x: c.x - CELL / 2 + 1,
      y: c.y - CELL / 2 + 1,
      width: CELL - 2,
      height: CELL - 2,
      rx: 8,
      fill: ROW_COLORS[row],
    }));
  }

  // start & finish stars
  const start = cellCenter(1);
  const finish = cellCenter(100);
  s.appendChild(starEl(start.x, start.y, CELL * 0.26, CELL * 0.12, '#059669'));
  s.appendChild(starEl(finish.x, finish.y, CELL * 0.26, CELL * 0.12, '#f59e0b'));

  // ladders then snakes (beneath numbers)
  LADDERS.forEach((l) => drawLadder(l.from, l.to));
  SNAKES.forEach((sn, i) => drawSnake(sn.from, sn.to, SNAKE_COLORS[i % SNAKE_COLORS.length]));

  // numbers (on top of artwork)
  for (let n = 1; n <= 100; n++) {
    const c = cellCenter(n);
    s.appendChild(el('text', {
      x: c.x - CELL / 2 + 9,
      y: c.y - CELL / 2 + 27,
      'font-family': 'Fredoka, sans-serif',
      'font-size': 30,
      'font-weight': 700,
      fill: '#1e293b',
      stroke: '#ffffff',
      'stroke-width': 4,
      'paint-order': 'stroke',
      'text-anchor': 'start',
    }, String(n)));
  }

  // labels
  s.appendChild(el('text', {
    x: start.x, y: start.y + CELL * 0.42, 'text-anchor': 'middle',
    'font-family': 'Fredoka, sans-serif', 'font-size': 15, 'font-weight': 600,
    fill: '#047857', stroke: '#ffffff', 'stroke-width': 3, 'paint-order': 'stroke',
  }, 'START'));

  s.appendChild(el('text', {
    x: finish.x, y: finish.y + CELL * 0.38, 'text-anchor': 'middle',
    'font-family': 'Fredoka, sans-serif', 'font-size': 15, 'font-weight': 600,
    fill: '#b45309', stroke: '#ffffff', 'stroke-width': 3, 'paint-order': 'stroke',
  }, 'FINISH'));
}

/* ---------- tokens ---------- */
function buildTokens() {
  const s = svg();
  tokenEls.forEach((t) => t.remove());
  tokenEls.length = 0;
  players.forEach((p) => {
    const t = el('circle', {
      r: CELL * 0.19,
      fill: `url(#tok${p.index})`,
      stroke: '#ffffff',
      'stroke-width': 4,
      style: 'filter: drop-shadow(0 3px 3px rgba(0,0,0,.45)); transition: cx .15s ease, cy .15s ease;',
    });
    s.appendChild(t);
    tokenEls.push(t);
  });
}

function displayPos(pos) {
  return pos === 0 ? 1 : pos;
}

function setTokenPosition(player, pos, dur = 150) {
  const c = cellCenter(displayPos(pos));
  const t = tokenEls[player.index];
  t.style.transition = `cx ${dur}ms ease, cy ${dur}ms ease`;
  t.setAttribute('cx', c.x);
  t.setAttribute('cy', c.y);
}

function renderAllTokens() {
  const counts = {};
  players.forEach((p) => {
    const d = displayPos(p.pos);
    counts[d] = (counts[d] || 0) + 1;
  });
  players.forEach((p) => {
    const d = displayPos(p.pos);
    const c = cellCenter(d);
    let ox = 0;
    let oy = 0;
    if (counts[d] > 1) {
      const group = players.filter((q) => displayPos(q.pos) === d);
      const i = group.indexOf(p);
      const ang = (i / group.length) * Math.PI * 2 - Math.PI / 4;
      const r = CELL * 0.23;
      ox = Math.cos(ang) * r;
      oy = Math.sin(ang) * r;
    }
    const t = tokenEls[p.index];
    t.style.transition = 'cx .15s ease, cy .15s ease';
    t.setAttribute('cx', c.x + ox);
    t.setAttribute('cy', c.y + oy);
  });
}

/* ---------- dice ---------- */
const PIPS = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

function renderDice(v) {
  const face = document.getElementById('diceFace');
  face.innerHTML = '';
  for (let i = 1; i <= 9; i++) {
    const d = document.createElement('span');
    d.className = 'pip';
    if (PIPS[v].includes(i)) d.classList.add('on');
    face.appendChild(d);
  }
}

async function rollDice() {
  const diceEl = document.getElementById('dice');
  diceEl.classList.add('rolling');
  playSound('dice');
  const value = 1 + Math.floor(Math.random() * 6);
  for (let i = 0; i < 10; i++) {
    renderDice(1 + Math.floor(Math.random() * 6));
    await wait(70);
  }
  renderDice(value);
  diceEl.classList.remove('rolling');
  return value;
}

/* ---------- game flow ---------- */
async function animateJump(player, to) {
  setTokenPosition(player, to, 550);
  await wait(600);
}

async function animateMove(player, steps) {
  const target = player.pos + steps;
  if (target > 100) {
    setMessage(`${player.name} needs exactly ${100 - player.pos} to win!`);
    return false;
  }

  for (let p = player.pos + 1; p <= target; p++) {
    setTokenPosition(player, p);
    await wait(150);
  }
  player.pos = target;

  const ladder = LADDERS.find((l) => l.from === target);
  const snake = SNAKES.find((sn) => sn.from === target);

  if (ladder) {
    setMessage(`${player.name} climbed a ladder!  ${ladder.from} \u2192 ${ladder.to}  \u{1FA9C}`);
    playSound('ladder');
    await animateJump(player, ladder.to);
    player.pos = ladder.to;
  } else if (snake) {
    setMessage(`${player.name} slid down a snake!  ${snake.from} \u2192 ${snake.to}  \u{1F40D}`);
    playSound('snake');
    await animateJump(player, snake.to);
    player.pos = snake.to;
  } else {
    setMessage(`${player.name} rolled a ${steps}.`);
  }

  renderAllTokens();
  return true;
}

async function onRoll() {
  if (rolling) return;
  rolling = true;
  syncControls();

  const player = players[current];
  const value = await rollDice();
  const moved = await animateMove(player, value);

  if (player.pos === 100) {
    win(player);
    rolling = false;
    syncControls();
    return;
  }

  if (moved) {
    current = (current + 1) % players.length;
  }

  rolling = false;
  updatePlayers();
  maybeRunAI();
}

function win(player) {
  gameActive = false;
  playSound('win');
  document.getElementById('winText').textContent = `${player.name} Wins!`;
  document.getElementById('winSub').textContent = 'Reached cell 100!';
  document.getElementById('overlay').classList.add('show');
  spawnConfetti();
}

function resetGame() {
  players.forEach((p) => { p.pos = 0; });
  current = 0;
  gameActive = true;
  document.getElementById('overlay').classList.remove('show');
  document.getElementById('confetti').innerHTML = '';
  renderAllTokens();
  renderDice(6);
  updatePlayers();
  setMessage(`New game! ${players[0].name} rolls first.`);
  syncControls();
}

/* ---------- UI ---------- */
function buildPlayers() {
  const wrap = document.getElementById('players');
  wrap.innerHTML = '';
  playerCards = players.map((p) => {
    const card = document.createElement('div');
    card.className = 'player-card';
    card.innerHTML = `
      <span class="p-token" style="--c:${p.color}"></span>
      <span class="p-name">${p.name}</span>
      <span class="p-pos">Start</span>
    `;
    wrap.appendChild(card);
    return card;
  });
}

function updatePlayers() {
  playerCards.forEach((card, i) => {
    card.classList.toggle('active', i === current);
    card.querySelector('.p-pos').textContent =
      players[i].pos === 0 ? 'Start' : `Cell ${players[i].pos}`;
  });
  const turn = document.getElementById('turnIndicator');
  turn.textContent = `${players[current].name}'s turn`;
  turn.style.color = players[current].color;
  syncControls();
}

function setMessage(text) {
  document.getElementById('message').textContent = text;
}

/* ---------- player selection ---------- */
function setupPlayers(count) {
  players = [];
  const names = count === 1
    ? ['Player 1', 'Computer']
    : Array.from({ length: count }, (_, i) => `Player ${i + 1}`);
  for (let i = 0; i < count; i++) {
    const preset = PLAYER_PRESETS[i % PLAYER_PRESETS.length];
    players.push({
      name: names[i],
      color: preset.color,
      pos: 0,
      index: i,
      isAI: count === 1 && i === 1,
    });
  }
}

function selectCount(btn) {
  selectedCount = Number(btn.dataset.count);
  playerOptionBtns.forEach((o) => o.classList.toggle('active', o === btn));
}

function startGame() {
  setupPlayers(selectedCount);
  buildTokens();
  buildPlayers();
  document.getElementById('setupOverlay').classList.remove('show');
  resetGame();
}

function syncControls() {
  const rollBtn = document.getElementById('rollBtn');
  const p = players[current];
  rollBtn.disabled = rolling || Boolean(p && p.isAI);
}

function maybeRunAI() {
  const p = players[current];
  if (p && p.isAI && gameActive) {
    setMessage('Computer is thinking...');
    setTimeout(() => {
      if (gameActive && players[current] && players[current].isAI) onRoll();
    }, 900);
  }
}

/* ---------- sound ---------- */
function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  return audioCtx;
}

function beep(freq, dur, type, vol, delay) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime + (delay || 0);
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type || 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function playSound(kind) {
  if (kind === 'dice') {
    beep(300, 0.08, 'square', 0.08);
    beep(500, 0.06, 'square', 0.06, 0.07);
  } else if (kind === 'ladder') {
    [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.16, 'triangle', 0.1, i * 0.09));
  } else if (kind === 'snake') {
    [600, 450, 300, 180].forEach((f, i) => beep(f, 0.18, 'sawtooth', 0.07, i * 0.11));
  } else if (kind === 'win') {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => beep(f, 0.2, 'triangle', 0.12, i * 0.12));
  }
}

/* ---------- confetti ---------- */
function spawnConfetti() {
  const colors = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#facc15'];
  const layer = document.getElementById('confetti');
  layer.innerHTML = '';
  for (let i = 0; i < 120; i++) {
    const d = document.createElement('div');
    d.className = 'confetti';
    d.style.left = `${Math.random() * 100}%`;
    d.style.background = colors[i % colors.length];
    d.style.animationDuration = `${2 + Math.random() * 2}s`;
    d.style.animationDelay = `${Math.random() * 0.6}s`;
    d.style.transform = `scale(${0.6 + Math.random() * 0.8})`;
    layer.appendChild(d);
  }
  setTimeout(() => { layer.innerHTML = ''; }, 4500);
}

/* ---------- init ---------- */
function init() {
  buildBoard();

  playerOptionBtns = Array.from(document.querySelectorAll('.pcount'));
  playerOptionBtns.forEach((btn) => btn.addEventListener('click', () => selectCount(btn)));

  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('rollBtn').addEventListener('click', onRoll);
  document.getElementById('resetBtn').addEventListener('click', resetGame);
  document.getElementById('playAgain').addEventListener('click', resetGame);
  document.getElementById('playersBtn').addEventListener('click', () => {
    gameActive = false;
    document.getElementById('setupOverlay').classList.add('show');
  });
  document.getElementById('muteBtn').addEventListener('click', () => {
    muted = !muted;
    document.getElementById('muteBtn').textContent = muted ? 'Sound Off' : 'Sound On';
  });

  renderDice(6);
}

init();
