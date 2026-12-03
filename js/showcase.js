/* =====================================================================
   SORTILEGIO — showcase.js
   PrizeAnatomyShowcase: estado activo de las etiquetas y trazado de las
   líneas conectoras (solo desktop, >= 960px). El marcado es estático en
   index.html; sin JS el componente sigue siendo legible (números +
   conector CSS corto + detalle extra visible).
   Sin dependencias; funciona con file://.
   ===================================================================== */
(function () {
  'use strict';

  var host = document.getElementById('prize-showcase');
  if (!host) return;

  var body = host.querySelector('.pas__body');
  var wires = host.querySelector('.pas__wires');
  if (!body || !wires) return;

  var desktop = window.matchMedia('(min-width: 960px)');
  var SVG_STUB = 12; // tramo horizontal que sale de la caja antes de quebrar

  /* ---------------------------------------------------------------
     Modelo
     --------------------------------------------------------------- */
  var items = Array.prototype.slice.call(body.querySelectorAll('.pas__item')).map(function (li) {
    var btn = li.querySelector('.pas__btn');
    var piece = document.getElementById(li.getAttribute('data-piece'));
    var hit = piece && (piece.hasAttribute('data-hit') ? piece : piece.querySelector('[data-hit]'));
    return {
      li: li,
      btn: btn,
      box: li.querySelector('.pas__box'),
      title: li.querySelector('.pas__title'),
      extra: btn && btn.getAttribute('aria-controls') ? document.getElementById(btn.getAttribute('aria-controls')) : null, // opcional
      piece: piece,
      hit: hit,
      anchor: document.getElementById(li.getAttribute('data-anchor')),
      wire: document.getElementById(li.getAttribute('data-wire')),
      left: li.getAttribute('data-side') === 'left'
    };
  }).filter(function (m) {
    return m.btn && m.box && m.title && m.piece && m.anchor;
  });

  if (!items.length) return;

  /* ---------------------------------------------------------------
     Estado: hover (ratón) > foco > fijado (clic/tap).
     "suppressed" evita que una etiqueta cerrada con clic/Escape se
     reabra por el hover o el foco que aún conserva.
     --------------------------------------------------------------- */
  var hovered = null;
  var focused = null;
  var pinned = null;
  var suppressed = null;

  function current() {
    var order = [hovered, focused, pinned];
    for (var k = 0; k < order.length; k++) {
      if (order[k] !== null && order[k] !== suppressed) return order[k];
    }
    return null;
  }

  function render() {
    var cur = current();
    body.classList.toggle('has-active', cur !== null);
    items.forEach(function (m, i) {
      var on = i === cur;
      m.li.classList.toggle('is-active', on);
      if (m.extra) {
        m.btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        m.extra.hidden = !on;
      }
      m.piece.classList.toggle('is-active', on);
      if (m.wire) m.wire.classList.toggle('is-active', on);
    });
    schedule(); // el detalle extra cambia la altura de la etiqueta
  }

  function close(i) {
    pinned = null;
    suppressed = i;
  }

  function togglePin(i) {
    if (pinned === i) {
      close(i);
    } else {
      pinned = i;
      suppressed = null;
    }
    render();
  }

  /* ---------------------------------------------------------------
     Eventos
     --------------------------------------------------------------- */
  function onEnter(i) {
    return function (e) {
      if (e.pointerType !== 'mouse') return;
      hovered = i;
      render();
    };
  }

  function onLeave(i) {
    return function (e) {
      if (e.pointerType !== 'mouse') return;
      if (hovered === i) hovered = null;
      if (suppressed === i && focused !== i) suppressed = null;
      render();
    };
  }

  items.forEach(function (m, i) {
    m.li.addEventListener('pointerenter', onEnter(i));
    m.li.addEventListener('pointerleave', onLeave(i));

    m.btn.addEventListener('focus', function () {
      focused = i;
      if (pinned !== null && pinned !== i) pinned = null;
      render();
    });

    m.btn.addEventListener('blur', function () {
      if (focused === i) focused = null;
      if (suppressed === i && hovered !== i) suppressed = null;
      render();
    });

    m.btn.addEventListener('click', function (e) {
      if (e.detail === 0) {
        // Teclado (Enter / Espacio): alterna lo que se ve ahora mismo.
        if (current() === i) close(i);
        else { pinned = i; suppressed = null; }
        render();
      } else {
        togglePin(i);
      }
    });

    if (m.hit) {
      m.hit.addEventListener('pointerenter', onEnter(i));
      m.hit.addEventListener('pointerleave', onLeave(i));
      m.hit.addEventListener('click', function () { togglePin(i); });
    }
  });

  // Tap / clic fuera: cierra.
  document.addEventListener('pointerdown', function (e) {
    var t = e.target;
    if (t && t.closest && t.closest('.pas__item, #prize-showcase [data-hit]')) return;
    if (pinned === null && hovered === null && suppressed === null) return;
    pinned = null;
    suppressed = null;
    if (e.pointerType !== 'mouse') hovered = null;
    render();
  });

  // Escape: cierra la etiqueta activa (el foco se queda donde está).
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    var cur = current();
    if (cur === null) return;
    close(cur);
    render();
  });

  /* ---------------------------------------------------------------
     Líneas conectoras (desktop)
     --------------------------------------------------------------- */
  var frame = 0;

  function schedule() {
    if (frame) return;
    frame = window.requestAnimationFrame(layout);
  }

  function round(n) {
    return Math.round(n * 10) / 10;
  }

  function layout() {
    frame = 0;

    if (!desktop.matches) {
      body.classList.remove('is-wired');
      return;
    }

    var r = body.getBoundingClientRect();
    if (!r.width || !r.height) return;

    wires.setAttribute('viewBox', '0 0 ' + round(r.width) + ' ' + round(r.height));
    wires.setAttribute('width', round(r.width));
    wires.setAttribute('height', round(r.height));

    items.forEach(function (m) {
      if (!m.wire) return;
      var b = m.box.getBoundingClientRect();
      var t = m.title.getBoundingClientRect();
      var a = m.anchor.getBoundingClientRect();

      // Salida: borde de la caja que mira a la composición, a la altura del título.
      var sx = (m.left ? b.right : b.left) - r.left;
      var sy = Math.round(t.top + t.height / 2 - r.top) + 0.5; // línea de 1px nítida
      var kx = sx + (m.left ? SVG_STUB : -SVG_STUB);
      // Llegada: centro exacto del punto de la pieza.
      var ax = a.left + a.width / 2 - r.left;
      var ay = a.top + a.height / 2 - r.top;

      m.wire.setAttribute('d',
        'M' + round(sx) + ' ' + sy +
        'H' + round(kx) +
        'L' + round(ax) + ' ' + round(ay));
    });

    body.classList.add('is-wired');
  }

  // Al activar .is-wired el rombo sustituye al número (cambia de tamaño
  // pero no de centro), así que basta con un trazado.
  if ('ResizeObserver' in window) {
    var ro = new ResizeObserver(schedule);
    ro.observe(body);
    items.forEach(function (m) { ro.observe(m.li); });
    var stage = body.querySelector('.pas__stage');
    if (stage) ro.observe(stage);
  } else {
    window.addEventListener('resize', schedule);
  }

  if (desktop.addEventListener) desktop.addEventListener('change', schedule);
  else if (desktop.addListener) desktop.addListener(schedule);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(schedule);
  }
  window.addEventListener('load', schedule);

  render();
})();
