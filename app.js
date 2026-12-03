'use strict';

/* ============================================================
   Sorteo del Torneo — lógica (estado, puntuación, sorteo)
   ============================================================ */

/* Datos compartidos con la landing (index.html) a través de js/store.js */
const Store = window.SorteoStore;
const UNDO_LIMIT = 100;
const DECK_BOXES = Store.DECK_BOXES;
const prizeInfo = Store.prizeInfo;
const clampEntries = Store.clampEntries;
const freshPrizes = Store.freshPrizes;
const uid = Store.uid;

/* ---------- Estado ---------- */

let state = Store.load();
let undoStack = [];
let drawing = false;
let editingId = null;

function save() {
  Store.save(state);
}

// Si la landing (u otra pestaña) cambia la lista, se refleja aquí al momento.
Store.subscribe(next => {
  if (drawing) return;
  state = next;
  undoStack = [];
  if (editingId && !state.players.some(p => p.id === editingId)) editingId = null;
  render();
});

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
  $('#stage').classList.remove('is-revealed', 'is-grand');
  editingId = null;
  save();
  render();
}

/* ---------- Participaciones ---------- */

function total(p) {
  return clampEntries(p.entries);
}

function winnerIds() {
  return new Set(state.prizes.filter(z => z.winnerId).map(z => z.winnerId));
}

function prizesOf(id) {
  return state.prizes.filter(z => z.winnerId === id);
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

function nameTaken(name, exceptId) {
  const n = name.toLowerCase();
  return state.players.some(p => p.id !== exceptId && p.name.toLowerCase() === n);
}

function addPlayer(name, entries) {
  name = name.trim();
  entries = clampEntries(entries);
  if (!name || drawing) return false;
  if (entries < 1) { alert('El número de participaciones debe ser 1 o más.'); return false; }
  if (nameTaken(name)) { alert(`Ya existe un participante llamado «${name}».`); return false; }
  mutate(s => s.players.push({ id: uid(), name, entries }));
  return true;
}

function updatePlayer(id, name, entries) {
  const p = state.players.find(x => x.id === id);
  if (!p || drawing) return false;
  name = name.trim();
  entries = clampEntries(entries);
  if (!name) return false;
  if (entries < 1) { alert('El número de participaciones debe ser 1 o más.'); return false; }
  if (nameTaken(name, id)) { alert(`Ya existe un participante llamado «${name}».`); return false; }
  editingId = null;
  if (name === p.name && entries === p.entries) { render(); return true; }
  mutate(s => {
    const q = s.players.find(x => x.id === id);
    q.name = name;
    q.entries = entries;
    // Mantiene el nombre del ganador al día en los premios ya sorteados.
    s.prizes.forEach(z => { if (z.winnerId === id) z.winnerName = name; });
  });
  return true;
}

function playerAction(id, act) {
  const p = state.players.find(x => x.id === id);
  if (!p || drawing) return;
  switch (act) {
    case 'edit':
      editingId = id;
      render();
      {
        const input = document.querySelector(`.player[data-id="${CSS.escape(id)}"] .edit-name`);
        if (input) { input.focus(); input.select(); }
      }
      break;
    case 'cancel':
      editingId = null;
      render();
      break;
    case 'remove': {
      const won = prizesOf(id);
      const msg = won.length
        ? `¿Borrar a ${p.name}? Ya ha ganado ${won.length === 1 ? `«${prizeInfo(won[0]).name}»` : `${won.length} premios`}; volverán a quedar sin sortear.`
        : `¿Borrar a ${p.name}?`;
      if (confirm(msg)) {
        if (editingId === id) editingId = null;
        mutate(s => {
          s.players = s.players.filter(x => x.id !== id);
          s.prizes.forEach(z => { if (z.winnerId === id) { z.winnerId = null; z.winnerName = null; } });
        });
      }
      break;
    }
  }
}

/** Sortea un premio (el siguiente de la lista) entre quienes siguen en el bombo. */
async function drawOne({ fast = false } = {}) {
  const prize = nextPrize();
  const pool = eligible();
  if (!prize || !pool.length) return false;

  const winner = weightedPick(pool);
  const info = prizeInfo(prize);
  const label = prizeLabel(prize);
  await animateDraw(pool.map(p => p.name), winner.name, label, info.grand, fast);
  mutate(s => {
    const z = s.prizes.find(x => x.id === prize.id);
    z.winnerId = winner.id;
    z.winnerName = winner.name;
  });
  celebrate(winner.name, label, info.grand);
  return true;
}

async function runDraw(task) {
  if (drawing) return;
  editingId = null;
  drawing = true;
  render();
  try {
    await task();
  } finally {
    drawing = false;
    render();
  }
}

/* Por separado: un premio cada vez. */
function drawNext() {
  return runDraw(() => drawOne());
}

/* En bloque: todos los premios restantes seguidos, cada uno con ganador distinto. */
function drawAll() {
  const left = state.prizes.filter(z => !z.winnerId).length;
  if (!left || !eligible().length) return;
  return runDraw(async () => {
    while (nextPrize() && eligible().length) {
      const isLast = state.prizes.filter(z => !z.winnerId).length === 1;
      await drawOne({ fast: !isLast });
      await wait(isLast ? 0 : 1100);
    }
  });
}

/* Lote completo: un único ganador se lleva todos los premios que quedan. */
function drawLot() {
  const left = state.prizes.filter(z => !z.winnerId);
  const pool = eligible();
  if (!left.length || !pool.length) return;
  if (!confirm(`¿Sortear el lote completo (${left.length} premio${left.length === 1 ? '' : 's'}) para un único ganador?`)) return;
  return runDraw(async () => {
    const winner = weightedPick(pool);
    const label = `Lote completo · ${left.length} premio${left.length === 1 ? '' : 's'}`;
    await animateDraw(pool.map(p => p.name), winner.name, label, true);
    mutate(s => s.prizes.forEach(z => {
      if (!z.winnerId) { z.winnerId = winner.id; z.winnerName = winner.name; }
    }));
    celebrate(winner.name, label, true);
  });
}

const wait = ms => new Promise(r => setTimeout(r, ms));

/** Nombre visible del premio: «Caja para mazos 3/10» o «Tapete · Premio gordo». */
function prizeLabel(z) {
  const info = prizeInfo(z);
  if (info.grand) return `${info.name} · Premio gordo`;
  const n = state.prizes.filter(x => !prizeInfo(x).grand).indexOf(z) + 1;
  return `${info.name} ${n}/${DECK_BOXES}`;
}

function resetDraw() {
  if (drawing || !state.prizes.some(z => z.winnerId)) return;
  if (!confirm('¿Reiniciar el sorteo? Se borrarán los ganadores; los participantes se mantienen.')) return;
  mutate(s => s.prizes.forEach(z => { z.winnerId = null; z.winnerName = null; }));
  setStage('', '', '');
}

function resetAll() {
  if (drawing) return;
  if (!confirm('¿Borrar todo? Se eliminarán participantes y ganadores.')) return;
  editingId = null;
  mutate(s => { s.players = []; s.prizes = freshPrizes(); });
  setStage('', '', '');
}

/* ---------- Animación del sorteo ----------
   animateDraw(names, winnerName, prizeName) -> Promise
   Muestra nombres pasando por el escenario y se detiene en el ganador. */

function animateDraw(names, winnerName, prizeName, grand, fast) {
  const stage = $('#stage');
  stage.classList.toggle('is-grand', !!grand);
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
    const steps = fast ? 12 : grand ? 40 : 26; // el premio gordo se hace esperar más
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

function celebrate(winnerName, prizeName, grand) {
  const stage = $('#stage');
  setStage(prizeName, winnerName, grand ? '¡Se lleva el premio gordo!' : '¡Enhorabuena!');
  stage.classList.toggle('is-grand', !!grand);
  stage.classList.remove('is-revealed');
  void stage.offsetWidth;
  stage.classList.add('is-revealed');
  sparkleBurst(grand);
}

/** Estallido de chispas (solo presentación). Los elementos se eliminan solos. */
function sparkleBurst(grand) {
  const host = $('#stage-burst');
  if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  host.replaceChildren();
  const colors = ['#f6eed2', '#5aa2e8', '#a78bc9', '#e8603f', '#4fb36b', '#f3d999', '#f3d999'];
  const count = grand ? 72 : 36;
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    s.className = 'spark' + (i % 3 === 0 ? ' spark-star' : '');
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const dist = (grand ? 120 : 90) + Math.random() * (grand ? 190 : 130);
    s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(angle) * dist * 0.75}px`);
    s.style.setProperty('--c', colors[i % colors.length]);
    s.style.setProperty('--d', `${700 + Math.random() * 600}ms`);
    s.style.setProperty('--s', `${0.6 + Math.random() * 0.9}`);
    s.addEventListener('animationend', () => s.remove(), { once: true });
    host.appendChild(s);
  }
  setTimeout(() => host.replaceChildren(), grand ? 2200 : 1800);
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
    const won = prizesOf(p.id);
    const prize = won[0];
    const hasPrize = won.length > 0;
    const prob = !hasPrize && poolSum > 0 ? t / poolSum : 0;
    const editing = editingId === p.id;

    node.dataset.id = p.id;
    node.classList.toggle('has-prize', hasPrize);
    node.classList.toggle('is-editing', editing);
    node.querySelector('.player-name').textContent = p.name;
    node.querySelector('.player-stats').textContent = !hasPrize ? ''
      : won.length > 1 ? `Lote completo: ${won.length} premios` : `Premio: ${prizeLabel(prize)}`;

    node.querySelector('.player-total').textContent = `${t} ${t === 1 ? 'participación' : 'participaciones'}`;
    node.querySelector('.player-prob').textContent = hasPrize
      ? 'Ya tiene premio'
      : `${(prob * 100).toFixed(1).replace('.', ',')} %`;
    node.querySelector('.prob-bar > span').style.width = `${(prob * 100).toFixed(2)}%`;

    const form = node.querySelector('.player-edit');
    form.hidden = !editing;
    if (editing) {
      form.querySelector('.edit-name').value = p.name;
      form.querySelector('.edit-entries').value = t;
    }

    node.querySelectorAll('button, input').forEach(b => { b.disabled = drawing; });
    list.appendChild(node);
  }

  $('#players-empty').hidden = state.players.length > 0;
  $('#totals').textContent = state.players.length
    ? `${state.players.length} participante${state.players.length === 1 ? '' : 's'} · ${grand} participaciones en total`
    : '';
}

function renderPrizes() {
  const list = $('#prize-list');
  const next = nextPrize();
  list.replaceChildren();
  state.prizes.forEach((z, i) => {
    const info = prizeInfo(z);
    const li = document.createElement('li');
    li.className = 'prize';
    li.classList.toggle('is-grand', info.grand);
    li.classList.toggle('is-next', z === next);
    li.classList.toggle('is-won', !!z.winnerId);

    const num = document.createElement('span');
    num.className = 'prize-num';
    num.textContent = info.grand ? '★' : i + 1;

    const name = document.createElement('span');
    name.className = 'prize-name';
    name.textContent = info.name;
    if (info.grand) {
      const tag = document.createElement('span');
      tag.className = 'prize-tag';
      tag.textContent = 'Premio gordo';
      name.append(' ', tag);
    }

    const winner = document.createElement('span');
    winner.className = 'prize-winner';
    winner.textContent = z.winnerName || '';

    li.append(num, name, winner);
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
  $('#draw-all-btn').disabled = btn.disabled;
  $('#draw-lot-btn').disabled = btn.disabled;
  if (drawing) btn.textContent = 'Sorteando…';
  else if (!next) btn.textContent = 'Sorteo completado';
  else btn.textContent = prizeInfo(next).grand
    ? 'Sortear el premio gordo: Tapete'
    : `Sortear: ${prizeLabel(next)}`;
  btn.classList.toggle('is-grand', !!next && prizeInfo(next).grand);

  const hint = $('#stage-hint');
  if (!drawing && !$('#stage-name').textContent) {
    if (!next) hint.textContent = 'Todos los premios han sido repartidos.';
    else if (!pool.length) hint.textContent = state.players.length
      ? 'No quedan participantes sin premio.'
      : 'Añade participantes para empezar.';
    else hint.textContent = `${pool.length} participante${pool.length === 1 ? '' : 's'} en el bombo`;
  }
}

/* ---------- Eventos ---------- */

$('#add-player-form').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('#player-name');
  const entries = $('#player-entries');
  if (addPlayer(input.value, entries.value)) {
    input.value = '';
    entries.value = 1;
  }
  input.focus();
});

$('#player-list').addEventListener('submit', e => {
  const form = e.target.closest('.player-edit');
  if (!form) return;
  e.preventDefault();
  const id = form.closest('.player').dataset.id;
  updatePlayer(id, form.querySelector('.edit-name').value, form.querySelector('.edit-entries').value);
});

$('#player-list').addEventListener('keydown', e => {
  if (e.key === 'Escape' && e.target.closest('.player-edit')) {
    editingId = null;
    render();
  }
});

$('#player-list').addEventListener('click', e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const li = btn.closest('.player');
  playerAction(li.dataset.id, btn.dataset.act);
});

$('#undo-btn').addEventListener('click', undo);
$('#draw-btn').addEventListener('click', drawNext);
$('#draw-all-btn').addEventListener('click', drawAll);
$('#draw-lot-btn').addEventListener('click', drawLot);
$('#reset-draw-btn').addEventListener('click', resetDraw);
$('#reset-all-btn').addEventListener('click', resetAll);

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.matches('input')) {
    e.preventDefault();
    undo();
  }
});

render();
