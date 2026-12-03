/* =====================================================================
   Almacén compartido de participantes y premios (localStorage).
   Lo usan la landing (index.html → js/registro.js) y el sorteo en
   directo (sorteo.html → app.js). Misma clave = misma lista.
   ===================================================================== */
(function () {
  'use strict';

  var KEY = 'sorteo-torneo-v2';
  var LEGACY_KEY = 'sorteo-torneo-v1';
  var MAX_ENTRIES = 9999;
  var DECK_BOXES = 10;

  /* Premios fijos: 10 cajas para mazos y, al final, el tapete (premio gordo). */
  var PRIZES = [];
  for (var i = 1; i <= DECK_BOXES; i++) PRIZES.push({ id: 'caja-' + i, name: 'Caja para mazos', grand: false });
  PRIZES.push({ id: 'tapete', name: 'Tapete de juego', grand: true });

  function uid() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function clampEntries(n) {
    n = Math.floor(Number(n));
    if (!isFinite(n)) return 0;
    return Math.min(MAX_ENTRIES, Math.max(0, n));
  }

  function freshPrizes() {
    return PRIZES.map(function (z) { return { id: z.id, winnerId: null, winnerName: null }; });
  }

  function prizeInfo(z) {
    for (var i = 0; i < PRIZES.length; i++) if (PRIZES[i].id === z.id) return PRIZES[i];
    return null;
  }

  /** Lee y normaliza el estado. Nunca lanza. */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && Array.isArray(data.players) && Array.isArray(data.prizes)) {
          return {
            mode: data.mode === 'lot' ? 'lot' : 'separate',
            players: data.players.map(function (p) {
              return { id: String(p.id || uid()), name: String(p.name), entries: clampEntries(p.entries) };
            }),
            prizes: PRIZES.map(function (z) {
              var old = data.prizes.filter(function (x) { return x.id === z.id; })[0];
              return { id: z.id, winnerId: old ? old.winnerId : null, winnerName: old ? old.winnerName : null };
            })
          };
        }
      }
      // Migración desde la primera versión (Jugó/Ganó/2.º): conserva nombres y total.
      var legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        var old = JSON.parse(legacy);
        if (old && Array.isArray(old.players)) {
          return {
            mode: 'separate',
            players: old.players.map(function (p) {
              return {
                id: String(p.id || uid()),
                name: String(p.name),
                entries: clampEntries((p.played || 0) + 2 * (p.won || 0) + (p.second || 0) + (p.manual || 0))
              };
            }),
            prizes: freshPrizes()
          };
        }
      }
    } catch (e) { /* almacenamiento no disponible o corrupto */ }
    return { mode: 'separate', players: [], prizes: freshPrizes() };
  }

  function save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Avisa cuando otra pestaña (la landing o el sorteo) cambia los datos. */
  function subscribe(fn) {
    window.addEventListener('storage', function (e) {
      if (e.key === KEY || e.key === null) fn(load());
    });
  }

  function winnerIds(state) {
    var set = {};
    state.prizes.forEach(function (z) { if (z.winnerId) set[z.winnerId] = true; });
    return set;
  }

  /** Participantes que siguen en el bombo: con boletos y sin premio. */
  function eligible(state) {
    var won = winnerIds(state);
    return state.players.filter(function (p) { return !won[p.id] && p.entries > 0; });
  }

  function prizesOf(state, playerId) {
    return state.prizes.filter(function (z) { return z.winnerId === playerId; });
  }

  window.SorteoStore = {
    KEY: KEY,
    MAX_ENTRIES: MAX_ENTRIES,
    DECK_BOXES: DECK_BOXES,
    PRIZES: PRIZES,
    uid: uid,
    clampEntries: clampEntries,
    freshPrizes: freshPrizes,
    prizeInfo: prizeInfo,
    load: load,
    save: save,
    subscribe: subscribe,
    winnerIds: winnerIds,
    eligible: eligible,
    prizesOf: prizesOf
  };
})();
