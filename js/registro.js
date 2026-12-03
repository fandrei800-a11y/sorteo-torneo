/* =====================================================================
   SORTILEGIO — registro.js
   Panel de registro de participantes de la landing. Lee y escribe la
   misma lista que usa el sorteo en directo (sorteo.html) mediante
   js/store.js, y mantiene al día los contadores de la página.
   ===================================================================== */
(function () {
  'use strict';

  var Store = window.SorteoStore;
  if (!Store) return;

  var state = Store.load();

  var form = document.getElementById('registry-form');
  var nameInput = document.getElementById('r-name');
  var entriesInput = document.getElementById('r-entries');
  var body = document.getElementById('registry-body');
  var empty = document.getElementById('registry-empty');
  var status = document.getElementById('registry-status');

  /* ------------------------------------------------------------- utilidades */

  function fmtPct(x) {
    return (x * 100).toFixed(1).replace('.', ',') + ' %';
  }

  function totalTickets() {
    return state.players.reduce(function (s, p) { return s + p.entries; }, 0);
  }

  function prizeLabel(z) {
    var info = Store.prizeInfo(z);
    if (info.grand) return info.name;
    var boxes = state.prizes.filter(function (x) { return !Store.prizeInfo(x).grand; });
    return info.name + ' ' + (boxes.indexOf(z) + 1) + '/' + Store.DECK_BOXES;
  }

  function commit(change) {
    var fresh = Store.load(); // parte siempre de lo último guardado (puede haberlo cambiado sorteo.html)
    change(fresh);
    state = fresh;
    Store.save(state);
    render();
  }

  function nameTaken(name, exceptId) {
    var n = name.toLowerCase();
    return state.players.some(function (p) { return p.id !== exceptId && p.name.toLowerCase() === n; });
  }

  function setError(input, msg) {
    var err = document.getElementById(input.id + '-error');
    if (msg) {
      input.setAttribute('aria-invalid', 'true');
      err.textContent = msg;
      err.hidden = false;
    } else {
      input.removeAttribute('aria-invalid');
      err.textContent = '';
      err.hidden = true;
    }
  }

  /* ---------------------------------------------------------------- acciones */

  function addPlayer() {
    var name = nameInput.value.trim();
    var raw = entriesInput.value.trim();
    var entries = Store.clampEntries(raw);
    var bad = null;

    if (!name) { setError(nameInput, 'Escribe el nombre del participante.'); bad = bad || nameInput; }
    else if (nameTaken(name)) { setError(nameInput, 'Ya hay un participante con ese nombre.'); bad = bad || nameInput; }
    else setError(nameInput, '');

    if (!/^\d+$/.test(raw) || entries < 1) {
      setError(entriesInput, 'Indica un número entero de participaciones (mínimo 1).');
      bad = bad || entriesInput;
    } else setError(entriesInput, '');

    if (bad) { bad.focus(); return; }

    commit(function (s) {
      s.players.push({ id: Store.uid(), name: name, entries: entries });
    });
    status.textContent = name + ' añadido con ' + entries + (entries === 1 ? ' participación.' : ' participaciones.');
    nameInput.value = '';
    entriesInput.value = '1';
    nameInput.focus();
  }

  function setEntries(id, value) {
    var n = Store.clampEntries(value);
    if (n < 1) n = 1;
    commit(function (s) {
      var p = s.players.filter(function (x) { return x.id === id; })[0];
      if (p) p.entries = n;
    });
  }

  function removePlayer(id) {
    var p = state.players.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var won = Store.prizesOf(state, id);
    var msg = won.length
      ? '¿Eliminar a ' + p.name + '? Ya ha ganado ' + (won.length === 1 ? '«' + prizeLabel(won[0]) + '»' : won.length + ' premios') + ' y volverá a quedar sin sortear.'
      : '¿Eliminar a ' + p.name + '?';
    if (!window.confirm(msg)) return;
    commit(function (s) {
      s.players = s.players.filter(function (x) { return x.id !== id; });
      s.prizes.forEach(function (z) { if (z.winnerId === id) { z.winnerId = null; z.winnerName = null; } });
    });
    status.textContent = p.name + ' eliminado.';
  }

  /* ------------------------------------------------------------------ render */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderStats() {
    var tickets = totalTickets();
    var pool = Store.eligible(state);
    var drawn = state.prizes.filter(function (z) { return z.winnerId; }).length;
    var values = {
      players: state.players.length,
      tickets: tickets,
      pool: pool.length,
      drawn: drawn,
      'prob-total': pool.length ? '100 %' : '—'
    };
    Object.keys(values).forEach(function (k) {
      var nodes = document.querySelectorAll('[data-stat="' + k + '"]');
      for (var i = 0; i < nodes.length; i++) nodes[i].textContent = String(values[k]);
    });

    var label = drawn === state.prizes.length ? 'Sorteo finalizado'
      : drawn > 0 ? 'Sorteo en curso'
      : 'Registro abierto';
    var labels = document.querySelectorAll('[data-status-label]');
    for (var j = 0; j < labels.length; j++) labels[j].textContent = label;
    document.body.classList.toggle('is-closed', drawn === state.prizes.length);
  }

  function renderTable() {
    if (!body) return;
    var pool = Store.eligible(state);
    var poolSum = pool.reduce(function (s, p) { return s + p.entries; }, 0);
    var active = document.activeElement;
    var focusKey = active && active.closest && active.closest('tr[data-id]')
      ? active.closest('tr[data-id]').getAttribute('data-id') + '|' + (active.getAttribute('data-act') || 'input')
      : null;

    var sorted = state.players.slice().sort(function (a, b) {
      return b.entries - a.entries || a.name.localeCompare(b.name, 'es');
    });

    body.textContent = '';
    sorted.forEach(function (p) {
      var won = Store.prizesOf(state, p.id);
      var prob = !won.length && poolSum > 0 ? p.entries / poolSum : 0;
      var tr = el('tr', won.length ? 'is-winner' : '');
      tr.setAttribute('data-id', p.id);

      // Nombre (+ premio si ya ha ganado)
      var tdName = el('td', 'registry-table__name');
      tdName.setAttribute('data-label', 'Participante');
      tdName.appendChild(el('span', 'registry-table__player', p.name));
      if (won.length) {
        tdName.appendChild(el('span', 'badge badge--gold registry-table__badge',
          won.length > 1 ? 'Lote completo · ' + won.length + ' premios' : 'Ganó: ' + prizeLabel(won[0])));
      }

      // Participaciones con −/+
      var tdEntries = el('td', 'registry-table__entries');
      tdEntries.setAttribute('data-label', 'Participaciones');
      var stepper = el('div', 'stepper');
      var minus = el('button', 'stepper__btn', '−');
      minus.type = 'button';
      minus.setAttribute('data-act', 'minus');
      minus.setAttribute('aria-label', 'Restar una participación a ' + p.name);
      minus.disabled = p.entries <= 1;
      var input = el('input', 'stepper__input mono');
      input.type = 'number';
      input.min = '1';
      input.max = String(Store.MAX_ENTRIES);
      input.step = '1';
      input.inputMode = 'numeric';
      input.value = String(p.entries);
      input.setAttribute('aria-label', 'Participaciones de ' + p.name);
      var plus = el('button', 'stepper__btn', '+');
      plus.type = 'button';
      plus.setAttribute('data-act', 'plus');
      plus.setAttribute('aria-label', 'Sumar una participación a ' + p.name);
      plus.disabled = p.entries >= Store.MAX_ENTRIES;
      stepper.appendChild(minus);
      stepper.appendChild(input);
      stepper.appendChild(plus);
      tdEntries.appendChild(stepper);

      // Probabilidad
      var tdProb = el('td', 'registry-table__prob');
      tdProb.setAttribute('data-label', 'Probabilidad');
      tdProb.appendChild(el('span', 'mono registry-table__pct', won.length ? 'Ya tiene premio' : fmtPct(prob)));
      var bar = el('span', 'registry-table__bar');
      var fill = el('span');
      fill.style.width = (prob * 100).toFixed(2) + '%';
      bar.appendChild(fill);
      tdProb.appendChild(bar);

      // Eliminar
      var tdDel = el('td', 'registry-table__del');
      var del = el('button', 'registry-table__remove', '✕');
      del.type = 'button';
      del.setAttribute('data-act', 'remove');
      del.setAttribute('aria-label', 'Eliminar a ' + p.name);
      tdDel.appendChild(del);

      tr.appendChild(tdName);
      tr.appendChild(tdEntries);
      tr.appendChild(tdProb);
      tr.appendChild(tdDel);
      body.appendChild(tr);
    });

    var has = state.players.length > 0;
    empty.hidden = has;
    body.parentNode.classList.toggle('is-empty', !has);

    // Devuelve el foco al mismo control tras redibujar (−/+ con teclado).
    if (focusKey) {
      var parts = focusKey.split('|');
      var row = body.querySelector('tr[data-id="' + parts[0] + '"]');
      var target = row && (parts[1] === 'input' ? row.querySelector('input') : row.querySelector('[data-act="' + parts[1] + '"]'));
      if (target && !target.disabled) target.focus();
    }
  }

  function render() {
    renderStats();
    renderTable();
  }

  /* ------------------------------------------------------------------ eventos */

  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      addPlayer();
    });
    nameInput.addEventListener('input', function () {
      if (nameInput.hasAttribute('aria-invalid')) setError(nameInput, '');
    });
    entriesInput.addEventListener('input', function () {
      if (entriesInput.hasAttribute('aria-invalid')) setError(entriesInput, '');
    });
  }

  if (body) {
    body.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var id = btn.closest('tr').getAttribute('data-id');
      var p = state.players.filter(function (x) { return x.id === id; })[0];
      if (!p) return;
      var act = btn.getAttribute('data-act');
      if (act === 'plus') setEntries(id, p.entries + 1);
      else if (act === 'minus') setEntries(id, p.entries - 1);
      else if (act === 'remove') removePlayer(id);
    });
    body.addEventListener('change', function (e) {
      if (!e.target.classList.contains('stepper__input')) return;
      setEntries(e.target.closest('tr').getAttribute('data-id'), e.target.value);
    });
  }

  // Cambios hechos en sorteo.html (u otra pestaña) se ven aquí al momento.
  Store.subscribe(function (next) {
    state = next;
    render();
  });

  render();
})();
