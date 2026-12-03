'use strict';

/* ============================================================
   Sorteo del Torneo — lógica (estado, puntuación, sorteo)
   ============================================================ */

const STORAGE_KEY = 'sorteo-torneo-v1';
const UNDO_LIMIT = 100;
const PRIZE_COUNT = 10;

const POINTS = { played: 1, won: 2, second: 1 };

function defaultPrizes() {
  return Array.from({ length: PRIZE_COUNT }, (_, i) => ({
    id: uid(),
    name: `Premio ${i + 1}`,
    winnerId: null,
    winnerName: null,
  }));
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/* ---------- Estado ---------- */

let state = load();
let undoStack = [];
let drawing = false;

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data.players) && Array.isArray(data.prizes)) {
        while (data.prizes.length < PRIZE_COUNT) {
          data.prizes.push({ id: uid(), name: `Premio ${data.prizes.length + 1}`, winnerId: null, winnerName: null });
        }
        return data;
      }
    }
  } catch (e) { /* almacenamiento no disponible o corrupto */ }
  return { players: [], prizes: defaultPrizes() };
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) { /* sin persistencia: la app sigue funcionando */ }
}

/** Aplica un cambio guardando una instantánea para poder deshacer. */
function mutate(fn) {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  fn(state);
  save();
  render();
}

function undo() {
  if (!undoStack.length || drawing) return;
  state = JSON.parse(undoStack.pop());
  setStage('', '', '');
  $('#stage').classList.remove('is-revealed');
  save();
  render();
}

/* ---------- Puntuación ---------- */

function total(p) {
  return Math.max(0, p.played * POINTS.played + p.won * POINTS.won + p.second * POINTS.second + p.manual);
}

function winnerIds() {
  return new Set(state.prizes.filter(z => z.winnerId).map(z => z.winnerId));
}

/** Jugadores que pueden ganar el siguiente premio (con participaciones y sin premio). */
function eligible() {
  const won = winnerIds();
  return state.players.filter(p => !won.has(p.id) && total(p) > 0);
}

function nextPrize() {
  return state.prizes.find(z => !z.winnerId) || null;
}

/** Número aleatorio uniforme en [0, 1) usando crypto si está disponible. */
function random() {
  if (window.crypto && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

function weightedPick(players) {
  const sum = players.reduce((s, p) => s + total(p), 0);
  let r = random() * sum;
  for (const p of players) {
    r -= total(p);
    if (r < 0) return p;
  }
  return players[players.length - 1];
}

/* ---------- Acciones ---------- */

function addPlayer(name) {
  name = name.trim();
  if (!name) return;
  if (state.players.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    alert(`Ya existe un jugador llamado «${name}».`);
    return;
  }
  mutate(s => s.players.push({ id: uid(), name, played: 0, won: 0, second: 0, manual: 0 }));
}

function playerAction(id, act) {
  const p = state.players.find(x => x.id === id);
  if (!p || drawing) return;
  switch (act) {
    case 'played': mutate(() => { p.played++; }); break;
    case 'won':    mutate(() => { p.played++; p.won++; }); break;
    case 'second': mutate(() => { p.played++; p.second++; }); break;
    case 'plus':   mutate(() => { p.manual++; }); break;
    case 'minus':
      if (total(p) > 0) mutate(() => { p.manual--; });
      break;
    case 'remove':
      if (confirm(`¿Quitar a ${p.name}?`)) {
        mutate(s => { s.players = s.players.filter(x => x.id !== id); });
      }
      break;
  }
}

async function drawNext() {
  if (drawing) return;
  const prize = nextPrize();
  const pool = eligible();
  if (!prize || !pool.length) return;

  const winner = weightedPick(pool);
  drawing = true;
  render();
  try {
    await animateDraw(pool.map(p => p.name), winner.name, prize.name);
  } finally {
    drawing = false;
  }
  mutate(s => {
    const z = s.prizes.find(x => x.id === prize.id);
    z.winnerId = winner.id;
    z.winnerName = winner.name;
  });
  celebrate(winner.name, prize.name);
}

function resetDraw() {
  if (drawing || !state.prizes.some(z => z.winnerId)) return;
  if (!confirm('¿Reiniciar el sorteo? Se borrarán los ganadores (los nombres de premios se mantienen).')) return;
  mutate(s => s.prizes.forEach(z => { z.winnerId = null; z.winnerName = null; }));
  setStage('', '', '');
}

function resetAll() {
  if (drawing) return;
  if (!confirm('¿Borrar todo? Se eliminarán jugadores, participaciones, premios y ganadores.')) return;
  mutate(s => { s.players = []; s.prizes = defaultPrizes(); });
  setStage('', '', '');
}

/* ---------- Animación del sorteo ----------
   animateDraw(names, winnerName, prizeName) -> Promise
   Muestra nombres pasando por el escenario y se detiene en el ganador. */

function animateDraw(names, winnerName, prizeName) {
  const stage = $('#stage');
  const nameEl = $('#stage-name');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  setStage(prizeName, '', 'Barajando…');
  stage.classList.remove('is-revealed');
  stage.classList.add('is-drawing');
  // En móvil, asegura que el escenario esté a la vista (solo presentación).
  const r = stage.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) {
    stage.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  }

  return new Promise(resolve => {
    if (reduce || names.length < 2) {
      setTimeout(() => finish(), reduce ? 400 : 900);
      return;
    }
    const steps = 26;
    let i = 0;
    let last = -1;
    const tick = () => {
      let idx;
      do { idx = Math.floor(Math.random() * names.length); } while (idx === last && names.length > 1);
      last = idx;
      nameEl.textContent = names[idx];
      nameEl.classList.remove('flip');
      void nameEl.offsetWidth; // reinicia la animación CSS
      nameEl.classList.add('flip');
      i++;
      if (i < steps) {
        const delay = 50 + Math.pow(i / steps, 3) * 380; // va frenando
        setTimeout(tick, delay);
      } else {
        setTimeout(finish, 420);
      }
    };
    tick();

    function finish() {
      stage.classList.remove('is-drawing');
      nameEl.classList.remove('flip');
      resolve();
    }
  });
}

function celebrate(winnerName, prizeName) {
  const stage = $('#stage');
  setStage(prizeName, winnerName, '¡Enhorabuena!');
  stage.classList.remove('is-revealed');
  void stage.offsetWidth;
  stage.classList.add('is-revealed');
  sparkleBurst();
}

/** Estallido de chispas (solo presentación). Los elementos se eliminan solos. */
function sparkleBurst() {
  const host = $('#stage-burst');
  if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  host.replaceChildren();
  const colors = ['#f6eed2', '#5aa2e8', '#a78bc9', '#e8603f', '#4fb36b', '#f3d999', '#f3d999'];
  const count = 36;
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    s.className = 'spark' + (i % 3 === 0 ? ' spark-star' : '');
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 90 + Math.random() * 130;
    s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(angle) * dist * 0.75}px`);
    s.style.setProperty('--c', colors[i % colors.length]);
    s.style.setProperty('--d', `${700 + Math.random() * 600}ms`);
    s.style.setProperty('--s', `${0.6 + Math.random() * 0.9}`);
    s.addEventListener('animationend', () => s.remove(), { once: true });
    host.appendChild(s);
  }
  setTimeout(() => host.replaceChildren(), 1800);
}

function setStage(prize, name, hint) {
  $('#stage-prize').textContent = prize;
  $('#stage-name').textContent = name;
  $('#stage-hint').textContent = hint;
}

/* ---------- Render ---------- */

const $ = sel => document.querySelector(sel);

function render() {
  renderPlayers();
  renderPrizes();
  renderControls();
}

function renderPlayers() {
  const list = $('#player-list');
  const tpl = $('#player-tpl');
  const won = winnerIds();
  const pool = eligible();
  const poolSum = pool.reduce((s, p) => s + total(p), 0);
  const grand = state.players.reduce((s, p) => s + total(p), 0);

  list.replaceChildren();
  const sorted = [...state.players].sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name, 'es'));

  for (const p of sorted) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    const t = total(p);
    const hasPrize = won.has(p.id);
    const prob = !hasPrize && poolSum > 0 ? t / poolSum : 0;

    node.dataset.id = p.id;
    node.classList.toggle('has-prize', hasPrize);
    node.querySelector('.player-name').textContent = p.name;

    const parts = [`${p.played} partida${p.played === 1 ? '' : 's'}`];
    if (p.won) parts.push(`${p.won} victoria${p.won === 1 ? '' : 's'}`);
    if (p.second) parts.push(`${p.second} 2.º`);
    if (p.manual) parts.push(`ajuste ${p.manual > 0 ? '+' : ''}${p.manual}`);
    node.querySelector('.player-stats').textContent = parts.join(' · ');

    node.querySelector('.player-total').textContent = `${t} ${t === 1 ? 'participación' : 'participaciones'}`;
    node.querySelector('.player-prob').textContent = hasPrize
      ? 'Ya tiene premio'
      : `${(prob * 100).toFixed(1).replace('.', ',')} %`;
    node.querySelector('.prob-bar > span').style.width = `${(prob * 100).toFixed(2)}%`;

    node.querySelectorAll('button').forEach(b => { b.disabled = drawing; });
    node.querySelector('[data-act="minus"]').disabled = drawing || t <= 0;
    list.appendChild(node);
  }

  $('#players-empty').hidden = state.players.length > 0;
  $('#totals').textContent = state.players.length
    ? `${state.players.length} jugador${state.players.length === 1 ? '' : 'es'} · ${grand} participaciones en total`
    : '';
}

function renderPrizes() {
  const list = $('#prize-list');
  const next = nextPrize();
  // Si el usuario está escribiendo un nombre de premio, no reconstruir la lista.
  const active = document.activeElement;
  if (active && active.classList.contains('prize-input') && list.contains(active)) {
    list.querySelectorAll('li').forEach((li, i) => {
      const z = state.prizes[i];
      li.classList.toggle('is-next', z === next);
      li.classList.toggle('is-won', !!z.winnerId);
      li.querySelector('.prize-winner').textContent = z.winnerName || '';
    });
    return;
  }

  list.replaceChildren();
  state.prizes.forEach((z, i) => {
    const li = document.createElement('li');
    li.className = 'prize';
    li.classList.toggle('is-next', z === next);
    li.classList.toggle('is-won', !!z.winnerId);

    const num = document.createElement('span');
    num.className = 'prize-num';
    num.textContent = i + 1;

    const input = document.createElement('input');
    input.className = 'prize-input';
    input.type = 'text';
    input.maxLength = 60;
    input.value = z.name;
    input.setAttribute('aria-label', `Nombre del premio ${i + 1}`);
    input.disabled = drawing;
    input.addEventListener('change', () => {
      const v = input.value.trim() || `Premio ${i + 1}`;
      if (v !== z.name) mutate(s => { s.prizes[i].name = v; });
      else input.value = v;
    });

    const winner = document.createElement('span');
    winner.className = 'prize-winner';
    winner.textContent = z.winnerName || '';

    li.append(num, input, winner);
    list.appendChild(li);
  });
}

function renderControls() {
  const next = nextPrize();
  const pool = eligible();
  const btn = $('#draw-btn');
  $('#undo-btn').disabled = drawing || undoStack.length === 0;
  $('#reset-draw-btn').disabled = drawing || !state.prizes.some(z => z.winnerId);
  $('#reset-all-btn').disabled = drawing;

  btn.disabled = drawing || !next || !pool.length;
  if (drawing) btn.textContent = 'Sorteando…';
  else if (!next) btn.textContent = 'Sorteo completado';
  else btn.textContent = `Sortear: ${next.name}`;

  const hint = $('#stage-hint');
  if (!drawing && !$('#stage-name').textContent) {
    if (!next) hint.textContent = 'Todos los premios han sido repartidos.';
    else if (!pool.length) hint.textContent = state.players.length
      ? 'No quedan jugadores con participaciones sin premio.'
      : 'Añade jugadores para empezar.';
    else hint.textContent = `${pool.length} jugador${pool.length === 1 ? '' : 'es'} en el bombo`;
  }
}

/* ---------- Eventos ---------- */

$('#add-player-form').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('#player-name');
  addPlayer(input.value);
  input.value = '';
  input.focus();
});

$('#player-list').addEventListener('click', e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const li = btn.closest('.player');
  playerAction(li.dataset.id, btn.dataset.act);
});

$('#undo-btn').addEventListener('click', undo);
$('#draw-btn').addEventListener('click', drawNext);
$('#reset-draw-btn').addEventListener('click', resetDraw);
$('#reset-all-btn').addEventListener('click', resetAll);

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.matches('input')) {
    e.preventDefault();
    undo();
  }
});

render();
